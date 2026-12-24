'use strict'

const net = require('node:net')
const os = require('node:os')
const {once} = require('node:events')
const crypto = require('node:crypto')
const files = require('./files')
const {connect} = require('./direct')

const {CHUNK, EXPIRE, local} = require('./protocol')
const invalid = '올바른 szShare 코드를 붙여넣어 주세요.'
const interrupted = '연결이 끊어졌습니다. 새 코드로 다시 시도해 주세요.'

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

function onLink(host, interfaces = os.networkInterfaces()) {
  const target = host.split('.').map(Number)
  return Object.values(interfaces).flat().some(item => {
    if (item.family !== 'IPv4' || !item.netmask || item.netmask === '0.0.0.0') return false
    const ip = item.address.split('.').map(Number)
    return item.netmask.split('.').every((mask, i) => (ip[i] & mask) === (target[i] & mask))
  })
}

function encode(host, port, secret, localOnly) {
  const data = Buffer.alloc(30)
  data.set(host.split('.').map(Number))
  data.writeUInt16BE(port, 4)
  data.set(secret, 6)
  return (localOnly ? 'SZ1-' : 'SZ3-') + data.toString('base64url')
}

function decode(code) {
  if (typeof code !== 'string' || !/^SZ[123]-[\w-]{40}$/.test(code)) throw new Error(invalid)
  const data = Buffer.from(code.slice(4), 'base64url')
  if (code.startsWith('SZ2-')) return {internet: true, secret: data}
  const host = data.subarray(0, 4).join('.')
  const port = data.readUInt16BE(4)
  if (!local(host) || port < 1024) throw new Error(invalid)
  return {host, port, secret: data.subarray(6), auto: code.startsWith('SZ3-')}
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

async function readPayload(destination, io, stream, {signal, update, expected, onEntries}, authenticated) {
  const read = async length => stream.open(await io.read(length + 16))
  const length = (await read(4)).readUInt32BE()
  signal.throwIfAborted()
  authenticated?.()
  if (!length || length > files.MAX_INDEX) throw new Error('파일 목록이 너무 큽니다.')
  const entries = JSON.parse((await read(length)).toString())
  const summary = files.validate(entries)
  if (expected && ['name', 'count', 'files', 'total'].some(key => summary[key] !== expected[key])) {
    throw new Error(interrupted)
  }
  onEntries?.(entries)
  const tick = progress(summary, update)
  tick(0)
  const directory = await files.save(entries, destination, async size => {
    const data = await read(size)
    tick(size)
    return data
  }, CHUNK, signal)
  return {...summary, directory}
}

async function shareInternet(bundle, options, secret, ready, claim) {
  const {signal} = options
  const peer = await connect(secret, options, ready)
  try {
    const io = channel(peer.socket, signal)
    const nonce = crypto.randomBytes(32)
    await io.write(nonce)
    const stream = session(secret, nonce, await io.read(32))
    if (!crypto.timingSafeEqual(await io.read(32), stream.proof)) throw new Error(interrupted)
    if (!claim()) throw new Error(interrupted)
    await sendPayload(bundle, io, stream, options)
    if (!crypto.timingSafeEqual(await io.read(32), stream.receipt)) throw new Error(interrupted)
    return bundle.summary
  } finally {
    peer.close()
  }
}

async function receiveInternet(secret, destination, options, authenticated) {
  const peer = await connect(secret, options)
  try {
    const io = channel(peer.socket, options.signal)
    const clientNonce = crypto.randomBytes(32)
    const stream = session(secret, await io.read(32), clientNonce)
    await io.write(Buffer.concat([clientNonce, stream.proof]))
    const result = await readPayload(destination, io, stream, options, authenticated)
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
  options.onPrepared?.(bundle)
  options.onEntries?.(bundle.entries)
  const {summary} = bundle
  const internet = new AbortController()
  const sockets = new Set()
  const server = net.createServer()
  server.maxConnections = 8
  let port
  try {
    if (host !== '127.0.0.1' || options.host) {
      server.listen({host, port: 0, signal})
      await once(server, 'listening', {signal})
      port = server.address().port
    }
  } catch (error) {
    signal.throwIfAborted()
    if (!['EADDRNOTAVAIL', 'EADDRINUSE', 'EACCES', 'EPERM'].includes(error.code)) throw error
  }
  const secret = crypto.randomBytes(port ? 24 : 30)
  let accepted = false, connecting = false
  let timer, code, expires, remoteError
  const done = Promise.withResolvers()
  const cancel = () => done.reject(signal.reason)
  signal.addEventListener('abort', cancel, {once: true})
  function announce(localOnly = false, retryState = {}) {
    if (accepted || signal.aborted || internet.signal.aborted) return
    const upgraded = !localOnly && code?.startsWith('SZ1-')
    if (!code) {
      expires = Date.now() + lifetime
      timer = setTimeout(() => done.reject(new Error('코드가 만료되었습니다. 다시 보내 주세요.')), lifetime)
    }
    // Keep the same LAN credentials and expiry. An already shared SZ3 code
    // remains valid locally while the signaling socket reconnects.
    if (!code || upgraded) code = port ? encode(host, port, secret, localOnly) : 'SZ2-' + secret.toString('base64url')
    update({...retryState, stage: 'waiting', code, expires, localOnly, upgraded, ...summary})
  }
  // Only the first authenticated peer can start the payload on either transport.
  function claim(socket, fromPhone = false) {
    if (accepted || signal.aborted || !code || Date.now() >= expires) return false
    accepted = true
    clearTimeout(timer)
    if (socket || fromPhone) internet.abort()
    if (server.listening) server.close()
    for (const peer of sockets) if (peer !== socket) peer.destroy()
    return true
  }
  // All three ways to receive the same selection share a single claim.
  options.onPhoneReady?.({
    summary, archive: bundle.entries.length !== 1 || bundle.entries[0].size === null,
    // Reserve space for ZIP32 file headers, UTF-8 names and the central directory.
    get tooLarge() {
      return bundle.entries.length >= 65535 ||
        summary.total + 22 + bundle.entries.reduce((n, entry) => n + 96 + 2 * Buffer.byteLength(entry.name), 0) >= 0xffffffff
    },
    async send(deliver) {
      if (!claim(null, true)) throw new Error(interrupted)
      try {
        await deliver(bundle, options)
        done.resolve({...summary, phone: true})
      } catch (error) {
        done.reject(error)
        throw error
      }
    }
  })
  options.onNearbyReady?.(async ({socket, io, stream}) => {
    if (socket.destroyed || !claim(socket)) {
      socket.destroy()
      throw new Error(interrupted)
    }
    try {
      await sendPayload(bundle, io, stream, options)
      if (!crypto.timingSafeEqual(await io.read(32), stream.receipt)) throw new Error(interrupted)
      done.resolve(summary)
    } catch (error) {
      done.reject(error)
    } finally {
      socket.destroy()
    }
  })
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
      if (!crypto.timingSafeEqual(proof, stream.proof) || !claim(socket)) return
      active = true
      socket.setTimeout(60000)
      await sendPayload(bundle, io, stream, options)
      if (!crypto.timingSafeEqual(await io.read(32), stream.receipt)) throw new Error(interrupted)
      done.resolve(summary)
    } catch (error) {
      if (active) done.reject(error)
    } finally {
      socket.destroy()
      sockets.delete(socket)
      if (remoteError && !accepted && !sockets.size) done.reject(remoteError)
    }
  })
  try {
    const remote = {
      ...options, signal: AbortSignal.any([signal, internet.signal]), lifetime,
      update(state) {
        if (!internet.signal.aborted) {
          if (state.stage === 'retrying' && port) return announce(true, state)
          if (state.stage === 'connecting') connecting = true
          update(state)
        }
      }
    }
    shareInternet(bundle, remote, secret, announce, claim).then(done.resolve, error => {
      if (internet.signal.aborted) return
      if (port && !connecting && !accepted && !signal.aborted) announce(true)
      else if (!accepted && sockets.size && !signal.aborted) remoteError = error
      else done.reject(error)
    })
    return await done.promise
  } finally {
    internet.abort()
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    if (server.listening) server.close()
    for (const socket of sockets) socket.destroy()
  }
}

async function receiveLocal({host, port, secret, auto}, destination, options, authenticated) {
  const {signal} = options
  const socket = net.connect({host, port, family: 4})
  const io = localChannel(socket, signal)
  if (auto) socket.setTimeout(1500)
  try {
    try {
      await once(socket, 'connect', {signal})
    } catch (error) {
      if (!auto && !signal.aborted && !onLink(host, options.interfaces)) {
        throw Object.assign(new Error('Local network required'), {code: 'localCodeOnly'})
      }
      throw error
    }
    const nonce = await io.read(32)
    const clientNonce = crypto.randomBytes(32)
    const stream = session(secret, nonce, clientNonce)
    await io.write(Buffer.concat([clientNonce, stream.proof]))
    const result = await readPayload(destination, io, stream, options, () => {
      authenticated?.()
      socket.setTimeout(60000)
    })
    await io.write(stream.receipt)
    return result
  } finally {
    socket.destroy()
  }
}

async function receive(code, destination, options) {
  const {signal} = options
  signal.throwIfAborted()
  const target = decode(code)
  if (target.internet || (target.auto && !onLink(target.host, options.interfaces))) {
    return receiveInternet(target.secret, destination, options)
  }
  if (!target.auto) return receiveLocal(target, destination, options)

  // The sender accepts one proof. Stop the other attempt on the first
  // authenticated header, before creating a destination directory.
  const lan = new AbortController()
  const web = new AbortController()
  const attempt = controller => ({...options, signal: AbortSignal.any([signal, controller.signal])})
  try {
    return await Promise.any([
      receiveLocal(target, destination, attempt(lan), () => web.abort()),
      receiveInternet(target.secret, destination, attempt(web), () => lan.abort())
    ])
  } catch (error) {
    signal.throwIfAborted()
    throw error.errors[web.signal.aborted ? 0 : 1]
  } finally {
    lan.abort()
    web.abort()
  }
}

async function receiveNearby({socket, io, stream, summary}, destination, options) {
  const stop = () => socket.destroy()
  options.signal.addEventListener('abort', stop, {once: true})
  try {
    options.signal.throwIfAborted()
    socket.setTimeout(60000)
    await io.write(stream.seal(Buffer.from([1])))
    const result = await readPayload(destination, io, stream, {...options, expected: summary})
    await io.write(stream.receipt)
    return result
  } finally {
    options.signal.removeEventListener('abort', stop)
    socket.destroy()
  }
}

module.exports = {share, receive, receiveNearby, address, decode, local, onLink, session, localChannel, channel, progress, CHUNK}
