'use strict'

const storeBuild = require('./package.json').distribution === 'ms-store'
if (process.platform === 'win32' && !process.defaultApp && !storeBuild) {
  // Handle installer lifecycle events only. Do not apply pending updates.
  require('velopack').VelopackApp.build().setAutoApplyOnStartup(false).run()
}

const {app, BrowserWindow, clipboard, dialog, ipcMain, shell, session, nativeTheme} = require('electron')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const transfer = require('./lib/transfer')
const nearby = require('./lib/nearby')
const i18n = require('./ui/i18n')
const windowColor = '#0c111e'
nativeTheme.themeSource = 'dark'

let win, active, destination, lastDirectory, settingsFile

let language, systemLocale
let enabled = true, service, incoming, outgoing, waiting, adapter, watch, requestId = 0
let discovery = {}

function publishNearby(changes) {
  Object.assign(discovery, changes)
  if (win && !win.isDestroyed()) win.webContents.send('nearby', discovery)
}

function stopNearby() {
  service?.close()
  service = null
  incoming = null
  outgoing?.abort()
  outgoing = null
  discovery = {}
}

function refreshNearby() {
  stopNearby()
  adapter = transfer.address()
  publishNearby({enabled, devices: [], unavailable: adapter === '127.0.0.1'})
  if (!enabled || discovery.unavailable || !win || win.isDestroyed()) return
  const failed = () => publishNearby({unavailable: true, devices: [], pin: null})
  if (waiting) {
    service = nearby.scan({host: adapter, changed: devices => publishNearby({devices}), failed})
  } else if (!active) {
    service = nearby.listen({
      host: adapter, failed, ready: pin => publishNearby({pin}),
      offered(offer) {
        const id = ++requestId
        incoming = {offer, id}
        const {device, ip, summary} = offer
        publishNearby({request: {id, device, ip, summary}})
        return () => {
          if (incoming?.id !== id) return
          incoming = null
          publishNearby({request: null})
        }
      }
    })
  }
}

async function invite(id) {
  const device = waiting && !outgoing && service?.find(id)
  if (!device || !active?.sendNearby) return
  const controller = new AbortController()
  outgoing = controller
  publishNearby({inviting: device.name})
  try {
    const peer = await nearby.invite(device, waiting, AbortSignal.any([controller.signal, active.controller.signal]))
    if (controller.signal.aborted) {
      peer?.socket.destroy()
      return
    }
    if (!peer) return 'declined'
    // The active transfer now owns the connection, including cancellation.
    outgoing = null
    await active.sendNearby(peer)
  } catch {
    if (!controller.signal.aborted) return 'inviteFailed'
  } finally {
    if (outgoing === controller) outgoing = null
    if (!outgoing && waiting) publishNearby({inviting: null})
  }
}

function currentLocale() {
  return language ?? systemLocale
}

function start(mode, payload, peer) {
  if (active) return
  const controller = new AbortController()
  active = {controller}
  refreshNearby()
  const update = state => {
    if ((state.stage === 'waiting') !== Boolean(waiting)) {
      waiting = state.stage === 'waiting' ? state : null
      refreshNearby()
    }
    if (win && !win.isDestroyed()) win.webContents.send('status', {mode, ...state})
  }
  const options = {signal: controller.signal, update, onNearbyReady: send => { active.sendNearby = send }}
  lastDirectory = undefined
  update({stage: 'preparing'})
  const job = mode === 'send'
    ? transfer.share(payload, options)
    : peer ? transfer.receiveNearby(peer, destination, options) : transfer.receive(payload, destination, options)
  active.promise = job.then(result => {
    lastDirectory = result.directory
    update({stage: 'complete', ...result})
  }, error => {
    update(controller.signal.aborted ? {stage: 'cancelled'} : {stage: 'error', error: i18n.errorKey(error)})
  }).finally(() => {
    active = null
    refreshNearby()
  })
}

function info() {
  return {name: os.hostname(), destination, version: app.getVersion(), locale: currentLocale(), discovery}
}

function register() {
  function handle(name, fn) {
    ipcMain.handle(name, (event, ...args) => {
      if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('허용되지 않은 요청입니다.')
      return fn(...args)
    })
  }
  handle('info', info)
  handle('toggleNearby', async value => {
    if (typeof value !== 'boolean') return
    await fs.writeFile(settingsFile, JSON.stringify({dir: destination, language, nearby: value}))
    enabled = value
    refreshNearby()
  })
  handle('invite', invite)
  handle('withdraw', () => outgoing?.abort())
  handle('answer', (id, accept) => {
    if (active || !incoming || incoming.id !== id) return
    const {offer} = incoming
    incoming = null
    publishNearby({request: null})
    if (accept === true) start('receive', null, offer.take())
    else offer.decline()
  })
  handle('openKoFi', () => shell.openExternal('https://ko-fi.com/devzerosky/?hidefeed=true&widget=true&embed=true&preview=true'))
  handle('language', async choice => {
    if (!i18n.locales.includes(choice)) throw new Error('Invalid language')
    await fs.writeFile(settingsFile, JSON.stringify({dir: destination, language: choice, nearby: enabled}))
    language = choice
    return info()
  })
  handle('send', paths => {
    if (Array.isArray(paths) && paths.length && paths.every(p => typeof p === 'string')) start('send', paths)
  })
  handle('choose', async folder => {
    const result = await dialog.showOpenDialog(win, {
      title: i18n.translate(currentLocale(), folder ? 'chooseFolders' : 'chooseFiles'),
      properties: [folder ? 'openDirectory' : 'openFile', 'multiSelections']
    })
    if (!result.canceled) start('send', result.filePaths)
  })
  handle('destination', async () => {
    if (active) return info()
    const result = await dialog.showOpenDialog(win, {
      title: i18n.translate(currentLocale(), 'chooseDestination'), defaultPath: destination,
      properties: ['openDirectory', 'createDirectory']
    })
    if (!result.canceled) {
      const dir = result.filePaths[0]
      await fs.writeFile(settingsFile, JSON.stringify({dir, language, nearby: enabled}))
      destination = dir
    }
    return info()
  })
  handle('open', async () => {
    const dir = lastDirectory || destination
    await fs.mkdir(dir, {recursive: true})
    return shell.openPath(dir)
  })
  handle('copy', code => {
    transfer.decode(code)
    clipboard.writeText(code)
  })
  handle('paste', () => clipboard.readText().trim())
  handle('receive', code => start('receive', code))
  handle('cancel', () => {
    active?.controller.abort()
    return active?.promise
  })
}

function createWindow() {
  win = new BrowserWindow({
    width: 860, height: 640, minWidth: 680, minHeight: 550,
    title: 'szShare', backgroundColor: windowColor, autoHideMenuBar: true,
    icon: path.join(__dirname, 'ui', 'icon.png'),
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? {trafficLightPosition: {x: 18, y: 21}} :
      {titleBarOverlay: {color: windowColor, symbolColor: '#d9e2f7', height: 48}}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), sandbox: true,
      contextIsolation: true, nodeIntegration: false
    }
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) event.preventDefault()
  })
  win.on('close', event => {
    if (!active) return
    event.preventDefault()
    const job = active
    job.controller.abort()
    job.promise.then(() => win?.destroy())
  })
  win.on('closed', () => {
    win = null
    clearInterval(watch)
    stopNearby()
  })
  win.loadFile('ui/index.html')
  refreshNearby()
  watch = setInterval(() => {
    if (enabled && (adapter !== transfer.address() || discovery.unavailable)) refreshNearby()
  }, 10000)
}

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false))
  systemLocale = i18n.systemLocale(app.getPreferredSystemLanguages())
  settingsFile = path.join(app.getPath('userData'), 'destination.json')
  destination = app.getPath('downloads')
  try {
    const {dir, language: saved, nearby} = JSON.parse(await fs.readFile(settingsFile, 'utf8'))
    enabled = nearby !== false
    if (i18n.locales.includes(saved)) language = saved
    if (typeof dir === 'string' && path.isAbsolute(dir)) destination = dir
  } catch { /* First launch uses Downloads. */ }
  register()
  createWindow()
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => app.quit())
