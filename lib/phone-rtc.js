'use strict'

const {randomBytes} = require('node:crypto')
const {EventEmitter} = require('node:events')
const {ORIGIN} = require('./signaling')
const {connect} = require('./direct')
const {channel, CHUNK} = require('./transfer')
const phone = require('./phone')
const phoneChannel = require('./phone-channel')

// Adapt the ordered data channel to the same message interface as LAN phones.
// The mobile page prefixes each encrypted message with its big-endian length.
function phoneSocket(peer, signal, maxPayload = CHUNK) {
  const stream = channel(peer.socket, signal)
  const closed = Promise.withResolvers()
  let writes = Promise.resolve(), timer
  const socket = Object.assign(new EventEmitter(), {
    readyState: 1,
    closed: closed.promise,
    send(data) {
      const frame = Buffer.allocUnsafe(data.length + 4)
      frame.writeUInt32BE(data.length)
      frame.set(data, 4)
      writes = writes.then(() => stream.write(frame)).catch(terminate)
    },
    close() {
      if (socket.readyState !== 1) return
      socket.readyState = 2
      // Let the browser receive the final receipt or rejection and disconnect.
      timer = setTimeout(terminate, 5000)
    },
    terminate
  })
  function terminate() {
    if (socket.readyState === 3) return
    socket.readyState = 3
    clearTimeout(timer)
    peer.close()
    socket.onclose?.()
    socket.emit('close')
    closed.resolve()
  }
  async function read() {
    while (socket.readyState === 1) {
      const size = (await stream.read(4)).readUInt32BE()
      if (size < 16 || size > maxPayload + 16) return terminate()
      const payload = await stream.read(size)
      socket.onmessage({data: Uint8Array.from(payload).buffer})
    }
  }
  peer.disconnected.then(terminate)
  read().catch(terminate)
  return socket
}

function start(options) {
  const {host, expires, ready, expired, failed, createSocket, createPeer} = options
  const key = randomBytes(32)
  const controller = new AbortController()
  const {signal} = controller
  let local, closed = false, claimed = false, advertised = false
  const expiry = setTimeout(() => { close(); expired() }, Math.max(0, expires - Date.now()))
  const fallback = setTimeout(useLocal, 5000)

  function close() {
    closed = true
    clearTimeout(expiry)
    clearTimeout(fallback)
    if (!claimed) controller.abort()
    local?.close()
  }

  async function useLocal() {
    if (signal.aborted || claimed) return
    controller.abort()
    clearTimeout(fallback)
    try {
      local = await phone.open({host, expires, sender: options.sender, offered: options.offered, expired})
      if (closed) return local.close()
      clearTimeout(expiry)
      ready(local.link, false)
    } catch {
      if (!closed) { close(); failed() }
    }
  }

  async function listen() {
    while (!signal.aborted && !claimed) {
      let registered = false
      try {
        const peer = await connect(key, {
          signal, lifetime: Math.max(0, expires - Date.now()), createSocket, createPeer,
          phone: true, update() {}
        }, () => {
          registered = true
          clearTimeout(fallback)
          if (!advertised) ready(ORIGIN + '/szshare#' + key.toString('base64url'), true)
          advertised = true
        })
        const ws = phoneSocket(peer, signal)
        try {
          peer.setIdleTimeout(10000)
          const io = await phoneChannel(ws, key, true)
          signal.throwIfAborted()
          peer.setIdleTimeout(0)
          await phone.serve(ws, io, options, null, () => {
            signal.throwIfAborted()
            claimed = true
            clearTimeout(expiry)
            peer.setIdleTimeout(90000)
          })
          await ws.closed
        } catch { ws.terminate() }
      } catch {
        if (!registered || host) return useLocal()
      }
      // A declined request or disconnected browser may scan again until expiry.
    }
  }
  listen()
  return {close}
}

module.exports = {start, phoneSocket}
