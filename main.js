'use strict'

const {app, BrowserWindow, clipboard, dialog, ipcMain, shell, session, nativeTheme,
  Notification, powerSaveBlocker} = require('electron')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const transfer = require('./lib/transfer')
const {checkSpace, folderSizes} = require('./lib/files')
const nearby = require('./lib/nearby')
const phone = require('./lib/phone')
const {openLink, parseLink} = require('./lib/link')
const phoneRTC = require('./lib/phone-rtc')
const {loadLicenses} = require('./lib/licenses')
const i18n = require('./ui/i18n')
const windowColor = '#0c111e'
nativeTheme.themeSource = 'dark'

let win, active, destination, lastDirectory, settingsFile

let language, systemLocale
let enabled = true, service, incoming, outgoing, waiting, adapter, watch, requestId = 0
let discovery = {}
let phoneSession, linkId = 0, retrySelection
let deviceName, fileList, notification, blocker

function saveSettings(changes) {
  return fs.writeFile(settingsFile, JSON.stringify({dir: destination, language, nearby: enabled, deviceName, ...changes}))
}

function validDeviceName(name) {
  return typeof name === 'string' && name.length <= 32 && nearby.validName(name) && !!name.trim()
}

function setTransferring(moving) {
  if (moving && blocker === undefined) blocker = powerSaveBlocker.start('prevent-app-suspension')
  if (!moving && blocker !== undefined) {
    powerSaveBlocker.stop(blocker)
    blocker = undefined
  }
}

function clearAlert() {
  if (win && !win.isDestroyed()) win.flashFrame(false)
  notification?.close()
  notification = undefined
}

function notify(key) {
  if (process.platform !== 'win32' || !win || win.isDestroyed() || win.isFocused()) return
  clearAlert()
  win.flashFrame(true)
  if (!win.isMinimized() || !Notification.isSupported()) return
  // No file names, codes, paths or device names on the lock screen.
  try {
    const alert = new Notification({title: 'szShare', body: i18n.translate(currentLocale(), key), silent: true})
    notification = alert
    alert.on('click', () => {
      if (notification !== alert || !win || win.isDestroyed()) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    })
    alert.show()
  } catch { /* The taskbar still signals the event if Windows disallows notifications. */ }
}

async function checkRequestSpace() {
  const request = incoming
  if (!request) return
  const dir = destination
  const space = await checkSpace(dir, request.offer.summary.total).then(() => 'ok', () => 'full')
  if (request === incoming && dir === destination) {
    publishNearby({request: {...discovery.request, space}})
  }
}

function publishNearby(changes) {
  Object.assign(discovery, changes)
  if (win && !win.isDestroyed()) win.webContents.send('nearby', discovery)
}

function stopNearby() {
  service?.close()
  service = null
  if (incoming) clearAlert()
  incoming = null
  outgoing?.abort()
  outgoing = null
  discovery = {}
}

function offerFiles(offer) {
  const id = ++requestId
  incoming = {offer, id}
  const {device, ip, summary, phone, names, acceptBy} = offer
  publishNearby({request: {id, device, ip, summary, phone, names, acceptBy}})
  checkRequestSpace()
  notify(phone ? 'linkIncoming' : 'incoming')
  return () => {
    if (incoming?.id !== id) return
    clearAlert()
    incoming = null
    publishNearby({request: null})
  }
}

function stopPhone() {
  phoneSession?.prepared.resolve(false)
  phoneSession?.server?.close()
  phoneSession = null
}

function openPhone(mode, visible = true) {
  if (phoneSession && phoneSession.mode === mode) {
    if (visible) publishNearby({qr: {...discovery.qr, visible: true}})
    return
  }
  if (phoneSession || incoming || outgoing) return 'actionFailed'
  const sending = mode === 'send'
  if (sending ? !waiting || !active?.phone : mode !== 'receive' || active) return 'actionFailed'
  const host = transfer.address()
  const expires = sending ? waiting.expires : Date.now() + 600000
  const session = {mode, expires, prepared: Promise.withResolvers()}
  phoneSession = session
  if (!sending) refreshNearby()
  publishNearby({qr: {mode, expires, visible}, phoneError: null})
  function finish(error) {
    if (phoneSession !== session) return
    stopPhone()
    refreshNearby()
    publishNearby({phoneError: error})
  }
  session.server = phoneRTC.start({
    host: host === '127.0.0.1' ? null : host, expires,
    sender: sending ? active.phone : null, offered: offerFiles,
    expired: () => finish('expired'), failed: () => finish('phoneNetwork'),
    ready(link, online) {
      if (phoneSession !== session) return
      const replaced = !!session.link
      session.link = link
      session.linkId = ++linkId
      session.prepared.resolve(true)
      publishNearby({qr: {...discovery.qr, online, linkId: session.linkId, grid: phone.matrix(link)},
        phoneError: replaced ? 'linkChanged' : null})
    }
  })
}

function refreshNearby() {
  const qr = phoneSession ? discovery.qr : null
  stopNearby()
  adapter = transfer.address()
  publishNearby({qr, enabled, devices: [], unavailable: adapter === '127.0.0.1'})
  if (phoneSession?.mode === 'receive' || !enabled || discovery.unavailable || !win || win.isDestroyed()) return
  const failed = () => publishNearby({unavailable: true, devices: [], pin: null})
  if (waiting) {
    service = nearby.scan({host: adapter, changed: devices => publishNearby({devices}), failed})
  } else if (!active) {
    service = nearby.listen({
      host: adapter, name: deviceName, failed, ready: pin => publishNearby({pin}),
      offered: offerFiles
    })
  }
}

async function invite(id) {
  const device = waiting && !outgoing && service?.find(id)
  if (!device || !active?.sendNearby) return
  const controller = new AbortController()
  outgoing = controller
  publishNearby({inviting: device.name, inviteBy: Date.now() + 30000})
  try {
    const peer = await nearby.invite(device, waiting, AbortSignal.any([controller.signal, active.controller.signal]), deviceName)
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
    if (!outgoing && waiting) publishNearby({inviting: null, inviteBy: null})
  }
}

function currentLocale() {
  return language ?? systemLocale
}

function start(mode, payload, peer, previous) {
  if (active || incoming) return
  stopPhone()
  const controller = new AbortController()
  retrySelection = null
  fileList = null
  clearAlert()
  let selection = mode === 'send' ? {paths: payload} : null
  active = {controller}
  refreshNearby()
  const update = state => {
    if (active.stage !== state.stage) setTransferring(state.stage === 'moving')
    active.stage = state.stage
    const wasWaiting = Boolean(waiting)
    waiting = state.stage === 'waiting' ? state : null
    if (Boolean(waiting) !== wasWaiting) {
      if (wasWaiting) stopPhone()
      refreshNearby()
    }
    if (state.stage === 'cancelled') fileList = null
    if (win && !win.isDestroyed()) win.webContents.send('status', {mode, ...state, hasList: !!fileList})
    if (state.stage === 'complete') notify(mode === 'send' ? 'sent' : 'received')
    if (state.stage === 'error') notify('failed')
  }
  const options = {
    signal: controller.signal, update,
    onEntries(entries) { fileList = {entries} },
    onPrepared({summary, sources, index}) {
      if (previous?.sources && (!previous.index.equals(index) || sources.some((source, i) => {
        const old = previous.sources[i]
        return !old || ['src', 'dev', 'ino', 'mtimeMs'].some(key => source[key] !== old[key])
      }))) throw Object.assign(new Error('Selection changed'), {code: 'selectionChanged'})
      selection = {paths: payload, summary, sources, index}
    },
    async chooseUpload() {
      mode = 'send'
      update({stage: 'choosing'})
      const result = await dialog.showOpenDialog(win, {
        title: i18n.translate(currentLocale(), 'uploadPrompt'),
        buttonLabel: i18n.translate(currentLocale(), 'requestUpload'),
        properties: ['openFile', 'multiSelections']
      })
      if (result.canceled) controller.abort()
      return result.filePaths
    },
    onNearbyReady: send => { active.sendNearby = send },
    onPhoneReady: sender => { active.phone = sender }
  }
  lastDirectory = undefined
  update({stage: 'preparing'})
  const job = mode === 'send'
    ? transfer.share(payload, options)
    : peer?.link ? openLink(payload, destination, options)
    : peer?.receivePhone ? peer.receivePhone(destination, options)
    : peer ? transfer.receiveNearby(peer, destination, options) : transfer.receive(payload, destination, options)
  active.promise = job.then(result => {
    lastDirectory = result.directory
    update({stage: 'complete', ...result})
  }, error => {
    if (controller.signal.aborted && !active.networkChanged) return update({stage: 'cancelled'})
    if (selection && error.code !== 'selectionChanged') retrySelection = selection
    const key = active.networkChanged ? 'networkChanged' : i18n.errorKey(error)
    update({stage: 'error', error: key, canRetry: !!retrySelection, ...selection?.summary})
  }).finally(() => {
    setTransferring(false)
    active = null
    refreshNearby()
  })
}

function info() {
  return {name: deviceName || os.hostname(), deviceName, destination, version: app.getVersion(), locale: currentLocale(), discovery}
}

function register() {
  function handle(name, fn) {
    ipcMain.handle(name, (event, ...args) => {
      if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('허용되지 않은 요청입니다.')
      return fn(...args)
    })
  }
  handle('info', info)
  handle('deviceName', async value => {
    if (incoming || outgoing || (value !== '' && !validDeviceName(value))) return null
    const next = value.trim() || undefined
    await saveSettings({deviceName: next})
    deviceName = next
    if (!active && !phoneSession && !incoming) refreshNearby()
    return info()
  })
  handle('listFiles', offset => {
    if (!fileList || !Number.isInteger(offset) || offset < 0 || offset >= fileList.entries.length) return null
    // Only relative names and sizes belong in the renderer. Limit IPC even for huge folders.
    const {entries} = fileList
    fileList.sizes ??= folderSizes(entries)
    const items = entries.slice(offset, offset + 100).map(({name, size}) => ({
      name, folder: size === null, size: size ?? fileList.sizes.get(name.toLowerCase()) ?? 0
    }))
    return {items, total: entries.length}
  })
  handle('openPhone', mode => openPhone(mode))
  handle('prepareLink', async mode => {
    if (openPhone(mode, false)) return false
    const session = phoneSession
    if (!session || !await session.prepared.promise || phoneSession !== session) return false
    return session.linkId
  })
  handle('copyLink', id => {
    // Only copy the active QR target, including its secret URL fragment.
    const session = phoneSession
    if (!session?.link || session.linkId !== id || Date.now() >= session.expires) return false
    clipboard.writeText(session.link)
    return true
  })
  handle('closePhone', () => {
    if (phoneSession) publishNearby({qr: {...discovery.qr, visible: false}})
  })
  handle('endLink', () => {
    if (!phoneSession || incoming) return
    stopPhone()
    if (waiting) publishNearby({qr: null})
    else refreshNearby()
  })
  handle('windowControl', action => {
    if (action === 'minimize') win.minimize()
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (action === 'close') win.close()
  })
  let notices
  handle('licenses', async index => {
    if (index === null) {
      notices = undefined
      return
    }
    notices ??= loadLicenses(path.dirname(process.execPath))
    const data = await notices
    return index === undefined ? data.names : data.text(index)
  })
  handle('toggleNearby', async value => {
    if (phoneSession?.mode === 'receive' || typeof value !== 'boolean') return
    await saveSettings({nearby: value})
    enabled = value
    refreshNearby()
  })
  handle('invite', invite)
  handle('withdraw', () => outgoing?.abort())
  handle('answer', (id, accept) => {
    if (active || !incoming || incoming.id !== id) return
    if (accept === true && discovery.request?.space !== 'ok') return
    const {offer} = incoming
    clearAlert()
    incoming = null
    publishNearby({request: null})
    if (accept !== true) return offer.decline()
    if (Date.now() >= offer.acceptBy) {
      offer.decline()
      return 'requestExpired'
    }
    try { start('receive', null, offer.take()) }
    catch { return 'requestExpired' }
  })
  handle('openKoFi', () => shell.openExternal('https://ko-fi.com/devzerosky/?hidefeed=true&widget=true&embed=true&preview=true'))
  handle('language', async choice => {
    if (!i18n.locales.includes(choice)) throw new Error('Invalid language')
    await saveSettings({language: choice})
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
    if (!result.canceled && !active) {
      const dir = result.filePaths[0]
      await saveSettings({dir})
      destination = dir
      await checkRequestSpace()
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
  handle('receive', code => {
    if (typeof code !== 'string' || active || incoming) return 'actionFailed'
    if (/^SZ[123]-[\w-]{40}$/.test(code)) return start('receive', code)
    if (phoneSession?.link === code) return 'ownLink'
    try { parseLink(code) }
    catch (error) { return i18n.errorKey(error) }
    start('receive', code, {link: true})
  })
  handle('retrySend', () => {
    if (!retrySelection || active || incoming) return 'actionFailed'
    start('send', retrySelection.paths, null, retrySelection)
  })
  handle('forgetSelection', () => {
    if (!active) retrySelection = fileList = null
  })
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
    ...(process.platform === 'darwin' ? {trafficLightPosition: {x: 18, y: 21}} : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), sandbox: true,
      contextIsolation: true, nodeIntegration: false
    }
  })
  win.removeMenu()
  win.on('maximize', () => win.webContents.send('maximized', true))
  win.on('unmaximize', () => win.webContents.send('maximized', false))
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) event.preventDefault()
  })
  win.on('focus', clearAlert)
  win.on('close', event => {
    if (!active) return
    event.preventDefault()
    const job = active
    if (job.stage === 'moving' && dialog.showMessageBoxSync(win, {
      type: 'question', message: i18n.translate(currentLocale(), 'closeTransfer'),
      buttons: ['keepTransfer', 'stopTransfer'].map(key => i18n.translate(currentLocale(), key)),
      defaultId: 0, cancelId: 0
    }) !== 1) return
    job.controller.abort()
    job.promise.then(() => win?.destroy())
  })
  win.on('closed', () => {
    setTransferring(false)
    clearAlert()
    win = null
    clearInterval(watch)
    stopPhone()
    stopNearby()
  })
  win.loadFile('ui/index.html')
  refreshNearby()
  watch = setInterval(() => {
    if (adapter !== transfer.address()) {
      if (waiting) {
        active.networkChanged = true
        active.controller.abort()
        return
      }
      const interrupted = phoneSession || incoming || outgoing
      stopPhone()
      refreshNearby()
      if (interrupted) publishNearby({phoneError: 'networkChanged'})
    } else if (enabled && discovery.unavailable && !phoneSession && adapter !== '127.0.0.1') refreshNearby()
  }, 10000)
}

app.whenReady().then(async () => {
  if (process.platform === 'win32' && !app.isPackaged) app.setAppUserModelId(process.execPath)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false))
  systemLocale = i18n.systemLocale(app.getPreferredSystemLanguages())
  settingsFile = path.join(app.getPath('userData'), 'destination.json')
  destination = app.getPath('downloads')
  try {
    const {dir, language: saved, nearby, deviceName: savedName} = JSON.parse(await fs.readFile(settingsFile, 'utf8'))
    if (validDeviceName(savedName)) deviceName = savedName.trim()
    enabled = nearby !== false
    if (i18n.locales.includes(saved)) language = saved
    if (typeof dir === 'string' && path.isAbsolute(dir)) destination = dir
  } catch { /* First launch uses Downloads. */ }
  register()
  createWindow()
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => app.quit())
