'use strict'

const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const {once} = require('node:events')
const {randomBytes} = require('node:crypto')
const {WebSocketServer} = require('ws')
const qr = require('qrcode-generator')
const files = require('./files')
const {local, onLink, progress, CHUNK} = require('./transfer')
const phoneChannel = require('./phone-channel')

const assets = new Map([
  ['/', '../ui/phone.html'],
  ['/icon.png', '../ui/icon.png'],
  ['/phone.css', '../ui/phone.css'],
  ['/progress.js', '../ui/progress.js'],
  ['/phone.js', '../ui/phone.js'],
  ['/channel.js', 'phone-channel.js'],
  ['/protocol.js', 'protocol.js'],
  ['/nacl.js', '../node_modules/tweetnacl/nacl-fast.min.js'],
  ['/zip.js', '../node_modules/fflate/umd/index.js']
])

function matrix(link) {
  const code = qr(0, 'M')
  code.addData(link)
  code.make()
  const length = code.getModuleCount()
  return Array.from({length}, (_, y) => Array.from({length}, (_, x) => code.isDark(y, x)))
}

function uploadEntries(items) {
  if (!Array.isArray(items) || !items.length || items.length > 1000) throw new Error('Invalid upload')
  const entries = items.map(({name, size}) => {
    if (typeof name !== 'string' || name.includes('/') || size === null) {
      throw new Error('Invalid upload')
    }
    return {name, size}
  })
  return {entries, summary: files.validate(entries)}
}

// The transfer owns the socket after acceptance. There is at most one
// unacknowledged chunk, including while the phone is building a ZIP.
async function withSocket(ws, signal, work) {
  const stop = () => ws.terminate()
  signal.addEventListener('abort', stop, {once: true})
  try {
    signal.throwIfAborted()
    const result = await work()
    ws.close()
    return result
  } catch (error) {
    stop()
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
  }
}

async function sendFiles(io, bundle, {signal, update, onEntries}, client = false) {
  if (client) onEntries?.(bundle.entries)
  const tick = progress(bundle.summary, update)
  if (!client) tick(0)
  io.write(bundle.index)
  if (client) {
    update({stage: 'approval', ...bundle.summary, deadline: Date.now() + 30000})
    if (await io.next() !== 'accepted') throw Object.assign(new Error('Declined'), {code: 'notAccepted'})
    tick(0)
  } else await io.expect('ready')
  for (const [i, entry] of bundle.entries.entries()) {
    signal.throwIfAborted()
    if (entry.size === null) continue
    await files.readSource(bundle.sources[i], entry.size, async chunk => {
      io.write(chunk)
      await io.expect('ack')
      tick(chunk.length)
    }, CHUNK)
  }
  io.send('end')
  await io.expect(client ? 'saved' : 'received')
}

async function receiveFiles(io, {entries, summary}, destination, {signal, update, onEntries}, client = false) {
  onEntries?.(entries)
  const tick = progress(summary, update)
  tick(0)
  io.send(client ? 'ready' : 'accepted')
  const directory = await files.save(entries, destination, async size => {
    if (!size) {
      await io.expect('end')
      return
    }
    const bytes = await io.receive(size)
    tick(size)
    io.send('ack')
    return bytes
  }, CHUNK, signal)
  io.send(client ? 'received' : 'saved')
  return {...summary, directory}
}

async function open({host, sender, expires, offered, expired}) {
  const adapter = Object.values(os.networkInterfaces()).flat().find(item => item.address === host)
  if (!adapter || !local(host)) throw new Error('No LAN')
  const key = randomBytes(32)
  const sockets = new Set()
  const wss = new WebSocketServer({noServer: true, maxPayload: CHUNK + 16, perMessageDeflate: false})
  let authority, timer, reserved, closed = false
  const allowed = req => !closed && Date.now() < expires && req.headers.host === authority &&
    local(req.socket.remoteAddress) && onLink(req.socket.remoteAddress, {lan: [adapter]})
  const server = http.createServer({headersTimeout: 10000, requestTimeout: 15000}, async (req, res) => {
    const asset = assets.get(req.url)
    if (!allowed(req) || !asset || req.method !== 'GET') return res.writeHead(404).end()
    try {
      const content = await fs.readFile(path.join(__dirname, asset))
      res.writeHead(200, {
        'Content-Type': asset.endsWith('.png') ? 'image/png' :
          (req.url === '/' ? 'text/html' : asset.endsWith('.css') ? 'text/css' : 'text/javascript') + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self'; connect-src ws://" + authority + "; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'
      }).end(content)
    } catch { res.writeHead(500).end() }
  })
  server.maxConnections = 24
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.setTimeout(15000, () => socket.destroy())
  })
  function close(keep) {
    if (closed) return
    closed = true
    clearTimeout(timer)
    server.close()
    wss.close()
    for (const socket of sockets) if (socket !== keep) socket.destroy()
    if (keep) keep.setTimeout(90000)
  }
  function expire() {
    if (closed) return
    close()
    expired()
  }
  async function connect(ws, socket) {
    ws.on('error', () => ws.terminate())
    ws.once('close', () => {
      if (reserved === ws) reserved = null
    })
    socket.setTimeout(10000)
    const io = await phoneChannel(ws, key, true)
    if (closed || reserved || Date.now() >= expires) return ws.terminate()
    reserved = ws
    socket.setTimeout(0)
    await serve(ws, io, {sender, expires, offered}, socket.remoteAddress, () => close(socket))
  }
  server.on('upgrade', (req, socket, head) => {
    if (!allowed(req) || req.url !== '/transfer' || req.headers.origin !== 'http://' + authority || reserved) {
      return socket.destroy()
    }
    wss.handleUpgrade(req, socket, head, ws => connect(ws, socket).catch(() => ws.terminate()))
  })
  try {
    server.listen(0, host)
    await once(server, 'listening')
    server.on('error', expire)
    authority = host + ':' + server.address().port
    const link = 'http://' + authority + '/#' + key.toString('base64url')
    timer = setTimeout(expire, Math.max(0, expires - Date.now()))
    return {link, close: () => close()}
  } catch (error) {
    close()
    throw error
  }
}

async function serve(ws, io, {sender, expires, offered}, ip, begin) {
  let withdraw, deadline
  function cleanup() {
    clearTimeout(deadline)
    withdraw?.()
  }
  ws.once('close', cleanup)
  if (sender) {
    const {summary, archive} = sender
    const tooLarge = archive && sender.tooLarge
    io.send({mode: 'download', summary, archive, tooLarge, chunk: CHUNK})
    if (tooLarge) return ws.close()
    await io.expect('download')
    if (Date.now() >= expires || ws.readyState !== 1) throw new Error('Expired')
    await sender.send((bundle, options) => {
      begin()
      return withSocket(ws, options.signal, () => sendFiles(io, bundle, options))
    })
    return
  }
  io.send({mode: 'upload', chunk: CHUNK})
  let offer
  try {
    offer = uploadEntries(await io.next())
  } catch { io.send('invalid'); ws.close(); return }
  if (Date.now() >= expires || ws.readyState !== 1) throw new Error('Expired')
  function decline() {
    clearTimeout(deadline)
    withdraw?.()
    withdraw = null
    if (ws.readyState === 1) {
      io.send('declined')
      ws.close()
    }
  }
  const acceptBy = Math.min(expires, Date.now() + 30000)
  deadline = setTimeout(decline, acceptBy - Date.now())
  withdraw = offered({
    ip, phone: true, acceptBy, summary: offer.summary, names: offer.entries.map(e => e.name),
    decline,
    take() {
      if (Date.now() >= acceptBy || ws.readyState !== 1) throw new Error('Expired')
      clearTimeout(deadline)
      begin()
      return {receivePhone: (dir, options) => withSocket(ws, options.signal, () => receiveFiles(io, offer, dir, options))}
    }
  })
}

module.exports = {open, matrix, serve, sendFiles, receiveFiles, withSocket}
