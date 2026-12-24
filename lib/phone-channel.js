'use strict'

// Shared by Node and the phone browser. The QR secret stays in the URL fragment.
// Each endpoint chooses a fresh random nonce prefix and authenticates the
// other endpoint's challenge before either side discloses any file information.
async function phoneChannel(socket, key, server = false) {
  const box = typeof module === 'undefined' ? window.nacl : require('tweetnacl')
  socket.binaryType = 'arraybuffer'
  let pending, buffered, closed = false
  const disconnected = new Error('Disconnected')
  socket.onclose = () => {
    closed = true
    pending?.reject(disconnected)
  }
  socket.onmessage = event => {
    if (!(event.data instanceof ArrayBuffer) || buffered) {
      socket.close()
      return
    }
    const data = new Uint8Array(event.data)
    if (pending) {
      pending.resolve(data)
      pending = null
    } else buffered = data
  }
  function read() {
    if (buffered) {
      const result = buffered
      buffered = null
      return result
    }
    if (closed || pending) throw disconnected
    return new Promise((resolve, reject) => { pending = {resolve, reject} })
  }
  const prefix = box.randomBytes(16)
  socket.send(prefix)
  const peer = await read()
  if (peer.length !== 16) throw disconnected
  function counter(seed, direction) {
    const nonce = new Uint8Array(24)
    nonce.set(seed)
    nonce[16] = Number(direction)
    const view = new DataView(nonce.buffer)
    let seq = 0
    return () => {
      if (seq > 0xffffffff) throw disconnected
      view.setUint32(20, seq++)
      return nonce
    }
  }
  const outgoing = counter(prefix, server)
  const incoming = counter(peer, !server)
  function write(bytes) {
    if (socket.readyState !== 1) throw disconnected
    socket.send(box.secretbox(bytes, outgoing(), key))
  }
  async function receive(size) {
    const bytes = box.secretbox.open(await read(), incoming(), key)
    if (!bytes || (size !== undefined && bytes.length !== size)) throw disconnected
    return bytes
  }
  write(peer)
  if (!box.verify(await receive(16), prefix)) throw disconnected
  return {
    write, receive,
    send: value => write(new TextEncoder().encode(JSON.stringify(value))),
    next: async () => JSON.parse(new TextDecoder().decode(await receive())),
    async expect(value) {
      if (await this.next() !== value) throw disconnected
    }
  }
}

if (typeof module !== 'undefined') module.exports = phoneChannel
