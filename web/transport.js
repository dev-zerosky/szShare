'use strict'

// The only server messages are those from the v1 signaling exchange.
// All manifests, acknowledgements and file data use the verified RTC port.
const wire = (() => {
  const {ENDPOINT, ORIGIN, MAX_INDEX, CHUNK, validateSDP, exchange} = szProtocol
  const error = code => Object.assign(new Error(code), {code})
  const utf8 = text => new TextEncoder().encode(text)
  const random = size => crypto.getRandomValues(new Uint8Array(size))
  const encode = data => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const decode = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  const join = (...arrays) => {
    const bytes = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0))
    let offset = 0
    for (const array of arrays) { bytes.set(array, offset); offset += array.length }
    return bytes
  }
  function lengthBytes(n) {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setUint32(0, n)
    return b
  }
  function parse(text) {
    if (/^SZ[123]-[\w-]{40}$/.test(text)) {
      const bytes = decode(text.slice(4))
      if (text.startsWith('SZ1-')) throw error('lanOnly')
      if (text.startsWith('SZ2-')) return {secret: bytes, phone: false}
      if (szProtocol.local(bytes.slice(0, 4).join('.')) && new DataView(bytes.buffer).getUint16(4) >= 1024) {
        return {secret: bytes.slice(6), phone: false}
      }
    }
    const match = /^([^#]+)#([\w-]{43})$/.exec(text)
    if (match && [ORIGIN + '/szshare', ORIGIN + '/szshare/'].includes(match[1])) {
      const secret = decode(match[2])
      if (encode(secret) === match[2]) return {secret, phone: true}
    }
    if (match && /^http:\/\/[\d.]+:\d+\/$/.test(match[1])) throw error('lanOnly')
    throw error('invalid')
  }
  async function derive(secret, label, ...extra) {
    const key = await crypto.subtle.importKey('raw', secret, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, join(utf8(label), ...extra)))
  }
  const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  async function crypt(key, iv, bytes, decrypt = false) {
    const mode = {name: 'AES-GCM', iv}
    return new Uint8Array(await (decrypt ? crypto.subtle.decrypt(mode, key, bytes) : crypto.subtle.encrypt(mode, key, bytes)))
  }
  // Keep one outstanding port command and acknowledge only consumed frames.
  function peer(signal, phone) {
    const queue = []
    let command, wake, closed = false, idle
    const disconnected = Promise.withResolvers()
    const send = (kind, data) => port.onmessage({data: {kind, data}})
    function close() {
      if (closed) return
      closed = true
      clearTimeout(idle)
      signal.removeEventListener('abort', close)
      command?.reject(error('interrupted'))
      wake?.()
      disconnected.resolve()
      send('close')
    }
    function reset() {
      clearTimeout(idle)
      idle = setTimeout(close, 90000)
    }
    const port = {
      start() {},
      postMessage({kind, data}) {
        if (closed) return
        reset()
        if (kind === 'result' && command) {
          command.resolve(data)
          command = null
        } else if (kind === 'data') {
          queue.push(new Uint8Array(data))
          wake?.()
        } else close()
      }
    }
    startRTC(port, undefined, phone)
    signal.addEventListener('abort', close, {once: true})
    reset()
    function call(kind, data) {
      if (closed || command) throw error('interrupted')
      const pending = command = Promise.withResolvers()
      send(kind, data)
      return pending.promise
    }
    async function read(length) {
      const result = new Uint8Array(length)
      for (let offset = 0; offset < length;) {
        signal.throwIfAborted()
        if (!queue.length) {
          if (closed) throw error('interrupted')
          await new Promise(resolve => { wake = resolve })
          wake = null
          continue
        }
        const head = queue[0]
        const n = Math.min(head.length, length - offset)
        result.set(head.subarray(0, n), offset)
        offset += n
        if (n === head.length) {
          queue.shift()
          if (!closed) send('ack')
        } else queue[0] = head.subarray(n)
      }
      return result
    }
    return {call, read, close, write: bytes => call('write', bytes), disconnected: disconnected.promise,
      async finish() {
        if (closed) return
        clearTimeout(idle)
        idle = setTimeout(close, 5000)
        await disconnected.promise
      }}
  }

  async function connect(secret, signal, phone, ready) {
    const key = label => derive(secret, 'szshare/signal/v1/' + label)
    const room = encode(await key('room'))
    async function seal(type, sdp) {
      const iv = random(12)
      return encode(join(iv, await crypt(await aes(await key(type)), iv, utf8(validateSDP(sdp)))))
    }
    async function open(type, box) {
      if (typeof box !== 'string' || !/^[\w-]{39,10923}$/.test(box)) throw error('badLink')
      const bytes = decode(box)
      const data = await crypt(await aes(await key(type)), bytes.slice(0, 12), bytes.slice(12), true)
      return validateSDP(new TextDecoder().decode(data))
    }
    signal.throwIfAborted()
    const timeout = new AbortController()
    const setup = AbortSignal.any([signal, timeout.signal])
    let ws, rtc, timer
    try {
      let offer
      if (ready) {
        ws = new WebSocket(ENDPOINT)
        offer = await open('offer', await exchange(ws, {type: 'wait', room}, setup, 'offer', ready))
      }
      signal.throwIfAborted()
      timer = setTimeout(() => { timeout.abort(); rtc?.close() }, 40000)
      rtc = peer(signal, phone)
      if (ready) {
        const box = await seal('answer', await rtc.call('answer', offer))
        await exchange(ws, {type: 'answer', box}, setup, 'done')
      } else {
        const box = await seal('offer', await rtc.call('offer'))
        setup.throwIfAborted()
        ws = new WebSocket(ENDPOINT)
        const answer = await exchange(ws, {type: 'offer', room, box}, setup, 'answer')
        await rtc.call('accept', await open('answer', answer))
      }
      ws.close()
      await rtc.call('open')
      signal.throwIfAborted()
      return rtc
    } catch (e) {
      rtc?.close()
      signal.throwIfAborted()
      if (e.code === 'stopped') throw e
      throw error(e instanceof TypeError ? 'offline' : 'blocked')
    } finally {
      clearTimeout(timer)
      ws?.close()
    }
  }

  async function codeSession(rtc, secret, sender) {
    const nonce = random(32)
    await rtc.write(nonce)
    const other = await rtc.read(32)
    const key = label => derive(secret, 'szshare-v1/' + label, ...(sender ? [nonce, other] : [other, nonce]))
    const proof = await key('accept')
    if (sender) {
      if (!nacl.verify(proof, await rtc.read(32))) throw error('badCode')
    } else await rtc.write(proof)
    const stream = await aes(await key('stream'))
    let counter = 0n
    function iv() {
      const bytes = new Uint8Array(12)
      new DataView(bytes.buffer).setBigUint64(4, counter++)
      return bytes
    }
    return {
      receipt: await key('saved'),
      write: async bytes => rtc.write(await crypt(stream, iv(), bytes)),
      read: async n => crypt(stream, iv(), await rtc.read(n + 16), true)
    }
  }

  // Adapt the app's length-prefixed QR/link protocol to the shared authenticated channel.
  async function linkSession(rtc, secret, server) {
    let writes = Promise.resolve()
    const socket = {
      readyState: 1,
      close: rtc.close,
      send(bytes) {
        const frame = join(lengthBytes(bytes.length), bytes)
        writes = writes.then(() => rtc.write(frame))
        writes.catch(rtc.close)
      }
    }
    async function pump() {
      try {
        for (;;) {
          const n = new DataView((await rtc.read(4)).buffer).getUint32(0)
          if (n < 16 || n > (server ? CHUNK : MAX_INDEX) + 16) throw error('badLink')
          socket.onmessage({data: (await rtc.read(n)).buffer})
        }
      } finally {
        socket.readyState = 3
        socket.onclose?.()
      }
    }
    const session = phoneChannel(socket, secret, server)
    pump().catch(rtc.close)
    return {...await session, flush: () => writes}
  }
  return {error, encode, parse, utf8, random, lengthBytes, connect, codeSession, linkSession}
})()
