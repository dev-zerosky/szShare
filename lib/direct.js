'use strict'

const path = require('node:path')
const {Readable} = require('node:stream')
const {setTimeout: delay} = require('node:timers/promises')
const {signaling} = require('./signaling')

const FAILED = '직접 연결에 실패했습니다. 공유기나 방화벽이 연결을 차단했을 수 있습니다.'
const RETRY_DELAYS = [1000, 3000, 6000]

function browserPeer(signal, phone) {
  const {BrowserWindow, MessageChannelMain} = require('electron')
  const worker = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../ui/rtc.js'), contextIsolation: true,
      sandbox: true, nodeIntegration: false, backgroundThrottling: false
    }
  })
  const {port1, port2} = new MessageChannelMain()
  const peer = portPeer(port1, signal, () => worker.destroy())
  worker.webContents.once('render-process-gone', peer.close)
  worker.loadFile(path.join(__dirname, '../ui/rtc.html')).then(() => {
    if (!worker.isDestroyed()) worker.webContents.postMessage('rtc-port', phone ? 'phone' : null, [port2])
  }).catch(peer.close)
  return peer
}

function portPeer(port, signal, destroy) {
  let pending, timer, idle = 60000, held = 0, closed = false
  const disconnected = Promise.withResolvers()
  const ack = () => port.postMessage({kind: 'ack'})
  const incoming = new Readable({
    highWaterMark: 512 * 1024,
    read() {
      while (held && !closed) { held--; ack() }
    }
  })
  incoming.on('error', () => {})
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    signal.removeEventListener('abort', close)
    pending?.reject(new Error(FAILED))
    incoming.push(null)
    disconnected.resolve()
    port.close()
    destroy()
  }
  function reset() {
    clearTimeout(timer)
    if (idle) timer = setTimeout(close, idle)
  }
  function call(kind, data) {
    if (closed || pending) throw new Error(FAILED)
    pending = Promise.withResolvers()
    port.postMessage({kind, data})
    reset()
    return pending.promise
  }
  port.on('message', event => {
    if (closed) return
    if (!event.data) return close()
    const {kind, data} = event.data
    reset()
    if (kind === 'result' && pending) {
      pending.resolve(data)
      pending = null
    } else if (kind === 'data') {
      if (!(data instanceof ArrayBuffer || data instanceof Uint8Array) ||
          !data.byteLength || data.byteLength > 16384) return close()
      if (incoming.push(Buffer.from(data))) ack()
      else held++
    } else close()
  })
  port.on('close', close)
  signal.addEventListener('abort', close, {once: true})
  port.start()
  reset()
  return {
    setIdleTimeout(ms) { idle = ms; reset() },
    call, close, disconnected: disconnected.promise,
    socket: {
      [Symbol.asyncIterator]: () => incoming[Symbol.asyncIterator](),
      write(bytes, callback) { call('write', bytes).then(() => callback(), callback) }
    }
  }
}

// No file arguments cross this boundary. Dispose the signaling subscription
// before returning the connected peer to the file protocol.
async function connect(secret, {signal, lifetime, update, createPeer = browserPeer, createSocket, phone = false}, ready) {
  const signaller = signaling(secret, createSocket)
  const timeout = new AbortController()
  const setup = AbortSignal.any([signal, timeout.signal])
  let peer, timer, expired = false
  function deadline(ms, waiting = false) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      expired = waiting
      timeout.abort()
      peer?.close()
    }, ms)
  }
  try {
    signal.throwIfAborted()
    let offer
    if (ready) {
      // Only re-register a waiting room. Never replay an offer or a transfer.
      for (let attempt = 0; ; attempt++) {
        try {
          offer = await signaller.wait(setup, () => {
            deadline(lifetime, true)
            ready()
          })
          break
        } catch (error) {
          clearTimeout(timer)
          if (setup.aborted || !(error instanceof TypeError) || attempt >= RETRY_DELAYS.length) throw error
          update({stage: 'retrying', retry: attempt + 1, limit: RETRY_DELAYS.length})
          await delay(RETRY_DELAYS[attempt], undefined, {signal: setup})
        }
      }
      update({stage: 'connecting'})
    }
    setup.throwIfAborted()
    deadline(40000)
    peer = createPeer(signal, phone)
    if (ready) {
      const answer = await peer.call('answer', offer)
      await signaller.answer(answer, setup)
    } else {
      const answer = await signaller.offer(await peer.call('offer'), setup)
      await peer.call('accept', answer)
    }
    await peer.call('open')
    setup.throwIfAborted()
    return peer
  } catch (error) {
    peer?.close()
    signal.throwIfAborted()
    if (expired) throw new Error('코드가 만료되었습니다. 다시 보내 주세요.')
    if (error.code === 'stopped') throw error
    if (error instanceof TypeError) throw new Error('연결 정보 서비스에 접속할 수 없습니다. 인터넷 연결을 확인해 주세요.')
    throw new Error(FAILED, {cause: error})
  } finally {
    clearTimeout(timer)
    timeout.abort()
    signaller.close()
  }
}

module.exports = {connect, portPeer}
