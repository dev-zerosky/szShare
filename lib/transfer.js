'use strict'

const net = require('node:net')
const os = require('node:os')
const {once} = require('node:events')
const crypto = require('node:crypto')
const files = require('./files')
const {connect} = require('./direct')

const CHUNK = 256 * 1024
const EXPIRE = 10 * 60 * 1000
const invalid = '올바른 szShare 코드를 붙여넣어 주세요.'
const interrupted = '연결이 끊어졌습니다. 새 코드로 다시 시도해 주세요.'

function local(ip) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.0\.0\.1$)/.test(ip)
}

function address() {
  const interfaces = Object.entries(os.networkInterfaces())
  const virtual = name => /virtual|vethernet|vmware|vbox|docker|wsl|vpn|tap|tunnel/i.test(name)
  interfaces.sort(([a],[b]) => Number(virtual(a)) - Number(virtual(b)))
  for (const [, list] of interfaces) {
    const found = list.find(i => i.family === 'IPv4' && !i.internal && local(i.address))
    if (found) return found.address
  }
  return '127.0.0.1'
}

function encode(host, port, secret) {
  const data = Buffer.alloc(30)
  data.set(host.split('.').map(Number))
  data.writeUInt16BE(port, 4)
  data.set(secret, 6)
  return 'SZ1-' + data.toString('base64url')
}

function decode(code) {
  if (typeof code !== 'string' || !/^SZ[12]-[\w-]{40}$/.test(code)) throw new Error(invalid)
  const data = Buffer.from(code.slice(4), 'base64url')
  if (code.startsWith('SZ2-')) return {internet: true, secret: data}
  const host = data.subarray(0, 4).join('.')
  const port = data.readUInt16BE(4)
  if (!local(host) || port < 1024) throw new Error(invalid)
  return {host, port, secret: data.subarray(6)}
}

// A fresh challenge from each peer binds both proofs and the stream key to this connection.
function session(secret, serverNonce, clientNonce) {
  const derive = label => crypto.createHmac('sha256', secret)
    .update('szshare-v1/' + label).update(serverNonce).update(clientNonce).digest()
  const key = derive('stream')
  let counter = 0n
  function nextIV() {
    const iv = Buffer.alloc(12)
    iv.writeBigUInt64BE(counter++, 4)
    return iv
  }
  return {
    proof: derive('accept'),
    receipt: derive('saved'),
    seal(data) {
      const cipher = crypto.createCipheriv('aes-256-gcm', key, nextIV())
      return Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()])
    },
    open(data) {
      const cipher = crypto.createDecipheriv('aes-256-gcm', key, nextIV())
      cipher.setAuthTag(data.subarray(-16))
      return Buffer.concat([cipher.update(data.subarray(0, -16)), cipher.final()])
    }
  }
}

function localChannel(socket, signal) {
  socket.setNoDelay(true)
  socket.setTimeout(10000, () => socket.destroy(new Error('연결 시간이 초과되었습니다.')))
  socket.on('error', () => {}) // Read/write operations handle the failure.
  const abort = () => socket.destroy()
  signal.addEventListener('abort', abort, {once: true})
  socket.once('close', () => signal.removeEventListener('abort', abort))
  return channel(socket, signal)
}

function channel(socket, signal) {
  let input
  let pending = Buffer.alloc(0)
  return {
    async read(length) {
      const out = Buffer.allocUnsafe(length)
      for (let offset = 0; offset < length;) {
        signal.throwIfAborted()
        if (!pending.length) {
          input ??= socket[Symbol.asyncIterator]()
          const {value, done} = await input.next()
          if (done) throw new Error(interrupted)
          pending = value
        }
        const count = pending.copy(out, offset)
        pending = pending.subarray(count)
        offset += count
      }
      return out
    },
    write(data) {
      signal.throwIfAborted()
      return new Promise((resolve, reject) => {
        socket.write(data, error => error ? reject(error) : resolve())
      })
    }
  }
}

function progress(summary, update) {
  let last = 0
  let bytes = 0
  return (length) => {
    bytes += length
    if (bytes !== length && bytes !== summary.total && Date.now() - last < 100) return
    last = Date.now()
    update({stage: 'moving', ...summary, bytes})
  }
}

async function sendPayload({entries, index, sources, summary}, io, stream, {signal, update}) {
  const tick = progress(summary, update)
  tick(0)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(index.length)
  await io.write(stream.seal(length))
  await io.write(stream.seal(index))
  for (const [i, entry] of entries.entries()) {
    signal.throwIfAborted()
    if (entry.size === null) continue
    await files.readSource(sources[i], entry.size, async chunk => {
      await io.write(stream.seal(chunk))
      tick(chunk.length)
    }, CHUNK)
  }
  await io.write(stream.seal(Buffer.alloc(0)))
}

async function readPayload(destination, io, stream, {signal, update}) {
  const read = async length => stream.open(await io.read(length + 16))
  const length = (await read(4)).readUInt32BE()
  if (!length || length > files.MAX_INDEX) throw new Error('파일 목록이 너무 큽니다.')
  const entries = JSON.parse((await read(length)).toString())
  const summary = files.validate(entries)
  const tick = progress(summary, update)
  tick(0)
  const directory = await files.save(entries, destination, async size => {
    const data = await read(size)
    tick(size)
    return data
  }, CHUNK, signal)
  return {...summary, directory}
}

async function shareInternet(bundle, options) {
  const {signal, update, lifetime = EXPIRE} = options
  const secret = crypto.randomBytes(30)
  const code = 'SZ2-' + secret.toString('base64url')
  const peer = await connect(secret, {...options, lifetime}, () => {
    update({stage: 'waiting', code, expires: Date.now() + lifetime, ...bundle.summary})
  })
  try {
    const io = channel(peer.socket, signal)
    const nonce = crypto.randomBytes(32)
    await io.write(nonce)
    const stream = session(secret, nonce, await io.read(32))
    if (!crypto.timingSafeEqual(await io.read(32), stream.proof)) throw new Error(interrupted)
    await sendPayload(bundle, io, stream, options)
    if (!crypto.timingSafeEqual(await io.read(32), stream.receipt)) throw new Error(interrupted)
    return bundle.summary
  } finally {
    peer.close()
  }
}

async function receiveInternet(secret, destination, options) {
  const peer = await connect(secret, options)
  try {
    const io = channel(peer.socket, options.signal)
    const clientNonce = crypto.randomBytes(32)
    const stream = session(secret, await io.read(32), clientNonce)
    await io.write(Buffer.concat([clientNonce, stream.proof]))
    const result = await readPayload(destination, io, stream, options)
    await io.write(stream.receipt)
    // Let the sender read the receipt before closing the data channel.
    const timeout = setTimeout(peer.close, 5000)
    await peer.disconnected
    clearTimeout(timeout)
    return result
  } finally {
    peer.close()
  }
}

async function share(paths, options) {
  const {signal, update, host = address(), lifetime = EXPIRE} = options
  const bundle = await files.collect(paths, signal)
  signal.throwIfAborted()
  if (options.internet) return shareInternet(bundle, options)
  const {summary} = bundle
  const secret = crypto.randomBytes(24)
  const sockets = new Set()
  const server = net.createServer()
  server.maxConnections = 8
  let accepted = false
  let timer
  const done = Promise.withResolvers()
  const cancel = () => done.reject(signal.reason)
  signal.addEventListener('abort', cancel, {once: true})
  server.on('error', done.reject)
  server.on('connection', async socket => {
    sockets.add(socket)
    let active = false
    try {
      const io = localChannel(socket, signal)
      const nonce = crypto.randomBytes(32)
      await io.write(nonce)
      const clientNonce = await io.read(32)
      const stream = session(secret, nonce, clientNonce)
      const proof = await io.read(32)
      if (accepted || !crypto.timingSafeEqual(proof, stream.proof)) return
      accepted = active = true
      clearTimeout(timer)
      server.close()
      for (const peer of sockets) if (peer !== socket) peer.destroy()
      socket.setTimeout(60000)
      await sendPayload(bundle, io, stream, options)
      if (!crypto.timingSafeEqual(await io.read(32), stream.receipt)) throw new Error(interrupted)
      done.resolve(summary)
    } catch (error) {
      if (active) done.reject(error)
    } finally {
      socket.destroy()
      sockets.delete(socket)
    }
  })
  try {
    server.listen(0, host, () => {
      const code = encode(host, server.address().port, secret)
      timer = setTimeout(() => done.reject(new Error('코드가 만료되었습니다. 다시 보내 주세요.')), lifetime)
      update({stage: 'waiting', code, expires: Date.now() + lifetime, ...summary})
    })
    return await done.promise
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    server.close()
    for (const socket of sockets) socket.destroy()
  }
}

async function receive(code, destination, options) {
  const {signal} = options
  signal.throwIfAborted()
  const {host, port, secret, internet} = decode(code)
  if (internet) return receiveInternet(secret, destination, options)
  const socket = net.connect({host, port, family: 4})
  const io = localChannel(socket, signal)
  try {
    await once(socket, 'connect', {signal})
    const nonce = await io.read(32)
    const clientNonce = crypto.randomBytes(32)
    const stream = session(secret, nonce, clientNonce)
    await io.write(Buffer.concat([clientNonce, stream.proof]))
    socket.setTimeout(60000)
    const result = await readPayload(destination, io, stream, options)
    await io.write(stream.receipt)
    return result
  } finally {
    socket.destroy()
  }
}

module.exports = {share, receive, address, decode}
