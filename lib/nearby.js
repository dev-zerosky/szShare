'use strict'

const crypto = require('node:crypto')
const dgram = require('node:dgram')
const net = require('node:net')
const os = require('node:os')
const {once} = require('node:events')
const {local, onLink, address, localChannel, session} = require('./transfer')
const {checkName} = require('./protocol')

const GROUP = '239.255.73.83'
const PORT = 47763
const HELLO = Buffer.from('szShare/nearby/1\n')
const MAX_OFFER = 2048

function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 255 &&
    !/[\x00-\x1f\x7f\p{Bidi_Control}]/u.test(name)
}

function sameLan(ip, host, interfaces) {
  if (!local(ip) || !net.isIPv4(ip)) return false
  const adapter = Object.values(interfaces).flat().find(item => item.address === host)
  return !!adapter && onLink(ip, {lan: [adapter]})
}

function fingerprint(key) {
  const n = crypto.createHash('sha256').update(key).digest().readUInt32BE()
  return String(n % 1000000).padStart(6, '0')
}

function keys() {
  const key = crypto.createECDH('prime256v1')
  const pub = key.generateKeys(undefined, 'compressed')
  return {key, pub}
}

// Only the sender probes the multicast group. Replies are unicast and scoped
// to the current search. Neither packet contains a file name or transfer code.
function scan({host = address(), interfaces = os.networkInterfaces(), port = PORT, group = GROUP, changed, failed}) {
  const udp = dgram.createSocket('udp4')
  const query = Buffer.concat([HELLO, crypto.randomBytes(16)])
  const devices = new Map()
  let timer, closed = false
  function close() {
    if (closed) return
    closed = true
    clearInterval(timer)
    udp.close()
    devices.clear()
  }
  function fail() {
    if (closed) return
    close()
    failed()
  }
  const notify = () => changed(Array.from(devices.values(), ({id, name, pin}) => ({id, name, pin})))
  function probe() {
    if (closed) return
    let removed = false
    for (const [id, peer] of devices) {
      if (Date.now() - peer.seen > 7000) removed = devices.delete(id)
    }
    if (removed) notify()
    udp.send(query, port, group, error => { if (error) fail() })
  }
  udp.on('error', fail)
  udp.on('message', (packet, from) => {
    if (closed || packet.length > 512 || !packet.subarray(0, query.length).equals(query) ||
        from.port !== port || !sameLan(from.address, host, interfaces)) return
    const data = packet.subarray(query.length)
    if (data.length < 36 || data.readUInt16BE() < 1024 || ![2, 3].includes(data[2])) return
    const pub = data.subarray(2, 35)
    const name = data.subarray(35).toString()
    if (!validName(name)) return
    const id = pub.toString('base64url')
    const previous = devices.get(id)
    if (previous) {
      if (previous.ip === from.address && previous.port === data.readUInt16BE()) previous.seen = Date.now()
    } else if (devices.size < 32) {
      devices.set(id, {id, name, pin: fingerprint(pub), pub, ip: from.address, host, port: data.readUInt16BE(), seen: Date.now()})
      notify()
    }
  })
  udp.bind(0, host, () => {
    if (closed) return
    try {
      udp.setMulticastInterface(host)
      udp.setMulticastTTL(1)
      timer = setInterval(probe, 2000)
      probe()
    } catch { fail() }
  })
  return {close, find: id => devices.get(id)}
}

// The receiver's temporary public key is pinned to the selected device.
// A fresh challenge and an ephemeral sender key bind the encrypted offer,
// approval and file stream to this TCP connection.
async function invite(device, summary, signal, name = os.hostname()) {
  signal.throwIfAborted()
  const {host, ip, port, pub} = device
  const sender = keys()
  const secret = sender.key.computeSecret(pub)
  const socket = net.connect({host: ip, localAddress: host, port, family: 4})
  const io = localChannel(socket, signal)
  try {
    await once(socket, 'connect', {signal})
    if (!(await io.read(HELLO.length)).equals(HELLO)) throw new Error('Invalid peer')
    const stream = session(secret, await io.read(32), sender.pub)
    const {count, files, total, name: file} = summary
    const body = Buffer.from(JSON.stringify({name, file, count, files, total}))
    if (body.length > MAX_OFFER) throw new Error('Invalid offer')
    const size = Buffer.alloc(2)
    size.writeUInt16BE(body.length)
    await io.write(Buffer.concat([sender.pub, size, stream.seal(body)]))
    socket.setTimeout(35000)
    const answer = stream.open(await io.read(17))
    if (answer[0] !== 1) {
      socket.destroy()
      return null
    }
    socket.setTimeout(60000)
    return {socket, io, stream}
  } catch (error) {
    socket.destroy()
    throw error
  }
}

function listen({host = address(), interfaces = os.networkInterfaces(), port = PORT,
  name = os.hostname(), ready, offered, failed}) {
  const {key, pub} = keys()
  const server = net.createServer()
  const udp = dgram.createSocket({type: 'udp4', reuseAddr: true})
  const controller = new AbortController()
  const {signal} = controller
  const recent = new Map()
  let pending
  function close() {
    if (signal.aborted) return
    controller.abort()
    pending?.destroy()
    if (server.listening) server.close()
    udp.close()
  }
  function fail() {
    if (signal.aborted) return
    close()
    failed()
  }
  server.on('error', fail)
  udp.on('error', fail)
  server.maxConnections = 1
  server.on('connection', async socket => {
    if (signal.aborted || pending || !sameLan(socket.remoteAddress, host, interfaces)) return socket.destroy()
    pending = socket
    // Ownership passes to receiveNearby on approval. Closing discovery then
    // stops only unapproved connections, not this accepted stream.
    const io = localChannel(socket, new AbortController().signal)
    let withdrawn, timeout
    socket.once('close', () => {
      clearTimeout(timeout)
      if (pending === socket) {
        pending = null
        withdrawn?.()
      }
    })
    try {
      const nonce = crypto.randomBytes(32)
      await io.write(Buffer.concat([HELLO, nonce]))
      const senderKey = await io.read(33)
      const stream = session(key.computeSecret(senderKey), nonce, senderKey)
      const length = (await io.read(2)).readUInt16BE()
      if (!length || length > MAX_OFFER) throw new Error('Invalid offer')
      const {name: device, file, count, files, total} = JSON.parse(stream.open(await io.read(length + 16)).toString())
      checkName(file)
      if (!validName(device) || !Number.isInteger(count) || count < 1 || count > 100000 ||
          !Number.isInteger(files) || files < 0 || files > 100000 || !Number.isSafeInteger(total) || total < 0) {
        throw new Error('Invalid offer')
      }
      signal.throwIfAborted()
      const summary = {name: file, count, files, total}
      socket.setTimeout(0)
      socket.once('end', () => socket.destroy())
      const acceptBy = Date.now() + 30000
      timeout = setTimeout(() => socket.destroy(), 30000)
      withdrawn = offered({
        device, ip: socket.remoteAddress, summary, acceptBy,
        take() {
          if (Date.now() >= acceptBy || socket.destroyed || pending !== socket || signal.aborted) throw new Error('Expired offer')
          clearTimeout(timeout)
          pending = null
          return {socket, io, stream, summary}
        },
        decline() {
          if (pending === socket && !socket.destroyed) socket.end(stream.seal(Buffer.from([0])))
        }
      })
    } catch { socket.destroy() }
  })
  server.listen({host, port: 0, signal}, () => {
    if (signal.aborted) return
    const endpoint = Buffer.alloc(2)
    endpoint.writeUInt16BE(server.address().port)
    const reply = Buffer.concat([endpoint, pub, Buffer.from(name)])
    udp.on('message', (msg, from) => {
      if (signal.aborted || pending || msg.length !== HELLO.length + 16 ||
          !msg.subarray(0, HELLO.length).equals(HELLO) || !sameLan(from.address, host, interfaces)) return
      const now = Date.now()
      if (now - (recent.get(from.address) || 0) < 500) return
      for (const [ip, time] of recent) if (now - time > 2000) recent.delete(ip)
      if (recent.size >= 64) return
      recent.set(from.address, now)
      udp.send(Buffer.concat([msg, reply]), from.port, from.address, () => {})
    })
    udp.bind(port, () => {
      if (signal.aborted) return
      try {
        udp.addMembership(GROUP, host)
        ready(fingerprint(pub))
      } catch { fail() }
    })
  })
  return {close}
}

module.exports = {listen, scan, invite, validName}
