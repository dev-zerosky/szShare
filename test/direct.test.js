'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {EventEmitter} = require('node:events')
const net = require('node:net')
const {portPeer} = require('../lib/direct')
const {signaling} = require('../lib/signaling')
const {share, receive, decode} = require('../lib/transfer')

const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'

test('invalid IPC messages end the pending transfer without throwing in the main process', async () => {
  for (const data of [null, undefined, {kind: 'data', data: null}, {kind: 'data', data: new ArrayBuffer(16385)}]) {
    const port = new EventEmitter()
    let destroyed = 0
    port.start = port.close = port.postMessage = () => {}
    const peer = portPeer(port, new AbortController().signal, () => destroyed++)
    const pending = assert.rejects(peer.call('open'), /직접 연결/)
    port.emit('message', {data})
    await pending
    await peer.disconnected
    port.emit('message', {data: null})
    assert.equal(destroyed, 1)
  }
})

function setup(t, fail = false) {
  const tasks = []
  const listeners = new Map()
  const ports = []
  const posted = []
  let bytes = 0
  const controller = new AbortController()
  const ready = Promise.withResolvers()
  const options = {
    host: '127.0.0.1',
    interfaces: {},
    signal: controller.signal,
    update(e) { if (e.code) ready.resolve(e.code) },
    request(url, init) {
      if (init.method === 'POST') {
        assert.equal(init.headers['X-Cache'], 'no')
        assert.equal(init.headers['X-Firebase'], 'no')
        assert.ok(init.body.length < 4000)
        posted.push({url, body: init.body})
        listeners.get(url)({event: 'message', message: init.body})
        return new Response('')
      }
      const room = url.replace(/\/json$/, '')
      return new Response(new ReadableStream({
        start(stream) {
          const emit = data => stream.enqueue(Buffer.from(JSON.stringify(data) + '\n'))
          listeners.set(room, emit)
          emit({event: 'open'})
          init.signal.addEventListener('abort', () => {
            if (listeners.delete(room)) stream.close()
          }, {once: true})
        },
        cancel() { listeners.delete(room) }
      }))
    },
    createPeer(signal) {
      const id = ports.length
      const port = new EventEmitter()
      ports.push(port)
      port.start = () => {}
      port.close = () => setImmediate(() => ports[1-id]?.emit('close'))
      port.postMessage = ({kind, data}) => {
        if (kind === 'ack') return
        setImmediate(() => {
          if (fail && kind === 'open') return port.emit('close')
          if (kind === 'write') {
            assert.equal(listeners.size, 0)
            bytes += data.length
            for (let i = 0; i < data.length; i += 16384) {
              ports[1-id].emit('message', {data: {kind: 'data', data: data.subarray(i, i + 16384)}})
            }
          }
          port.emit('message', {data: {kind: 'result', data: ['answer', 'offer'].includes(kind) ? sdp : null}})
        })
      }
      return portPeer(port, signal, () => {})
    }
  }
  async function run() {
    const root = await fs.mkdtemp(path.resolve('.test-'))
    t.after(async () => {
      controller.abort()
      await Promise.allSettled(tasks)
      await fs.rm(root, {force: true, recursive: true, maxRetries: 3})
    })
    const file = path.join(root, '비공개.bin')
    const data = randomBytes(3 * 1024 * 1024 + 1)
    await fs.writeFile(file, data)
    const sent = share([file], options)
    tasks.push(sent)
    sent.catch(ready.reject)
    const code = await ready.promise
    return {sent, code, data, root}
  }
  return {run, options, posted, listeners, controller, bytes: () => bytes}
}

function slowWeb(options) {
  const closed = Promise.withResolvers()
  const createPeer = signal => {
    signal.addEventListener('abort', () => closed.resolve(), {once: true})
    return {
      call: () => closed.promise.then(() => signal.throwIfAborted()),
      close: () => closed.resolve()
    }
  }
  return {...options, interfaces: undefined, createPeer, closed: closed.promise}
}

test('local authentication cancels an in-flight WebRTC attempt', async t => {
  const sim = setup(t)
  const {sent, code, data, root} = await sim.run()
  assert.match(code, /^SZ3-[\w-]{40}$/)
  const receiver = slowWeb(sim.options)
  const result = await receive(code, root, receiver)
  await receiver.closed
  await sent
  assert.deepEqual(await fs.readFile(path.join(result.directory, '비공개.bin')), data)
  assert.equal(sim.posted.length, 0)
  assert.equal(sim.listeners.size, 0)
})

test('WebRTC starts before a stalled local handshake times out and closes it', async t => {
  const sim = setup(t)
  const {sent, code, data, root} = await sim.run()
  const stalled = net.createServer()
  const closed = Promise.withResolvers()
  stalled.on('connection', socket => socket.on('close', closed.resolve).resume())
  await new Promise(resolve => stalled.listen(0, '127.0.0.1', resolve))
  t.after(() => stalled.close())
  const connect = net.connect
  let timedOut = false
  const probe = t.mock.method(net, 'connect', opts =>
    connect({...opts, port: stalled.address().port}).on('timeout', () => { timedOut = true }))
  const result = await receive(code, root, {...sim.options, interfaces: undefined})
  await sent
  await closed.promise
  assert.equal(timedOut, false)
  assert.equal(probe.mock.callCount(), 1)
  assert.deepEqual(await fs.readFile(path.join(result.directory, '비공개.bin')), data)
  assert.equal(sim.posted.length, 2)
})

test('simultaneous local and remote receivers cannot both receive the same share', async t => {
  const sim = setup(t)
  const {sent, code, root} = await sim.run()
  const local = new AbortController()
  const remote = new AbortController()
  const first = receive(code, root, slowWeb({...sim.options, signal: local.signal}))
  const second = receive(code, root, {...sim.options, signal: remote.signal})
  const results = Promise.allSettled([first, second])
  await Promise.any([first, second])
  await sent
  local.abort()
  remote.abort()
  assert.equal((await results).filter(r => r.status === 'fulfilled').length, 1)
  assert.equal((await fs.readdir(root)).filter(name => name.startsWith('szShare-')).length, 1)
})

test('an authenticated local transfer never restarts over the internet', async t => {
  const sim = setup(t)
  const {sent, code, root} = await sim.run()
  await fs.writeFile(path.join(root, '비공개.bin'), 'changed')
  await Promise.all([assert.rejects(sent, /변경/),
    assert.rejects(receive(code, root, slowWeb(sim.options)))])
  assert.equal(sim.posted.length, 0)
  assert.deepEqual(await fs.readdir(root), ['비공개.bin'])
})

test('if TCP binding is unavailable an internet-only code remains usable', async t => {
  const sim = setup(t)
  t.mock.method(net.Server.prototype, 'listen', function () {
    throw Object.assign(new Error('blocked'), {code: 'EACCES'})
  })
  const {sent, code, root} = await sim.run()
  assert.equal(decode(code).internet, true)
  await Promise.all([sent, receive(code, root, sim.options)])
  assert.equal(sim.posted.length, 2)
})

test('signaling ends before file data, direct transfer preserves all bytes', async t => {
  const sim = setup(t)
  const {sent, code, data, root} = await sim.run()
  const [sender, receiver] = await Promise.all([sent, receive(code, root, sim.options)])
  assert.equal(sender.total, data.length)
  assert.deepEqual(await fs.readFile(path.join(receiver.directory, '비공개.bin')), data)
  assert.ok(sim.bytes() > data.length)
  assert.equal(sim.posted.length, 2)
  assert.ok(!JSON.stringify(sim.posted).includes(decode(code).secret.toString('base64url')))
})

test('direct connection failure never falls back to a server', async t => {
  const sim = setup(t, true)
  const {sent, code, root} = await sim.run()
  await Promise.all([assert.rejects(sent), assert.rejects(receive(code, root, sim.options))])
  assert.equal(sim.bytes(), 0)
  assert.equal(sim.posted.length, 2)
  assert.deepEqual(await fs.readdir(root), ['비공개.bin'])
})

test('expired and cancelled internet codes close the subscription', async t => {
  for (const cancel of [false, true]) {
    const sim = setup(t)
    sim.options.lifetime = 50
    const {sent} = await sim.run()
    if (cancel) sim.controller.abort()
    await assert.rejects(sent, cancel ? {name:'AbortError'} : /만료/)
    assert.equal(sim.posted.length, 0)
    assert.equal(sim.listeners.size, 0)
  }
})

test('no relay candidates or arbitrary file payloads can be published', async () => {
  let calls = 0
  const service = signaling(randomBytes(30), () => { calls++ })
  for (const data of [Buffer.from('file'), 'file', sdp + 'a=candidate:1 1 udp 1 1.2.3.4 123 typ relay\r\n']) {
    await assert.rejects(service.answer(data), /직접 연결/)
  }
  assert.equal(calls, 0)
})
