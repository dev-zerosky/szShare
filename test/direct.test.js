'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {EventEmitter} = require('node:events')
const net = require('node:net')
const {connect, portPeer} = require('../lib/direct')
const {openLink, parseLink} = require('../lib/link')
const files = require('../lib/files')
const phoneRTC = require('../lib/phone-rtc')
const phoneChannel = require('../lib/phone-channel')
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
    createSocket(url) {
      assert.equal(url, 'wss://www.dev-zerosky.com/v1/signal')
      let id, caller
      const ws = {
        readyState: 0,
        close() {
          this.readyState = 3
          if (id) listeners.delete(id)
        },
        emit(message) {
          queueMicrotask(() => this.onmessage?.({data: JSON.stringify(message)}))
        },
        send(text) {
          const {type, room, box} = JSON.parse(text)
          if (type === 'wait') {
            id = room
            listeners.set(room, (peer, box) => {
              caller = peer
              this.emit({type: 'offer', box})
            })
            return this.emit({type: 'ready'})
          }
          posted.push(text)
          if (type === 'offer') return listeners.get(room)(this, box)
          assert.equal(type, 'answer')
          this.emit({type: 'done'})
          caller.emit({type: 'answer', box})
        }
      }
      queueMicrotask(() => { ws.readyState = 1; ws.onopen?.() })
      return ws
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

test('temporary registration failure allows LAN immediately and upgrades to an internet code', {timeout: 6000}, async t => {
  const sim = setup(t)
  const {createSocket, update} = sim.options
  const online = Promise.withResolvers()
  let attempts = 0, local
  sim.options.createSocket = url => {
    if (++attempts === 1) throw new TypeError('offline')
    return createSocket(url)
  }
  sim.options.update = state => {
    update(state)
    if (state.localOnly) local = state
    if (state.upgraded) online.resolve(state)
  }
  const {sent, code, root, data} = await sim.run()
  assert.match(code, /^SZ1-/)
  assert.equal(local.retry, 1)
  const recovered = await online.promise
  assert.equal(attempts, 2)
  assert.equal(recovered.code, code.replace('SZ1-', 'SZ3-'))
  assert.equal(recovered.expires, local.expires)
  assert.equal(recovered.localOnly, false)
  const [, received] = await Promise.all([sent, receive(recovered.code, root, sim.options)])
  assert.deepEqual(await fs.readFile(path.join(received.directory, '비공개.bin')), data)
})

test('a dropped waiting connection re-registers without changing the code or expiry', {timeout: 6000}, async t => {
  const sim = setup(t)
  const {createSocket, update} = sim.options
  const again = Promise.withResolvers()
  const waiting = []
  let socket
  sim.options.createSocket = url => (socket = createSocket(url))
  sim.options.update = state => {
    update(state)
    if (state.stage === 'waiting') waiting.push(state)
    if (waiting.length === 3) again.resolve()
  }
  const {sent, code} = await sim.run()
  socket.onclose()
  await again.promise
  assert.deepEqual(waiting.map(s => s.localOnly), [false, true, false])
  assert.ok(waiting.every(s => s.code === code && s.expires === waiting[0].expires))
  sim.controller.abort()
  await assert.rejects(sent, {name: 'AbortError'})
  assert.equal(sim.listeners.size, 0)
})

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

test('online QR closes its room on cancellation and expiry, even without a LAN', {timeout: 3000}, async t => {
  for (const cancel of [true, false]) {
    const sim = setup(t)
    const ready = Promise.withResolvers()
    const expired = Promise.withResolvers()
    const session = phoneRTC.start({
      host: null, createSocket: sim.options.createSocket, expires: Date.now() + 80,
      ready: (link, online) => ready.resolve({link, online}),
      failed: ready.reject, expired: expired.resolve
    })
    t.after(session.close)
    const {link, online} = await ready.promise
    assert.equal(online, true)
    assert.match(link, /^https:\/\/www\.dev-zerosky\.com\/szshare#[\w-]{43}$/)
    assert.equal(sim.listeners.size, 1)
    assert.ok(!sim.listeners.has(new URL(link).hash.slice(1)))
    if (cancel) session.close()
    else await expired.promise
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(sim.listeners.size, 0)
  }
})

test('phone WebRTC reassembles encrypted blocks and survives QR dismissal after acceptance', {timeout: 5000}, async t => {
  const sim = setup(t)
  const root = await fs.mkdtemp(path.resolve('.test-phone-'))
  const ready = Promise.withResolvers()
  const offered = Promise.withResolvers()
  const session = phoneRTC.start({
    ...sim.options, expires: Date.now() + 4000, ready: ready.resolve, offered: offered.resolve,
    failed: ready.reject, expired: offered.reject
  })
  t.after(async () => {
    session.close()
    sim.controller.abort()
    await fs.rm(root, {recursive: true, force: true, maxRetries: 3})
  })
  const key = Buffer.from(new URL(await ready.promise).hash.slice(1), 'base64url')
  const peer = await connect(key, {...sim.options, phone: true})
  const ws = phoneRTC.phoneSocket(peer, sim.options.signal)
  const io = await phoneChannel(ws, key)
  const {mode, chunk} = await io.next()
  assert.equal(mode, 'upload')
  const data = randomBytes(chunk + 1)
  io.send([{name: 'private.bin', size: data.length}])
  const request = await offered.promise
  assert.deepEqual(await fs.readdir(root), [])
  assert.deepEqual(request.names, ['private.bin'])
  const target = request.take()
  session.close()
  const received = target.receivePhone(root, sim.options)
  await io.expect('accepted')
  for (let offset = 0; offset < data.length; offset += chunk) {
    io.write(data.subarray(offset, offset + chunk))
    await io.expect('ack')
  }
  io.send('end')
  await io.expect('saved')
  ws.terminate()
  const {directory} = await received
  assert.deepEqual(await fs.readFile(path.join(directory, 'private.bin')), data)
  assert.equal(sim.posted.length, 2)
  for (const text of sim.posted) {
    assert.ok(!text.includes('private.bin') && !text.includes(key.toString('base64url')))
  }
})

test('links must be complete szShare URLs or canonical LAN addresses on this subnet', () => {
  const key = randomBytes(32)
  const suffix = '#' + key.toString('base64url')
  const interfaces = {lan: [{family: 'IPv4', address: '192.168.5.2', netmask: '255.255.255.0'}]}
  const origin = 'https://www.dev-zerosky.com/szshare'
  assert.deepEqual(parseLink(origin + suffix), {key})
  assert.equal(parseLink('http://192.168.5.3:4000/' + suffix, interfaces).authority, '192.168.5.3:4000')
  assert.throws(() => parseLink('http://192.168.7.2:4000/' + suffix, interfaces), {code: 'localLinkOnly'})
  for (const url of [origin + '/', origin + '?q=1', 'https://www.dev-zerosky.com@other.test/szshare',
    'http://127.0.0.1:5555/', 'http://192.168.5.5:123/', 'http://10.1.1.1:65536/', 'http://1.1.1.1:8888/']) {
    assert.throws(() => parseLink(url + suffix, interfaces), {code: 'invalidLink'})
  }
  assert.throws(() => parseLink(origin + suffix.slice(0, -1)), {code: 'invalidLink'})
})

test('desktop rejects unsafe link previews before requesting the file list', {timeout: 8000}, async t => {
  const sim = setup(t)
  const ready = Promise.withResolvers()
  let requested = false
  const session = phoneRTC.start({
    ...sim.options, expires: Date.now() + 60000, ready: ready.resolve, failed: ready.reject, expired: ready.reject,
    sender: {summary: {name: 'report\u202e.txt', count: 1, files: 1, total: 5}, archive: false,
      send() { requested = true; throw Error('Unexpected download') }}
  })
  t.after(() => { session.close(); sim.controller.abort() })
  await assert.rejects(openLink(await ready.promise, process.cwd(), sim.options), {code: 'badName'})
  assert.equal(requested, false)
})

for (const upload of [false, true]) {
  test('desktop opens ' + (upload ? 'a request link with explicit approval' : 'a download link'), {timeout: 8000}, async t => {
    const sim = setup(t)
    const root = await fs.mkdtemp(path.resolve('.test-link-'))
    const ready = Promise.withResolvers()
    const offered = Promise.withResolvers()
    const data = randomBytes(300001)
    const src = path.join(root, 'sample.bin')
    await fs.writeFile(src, data)
    const bundle = await files.collect([src], sim.options.signal)
    const session = phoneRTC.start({
      ...sim.options, expires: Date.now() + 60000, ready: ready.resolve, offered: offered.resolve,
      failed: ready.reject, expired: offered.reject,
      sender: upload ? null : {summary: bundle.summary, archive: false, send: deliver => deliver(bundle, sim.options)}
    })
    t.after(async () => {
      session.close()
      sim.controller.abort()
      await fs.rm(root, {recursive: true, force: true, maxRetries: 3})
    })
    let chosen = false
    const events = []
    const client = openLink(await ready.promise, root, {
      ...sim.options, update: e => events.push(e.stage),
      chooseUpload() { chosen = true; return [src] }
    })
    const server = async () => {
      const request = await offered.promise
      assert.ok(request.acceptBy > Date.now())
      assert.deepEqual(await fs.readdir(root), ['sample.bin'])
      return request.take().receivePhone(root, sim.options)
    }
    const [result, received] = await Promise.all([client, upload && server()])
    assert.equal(chosen, upload)
    assert.equal(events.includes('approval'), upload)
    assert.ok(events.includes('moving'))
    assert.deepEqual(await fs.readFile(path.join((received || result).directory, 'sample.bin')), data)
    assert.equal(sim.posted.length, 2)
    for (const text of sim.posted) assert.ok(!text.includes('sample.bin'))
  })
}

test('no usable network does not produce a loopback transfer code', async t => {
  const sim = setup(t)
  t.mock.method(require('node:os'), 'networkInterfaces', () => ({}))
  const states = []
  await assert.rejects(share([__filename], {...sim.options, host: undefined, lifetime: 300,
    createSocket() { throw new Error('offline') }, update: state => states.push(state)}))
  assert.ok(!states.some(state => state.code))
})
