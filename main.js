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
const i18n = require('./ui/i18n')
const windowColor = '#0c111e'
nativeTheme.themeSource = 'dark'

let win, active, destination, lastDirectory, settingsFile

let language, systemLocale

function currentLocale() {
  return language ?? systemLocale
}

function start(mode, payload) {
  if (active) return
  const controller = new AbortController()
  const update = state => {
    if (win && !win.isDestroyed()) win.webContents.send('status', {mode, ...state})
  }
  const options = {signal: controller.signal, update}
  lastDirectory = undefined
  update({stage: 'preparing'})
  const job = mode === 'send'
    ? transfer.share(payload, options)
    : transfer.receive(payload, destination, options)
  const promise = job.then(result => {
    lastDirectory = result.directory
    update({stage: 'complete', ...result})
  }, error => {
    update(controller.signal.aborted ? {stage: 'cancelled'} : {stage: 'error', error: i18n.errorKey(error)})
  }).finally(() => { active = null })
  active = {controller, promise}
}

function info() {
  return {name: os.hostname(), destination, version: app.getVersion(), locale: currentLocale()}
}

function register() {
  function handle(name, fn) {
    ipcMain.handle(name, (event, ...args) => {
      if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('허용되지 않은 요청입니다.')
      return fn(...args)
    })
  }
  handle('info', info)
  handle('openKoFi', () => shell.openExternal('https://ko-fi.com/devzerosky/?hidefeed=true&widget=true&embed=true&preview=true'))
  handle('language', async choice => {
    if (!i18n.locales.includes(choice)) throw new Error('Invalid language')
    await fs.writeFile(settingsFile, JSON.stringify({dir: destination, language: choice}))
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
      await fs.writeFile(settingsFile, JSON.stringify({dir, language}))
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
  win.on('closed', () => { win = null })
  win.loadFile('ui/index.html')
}

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false))
  systemLocale = i18n.systemLocale(app.getPreferredSystemLanguages())
  settingsFile = path.join(app.getPath('userData'), 'destination.json')
  destination = app.getPath('downloads')
  try {
    const {dir, language: saved} = JSON.parse(await fs.readFile(settingsFile, 'utf8'))
    if (i18n.locales.includes(saved)) language = saved
    if (typeof dir === 'string' && path.isAbsolute(dir)) destination = dir
  } catch { /* First launch uses Downloads. */ }
  register()
  createWindow()
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => app.quit())
