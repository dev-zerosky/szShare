'use strict'

// Real local RTC channels and packaged browser UI. Only signaling, STUN
// configuration and the save picker are replaced with local test fixtures.
const {app, BrowserWindow, MessageChannelMain, session} = require('electron')
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {once} = require('node:events')
const {setTimeout: delay} = require('node:timers/promises')
const {WebSocket, WebSocketServer} = require('ws')
const {unzipSync} = require('fflate')
const {portPeer} = require('../lib/direct')
const transfer = require('../lib/transfer')
const {openLink} = require('../lib/link')
const phoneRTC = require('../lib/phone-rtc')
const root = path.resolve('dist/web')
const base = path.resolve('.build/web-test')
fs.mkdirSync(base, {recursive: true})
const temp = fs.mkdtempSync(path.join(base, 'run-'))
app.setPath('userData', path.join(base, 'profile'))
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor', '1')
const rooms = new Map()
const host = transfer.address()
let data = Buffer.alloc(3 * 1024 * 1024 + 19, 73)
let endpoint, origin, offline = false
const errors = []
const server = http.createServer((req, res) => {
  if (offline) return res.writeHead(503).end()
  const file = req.url === '/szshare/' ? 'index.html' : req.url.slice('/szshare/'.length)
  if (!req.url.startsWith('/szshare/') || !/^[a-zA-Z0-9\-./]+$/.test(file) || file.includes('..') ||
      !fs.statSync(path.join(root, file), {throwIfNoEntry: false})?.isFile()) return res.writeHead(404).end()
  let buffer = fs.readFileSync(path.join(root, file))
  if (file === 'index.html') buffer = buffer.toString().replace('wss://www.dev-zerosky.com', endpoint)
  const mime = {html:'text/html', css:'text/css', js:'text/javascript', svg:'image/svg+xml',
    webmanifest:'application/manifest+json', png:'image/png', webp:'image/webp'}
  res.writeHead(200, {'Content-Type': (mime[file.split('.').pop()] || 'text/plain') + '; charset=utf-8'})
  res.end(buffer)
})
new WebSocketServer({server}).on('connection', socket => {
  const send = (ws, message) => ws.send(JSON.stringify(message))
  let caller, id
  socket.on('message', data => {
    const msg = JSON.parse(data)
    const {type, room, box} = msg
    if (room) assert.match(room, /^[\w-]{43}$/)
    if (box) assert.match(box, /^[\w-]{39,10923}$/)
    if (type === 'wait') {
      assert.deepEqual(Object.keys(msg).sort(), ['room', 'type'])
      id = room
      rooms.set(id, (peer, box) => {
        caller = peer
        rooms.delete(id)
        send(socket, {type: 'offer', box})
      })
      send(socket, {type: 'ready'})
    } else if (type === 'offer') {
      assert.deepEqual(Object.keys(msg).sort(), ['box', 'room', 'type'])
      if (rooms.has(room)) rooms.get(room)(socket, box)
      else send(socket, {type: 'unavailable'})
    } else {
      assert.equal(type, 'answer')
      assert.deepEqual(Object.keys(msg).sort(), ['box', 'type'])
      send(caller, {type: 'answer', box})
      send(socket, {type: 'done'})
    }
  })
  socket.on('close', () => { if (id) rooms.delete(id) })
})

function createPeer(signal, phone) {
  const win = new BrowserWindow({show: false, webPreferences: {
    preload: path.resolve('ui/rtc.js'), sandbox: true, backgroundThrottling: false
  }})
  const {port1, port2} = new MessageChannelMain()
  const peer = portPeer(port1, signal, () => win.destroy())
  win.loadFile(path.resolve('ui/rtc.html')).then(() =>
    win.webContents.postMessage('rtc-port', phone ? 'phone-loopback' : 'loopback', [port2]))
  const call = peer.call
  peer.call = (kind, arg) => call(kind, typeof arg === 'string' ? arg.replace(/[a-z0-9-]+\.local\b/gi, host) : arg)
  return peer
}
async function page(width) {
  const win = new BrowserWindow({width, height: 800, useContentSize: true, show: false,
    webPreferences: {sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: true}})
  const wc = win.webContents
  win.testState = () => js("[$('heading').textContent,$('hint').textContent,$('amount').textContent,$('decision').hidden,$('start').disabled,disk,window.blocks?.length,job?.moving]")
  wc.on('console-message', event => { if (event.level === 'error') errors.push(event.message) })
  const js = script => wc.executeJavaScript(script)
  await win.loadURL(origin + '/szshare/')
  await js('window.WebSocket = class extends WebSocket { constructor(){super(' + JSON.stringify(endpoint) + ')} };' +
    'window.RTCPeerConnection = class extends RTCPeerConnection {constructor(){super({iceServers:[]})}' +
    'setRemoteDescription(d){d.sdp=d.sdp.replace(/[a-z0-9-]+\\.local\\b/gi,' + JSON.stringify(host) + ');return super.setRemoteDescription(d)}};' +
    'window.showSaveFilePicker=async()=>({createWritable:async()=>{window.blocks=[];return {write:async b=>blocks.push(b),close:async()=>{window.saved=new Blob(blocks)},abort:async()=>{blocks=[]}}}});' +
    'language("ko-KR");true')
  const until = async expr => {
    for (let n = 0; n < 1000; n++) {
      if (await js(expr)) return
      await delay(45)
    }
    for (const w of BrowserWindow.getAllWindows()) if(w.testState) console.error(await w.testState())
    throw Error('Timeout ' + expr + ' ' + await js("[$('heading').textContent,$('hint').textContent,$('invalid').textContent]") + errors.join())
  }
  const click = id => js("$('" + id + "').click()")
  const select = (multi = false) => js("(()=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(" + data.length +
    ").fill(73)],'테스트.bin'));if(" + multi + ")dt.items.add(new File([],'empty.txt'));$('picker').files=dt.files;$('picker').dispatchEvent(new Event('change'))})()")
  const open = value => js('receive(' + JSON.stringify(value) + ')')
  const done = async () => {
    await until("!$('done').hidden && !$('status').hidden")
    assert(await js("$('indicator').textContent==='✓'"), await js("$('hint').textContent"))
    await click('done')
  }
  const verify = async () => assert(await js("saved.arrayBuffer().then(b=>b.byteLength===" + data.length +
    " && new Uint8Array(b).every(x=>x===73))"))
  return {win, js, until, click, select, open, done, verify}
}

async function test() {
  await app.whenReady()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  endpoint = origin.replace('http:', 'ws:') + '/v1/signal'
  session.defaultSession.webRequest.onBeforeRequest((req, cb) => cb({
    cancel: /^https?:|^wss?:/.test(req.url) && !req.url.startsWith(origin + '/') && req.url !== endpoint
  }))
  const a = await page(1024), b = await page(390)
  for (const p of [a,b]) {
    await p.click('helpButton')
    for (const l of ['ko-KR','en-US','ja-JP','zh-CN']) {
      assert(await p.js('language("' + l + '");document.documentElement.scrollWidth<=innerWidth'))
      assert(await p.js(`(() => {
        const help = $('help')
        const [licenses, privacy] = help.querySelectorAll('a')
        return help.open && help.scrollWidth <= help.clientWidth &&
          help.querySelector('[data-t="ipNotice"]').textContent.includes('IP') &&
          licenses.href.endsWith('/licenses.txt') && privacy.hreflang === document.documentElement.lang &&
          privacy.getBoundingClientRect().top >= licenses.getBoundingClientRect().bottom
      })()`))
    }
    await p.js("$('help').close()")
    await p.js("language('ko-KR')")
    await p.js("document.querySelectorAll('section').forEach(el=>el.style.animation='none')")
    await delay(400)
    const wc = p.win.webContents
    const picture = await new Promise(resolve => {
      wc.once('paint', (_, rect, image) => resolve(image))
      wc.invalidate()
    })
    fs.writeFileSync(path.join(base, p === a ? 'desktop.png' : 'mobile.png'), picture.toPNG())
  }
  await a.select()
  await a.until("!!$('output').value")
  const code = await a.js("$('output').value")
  assert.match(code, /^SZ2-/)
  await a.click('qr')
  await a.until("$('qrDialog').open")
  const link = await a.js("$('url').value")
  await a.js("$('qrDialog').close()")
  await b.open(code)
  await b.until("!$('decision').hidden")
  console.error('Connected, accepting in browser')
  await b.click('start')
  await Promise.all([a.done(), b.done()])
  await b.verify()
  await delay(150)
  assert.equal(rooms.size, 0)
  assert(!link.includes(code))
  console.error('Web -> web code, one claimant and streaming writes OK')
  data = Buffer.alloc(512 * 1024 + 19, 73)

  await a.select(true)
  await a.until("!!$('output').value")
  await a.click('qr')
  await a.until("$('qrDialog').open")
  const url = await a.js("$('url').value")
  await b.js('location.hash=' + JSON.stringify(new URL(url).hash))
  await b.until("!$('decision').hidden")
  assert.equal(await b.js('location.hash'), '')
  await b.click('start')
  await Promise.all([a.done(), b.done()])
  const zip = unzipSync(Buffer.from(await b.js('saved.arrayBuffer().then(b=>Array.from(new Uint8Array(b)))')))
  assert.deepEqual(Buffer.from(zip['테스트.bin']), data)
  assert.equal(zip['empty.txt'].length, 0)
  console.error('Web QR link -> web ZIP with empty file OK')

  const options = {createPeer, createSocket: () => new WebSocket(endpoint), interfaces: {},
    signal: new AbortController().signal, host: '127.0.0.1', update() {}}
  const source = path.join(temp, 'test.bin')
  fs.writeFileSync(source, data)
  const ready = Promise.withResolvers()
  const sent = transfer.share([source], {...options, update: state => {if (state.code) ready.resolve(state.code)}})
  const auto = await ready.promise
  assert.match(auto, /^SZ3-/)
  await b.open(auto)
  await b.until("!$('decision').hidden")
  await b.click('start')
  await Promise.all([sent, b.done()])
  await b.verify()
  console.error('Desktop SZ3 -> web OK')

  await a.select()
  await a.until("!!$('output').value")
  const received = await transfer.receive(await a.js("$('output').value"), temp, options)
  assert.deepEqual(fs.readFileSync(path.join(received.directory, '테스트.bin')), data)
  await a.done()
  console.error('Web SZ2 -> desktop OK')

  await a.select()
  await a.until("!!$('output').value")
  await a.click('qr')
  await a.until("$('qrDialog').open")
  const desktopFile = await openLink(await a.js("$('url').value"), temp, options)
  assert.deepEqual(fs.readFileSync(path.join(desktopFile.directory, '테스트.bin')), data)
  await a.done()
  console.error('Web download link -> desktop OK')

  const sendLink = Promise.withResolvers()
  const bundle = await require('../lib/files').collect([source], options.signal)
  const downloadService = phoneRTC.start({...options, host: null, expires: Date.now() + 30000,
    ready: sendLink.resolve, failed: sendLink.reject, expired: sendLink.reject,
    sender: {summary: bundle.summary, archive: false, send: deliver => deliver(bundle, options)}})
  await b.open(await sendLink.promise)
  await b.until("!$('decision').hidden")
  await b.click('start')
  await b.done()
  await b.verify()
  downloadService.close()
  console.error('Desktop download link -> web OK')

  await a.click('receive')
  await a.click('request')
  await a.until("!!$('url').value")
  const upload = openLink(await a.js("$('url').value"), temp, {...options, chooseUpload: async () => [source]})
  await a.until("!$('decision').hidden")
  await a.click('start')
  await Promise.all([upload, a.done()])
  await a.verify()
  console.error('Web request <- desktop link OK')

  const qr = Promise.withResolvers(), offered = Promise.withResolvers()
  const service = phoneRTC.start({...options, host: null, expires: Date.now() + 30000,
    ready: qr.resolve, offered: offered.resolve, failed: qr.reject, expired: offered.reject})
  await b.open(await qr.promise)
  await b.until("!$('decision').hidden")
  await b.js("$('picker').click=()=>{};$('start').click()")
  await b.select()
  const request = await offered.promise
  const target = await request.take().receivePhone(temp, options)
  assert.deepEqual(fs.readFileSync(path.join(target.directory, '테스트.bin')), data)
  service.close()
  await b.done()
  console.error('Desktop request <- web link OK')

  await a.click('receive')
  await a.click('request')
  await a.until("!!$('url').value")
  await b.open(await a.js("$('url').value"))
  await b.until("!$('decision').hidden")
  await b.click('start')
  await b.select()
  await a.until("!$('decision').hidden")
  await a.click('cancel')
  await b.until("!$('done').hidden")
  assert.equal(await b.js("$('indicator').textContent"), '!')
  await a.until("!$('home').hidden")
  await b.click('done')
  console.error('Web request decline without transfer OK')

  await a.js('navigator.serviceWorker.ready.then(()=>true)')
  assert(await a.js("caches.keys().then(async keys=>(await (await caches.open(keys.find(k=>k.startsWith('szshare-static-')))).keys()).every(r=>!r.url.includes('#')&&!r.url.includes('?')&&!r.url.includes('/signal')))"))
  offline = true
  await a.win.loadURL(origin + '/szshare/')
  assert(await a.js("!!$('send') && !$('home').hidden && !job"))
  await a.js('Promise.all(Array.from(document.images, image => image.decode())).then(() => true)')
  assert(await a.js(`fetch('/szshare/manifest.webmanifest').then(r => r.json()).then(async manifest => {
    for (const icon of manifest.icons) {
      const image = new Image()
      image.src = icon.src
      await image.decode()
      if (image.naturalWidth + 'x' + image.naturalHeight !== icon.sizes) return false
    }
    return true
  })`))
  for (const locale of ['en-US', 'ja-JP', 'zh-CN', 'ko-KR']) {
    const privacyUrl = await a.js(`$('language').value = '${locale}'; $('language').dispatchEvent(new Event('change'));
      $('privacyPolicy').href`)
    await a.win.loadURL(privacyUrl)
    const policy = await a.js('document.body.textContent')
    const file = locale === 'ko-KR' ? 'PRIVACY.txt' : 'PRIVACY.' + locale + '.txt'
    assert.equal(policy.trim(), fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim(), locale)
    await a.win.loadURL(origin + '/szshare/')
    assert.equal(await a.js("$('privacyPolicy').href"), privacyUrl)
  }
  console.error('All four privacy policies open offline and follow the saved language')
  assert.deepEqual(errors, [])
  console.error('PWA shell offline and static-only cache OK')
}
function fail(e) {
  console.error(String(e.stack || e).replace(/#[\w-]{43}|SZ[123]-[\w-]{40}/g, '[redacted]'))
  app.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
setTimeout(() => fail(Error('Web test timeout')), 90000)
test().then(() => {
  fs.rmSync(temp, {recursive: true, force: true})
  app.exit(0)
}, fail)
