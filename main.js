'use strict'

if (process.platform === 'win32' && !process.defaultApp) {
  require('velopack').VelopackApp.build().setAutoApplyOnStartup(false).run()
}

const {app, BrowserWindow, clipboard, dialog, ipcMain, shell, session, nativeTheme} = require('electron')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const transfer = require('./lib/transfer')
const {createUpdater, githubManager} = require('./lib/updater')
const windowColor = '#0c111e'
nativeTheme.themeSource = 'dark'

let win, active, destination, lastDirectory, settingsFile, updater

function setupUpdates() {
  if (process.platform !== 'win32' || !app.isPackaged) return
  try {
    const manager = githubManager()
    if (manager.isPortable()) return
    updater = createUpdater({
      manager,
      busy: () => Boolean(active),
      notify: state => {
        if (win && !win.isDestroyed()) win.webContents.send('update-status', state)
      }
    })
    app.once('will-quit', () => updater.apply(false))
    setInterval(updater.check, 6 * 60 * 60 * 1000).unref()
    void updater.check()
  } catch (error) {
    console.warn('Updater unavailable:', error.message)
  }
}

function describeError(error) {
  const messages = {
    ENOSPC: '저장 공간이 부족합니다. 다른 저장 위치를 선택해 주세요.',
    EACCES: '파일 또는 네트워크에 접근할 권한이 없습니다.',
    EPERM: '파일 접근 권한을 확인해 주세요.',
    ENOENT: '파일이나 폴더를 찾을 수 없습니다.',
    EBUSY: '다른 프로그램이 파일을 사용 중입니다.',
    ECONNRESET: '상대 기기와 연결이 끊어졌습니다.',
    ECONNREFUSED: '보내는 기기에 연결할 수 없습니다. 새 코드를 확인해 주세요.',
    ETIMEDOUT: '연결 시간이 초과되었습니다. 네트워크를 확인해 주세요.',
    ENETUNREACH: '네트워크 연결을 확인해 주세요.',
    EHOSTUNREACH: '보내는 기기에 연결할 수 없습니다.'
  }
  return messages[error.code] || (/^[가-힣]/.test(error.message) ? error.message : '전송하지 못했습니다. 새 코드로 다시 시도해 주세요.')
}

function start(mode, payload, internet = true) {
  if (active || updater?.status().stage === 'applying') return
  const controller = new AbortController()
  const update = state => {
    if (win && !win.isDestroyed()) win.webContents.send('status', {mode, ...state})
  }
  const options = {signal: controller.signal, update, internet}
  lastDirectory = undefined
  update({stage: 'preparing'})
  const job = mode === 'send'
    ? transfer.share(payload, options)
    : transfer.receive(payload, destination, options)
  const promise = job.then(result => {
    lastDirectory = result.directory
    update({stage: 'complete', ...result})
  }, error => {
    update(controller.signal.aborted ? {stage: 'cancelled'} : {stage: 'error', message: describeError(error)})
  }).finally(() => { active = null })
  active = {controller, promise}
}

function info() {
  return {name: os.hostname(), host: transfer.address(), destination,
    version: app.getVersion(), update: updater?.status()}
}

function register() {
  function handle(name, fn) {
    ipcMain.handle(name, (event, ...args) => {
      if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('허용되지 않은 요청입니다.')
      return fn(...args)
    })
  }
  handle('info', info)
  handle('check-update', () => updater?.check())
  handle('apply-update', () => {
    if (active) return 'busy'
    if (updater?.apply(true)) app.quit()
  })
  handle('send', (paths, internet) => {
    if (Array.isArray(paths) && paths.length && paths.every(p => typeof p === 'string')) start('send', paths, internet)
  })
  handle('choose', async (folder, internet) => {
    const result = await dialog.showOpenDialog(win, {
      title: folder ? '보낼 폴더 선택' : '보낼 파일 선택',
      properties: [folder ? 'openDirectory' : 'openFile', 'multiSelections']
    })
    if (!result.canceled) start('send', result.filePaths, internet)
  })
  handle('destination', async () => {
    if (active) return info()
    const result = await dialog.showOpenDialog(win, {
      title: '받은 파일 저장 위치', defaultPath: destination,
      properties: ['openDirectory', 'createDirectory']
    })
    if (!result.canceled) {
      const dir = result.filePaths[0]
      await fs.writeFile(settingsFile, JSON.stringify({dir}))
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
  settingsFile = path.join(app.getPath('userData'), 'destination.json')
  destination = app.getPath('downloads')
  try {
    const {dir} = JSON.parse(await fs.readFile(settingsFile, 'utf8'))
    if (typeof dir === 'string' && path.isAbsolute(dir)) destination = dir
  } catch { /* First launch uses Downloads. */ }
  register()
  setupUpdates()
  createWindow()
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => app.quit())
