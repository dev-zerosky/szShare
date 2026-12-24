'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const WebSocket = require('ws')
const phone = require('../lib/phone')
const phoneRTC = require('../lib/phone-rtc')
const phoneChannel = require('../lib/phone-channel')
const {share, receive, CHUNK} = require('../lib/transfer')

const host = '127.0.0.1'
const timeout = 10000

async function setup(t, send = false) {
  const root = await fs.mkdtemp(path.resolve('.test-phone-'))
  const destination = path.join(root, 'received')
  const controller = new AbortController()
  const offered = Promise.withResolvers()
  const waiting = Promise.withResolvers()
  const data = randomBytes(CHUNK + 37)
  const options = {
    host, signal: controller.signal, createSocket: () => { throw new Error('offline') },
    update(state) { if (state.stage === 'waiting') waiting.resolve(state) },
    onPhoneReady(value) { sender = value }
  }
  let sender, sent, server, code
  t.after(async () => {
    controller.abort()
    server?.close()
    await sent?.catch(() => {})
    await fs.rm(root, {recursive: true, force: true, maxRetries: 3})
  })
  if (send) {
    const source = path.join(root, '보고서.bin')
    await fs.writeFile(source, data)
    sent = share([source], options)
    sent.catch(waiting.reject)
    code = (await waiting.promise).code
  }
  server = await phone.open({host, sender, expires: Date.now() + timeout,
    offered: offered.resolve, expired: () => {}})
  const url = new URL(server.link)
  async function connect(key = Buffer.from(url.hash.slice(1), 'base64url'), origin = url.origin) {
    const ws = new WebSocket('ws://' + url.host + '/transfer', {origin})
    ws.on('error', () => {})
    t.after(() => ws.terminate())
    // ws may deliver the first message in the same tick as the upgrade.
    const io = await new Promise((resolve, reject) => {
      ws.once('error', reject)
      ws.once('open', () => resolve(phoneChannel(ws, key)))
    })
    return {ws, io}
  }
  return {server, url, connect, offered: offered.promise, data, options, sent, code, destination, controller}
}

test('phone QR only serves the local client and permits connections to its own socket', {timeout}, async t => {
  const {url} = await setup(t)
  assert.equal(url.hostname, host)
  assert.equal(url.protocol, 'http:')
  const page = await fetch(url.origin)
  const policy = page.headers.get('content-security-policy').split('; ')
  assert.ok(policy.includes('connect-src ws://' + url.host))
  const html = await page.text()
  assert.match(html, /src="\/protocol.js"/)
  assert.equal(await (await fetch(new URL('/protocol.js', url))).text(), await fs.readFile('lib/protocol.js', 'utf8'))
  assert.match(html, /<img [^>]*src="\.\/icon.png"/)
  assert.doesNotMatch(html, /https?:|rtc\.js|signal\.js|internet\.js/i)
  const icon = await fetch(new URL('/icon.png', url))
  assert.deepEqual(Buffer.from(await icon.arrayBuffer()), await fs.readFile('ui/icon.png'))
  const script = await (await fetch(new URL('/phone.js', url))).text()
  assert.match(script, /new WebSocket\('ws:\/\/' \+ location\.host \+ '\/transfer'\)/)
  assert.doesNotMatch(script, /RTCPeerConnection|https?:\/\/|wss:\/\//i)
})

test('phone page is local, requires QR proof and does not serve unrelated files', {timeout}, async t => {
  const p = await setup(t)
  const page = await fetch(p.url.origin)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  assert.ok(!(await page.text()).includes(p.url.hash.slice(1)))
  assert.equal((await fetch(p.url.origin + '/package.json')).status, 404)
  await assert.rejects(p.connect(randomBytes(32), 'https://example.org'))
  await assert.rejects(p.connect(randomBytes(32)))
  const {io} = await p.connect()
  assert.equal((await io.next()).mode, 'upload')
  io.send([{name: '../file', size: 4}])
  await io.expect('invalid')
  await assert.rejects(fs.stat(p.destination), {code: 'ENOENT'})
})

test('phone upload rejects direction controls before asking the PC for approval', {timeout}, async t => {
  const p = await setup(t)
  const {io} = await p.connect()
  assert.equal((await io.next()).mode, 'upload')
  io.send([{name: 'report\u200f.txt', size: 5}])
  await io.expect('invalid')
  await assert.rejects(fs.stat(p.destination), {code: 'ENOENT'})
})

test('phone receives a single file intact and consumes the desktop code once', {timeout}, async t => {
  const p = await setup(t, true)
  const {io} = await p.connect()
  const offer = await io.next()
  assert.equal(offer.archive, false)
  assert.equal(offer.mode, 'download')
  io.send('download')
  assert.deepEqual(await io.next(), [{name: '보고서.bin', size: p.data.length}])
  io.send('ready')
  for (let i = 0; i < p.data.length; i += CHUNK) {
    assert.deepEqual(Buffer.from(await io.receive()), p.data.subarray(i, i + CHUNK))
    io.send('ack')
  }
  await io.expect('end')
  io.send('received')
  assert.equal((await p.sent).phone, true)
  await assert.rejects(receive(p.code, p.destination, p.options))
  await assert.rejects(p.connect())
})

test('closing the QR screen leaves the original code usable', {timeout}, async t => {
  const p = await setup(t, true)
  const {io} = await p.connect()
  await io.next()
  p.server.close()
  await assert.rejects(io.next())
  const [result] = await Promise.all([receive(p.code, p.destination, p.options), p.sent])
  assert.deepEqual(await fs.readFile(path.join(result.directory, '보고서.bin')), p.data)
})

test('phone upload waits for approval and saves multiple files including empty files', {timeout}, async t => {
  const p = await setup(t)
  const {io} = await p.connect()
  await io.next()
  io.send([{name: '자료.bin', size: p.data.length}, {name: 'empty.txt', size: 0}])
  const request = await p.offered
  assert.equal(request.summary.total, p.data.length)
  await assert.rejects(fs.stat(p.destination), {code: 'ENOENT'})
  const saving = request.take().receivePhone(p.destination, p.options)
  await io.expect('accepted')
  for (let i = 0; i < p.data.length; i += CHUNK) {
    io.write(p.data.subarray(i, i + CHUNK))
    await io.expect('ack')
  }
  io.send('end')
  await io.expect('saved')
  const {directory} = await saving
  assert.deepEqual(await fs.readFile(path.join(directory, '자료.bin')), p.data)
  assert.equal((await fs.stat(path.join(directory, 'empty.txt'))).size, 0)
})

test('declining the phone upload saves nothing', {timeout}, async t => {
  const p = await setup(t)
  const {io} = await p.connect()
  await io.next()
  io.send([{name: 'ignore.bin', size: 100}])
  const request = await p.offered
  request.decline()
  await io.expect('declined')
  assert.throws(() => request.take())
  await assert.rejects(fs.stat(p.destination), {code: 'ENOENT'})
})

test('cancelling an approved phone upload removes partial files', {timeout}, async t => {
  const p = await setup(t)
  const {io} = await p.connect()
  await io.next()
  io.send([{name: 'partial.bin', size: p.data.length}])
  const saving = (await p.offered).take().receivePhone(p.destination, p.options)
  await io.expect('accepted')
  io.write(p.data.subarray(0, CHUNK))
  await io.expect('ack')
  p.controller.abort()
  await assert.rejects(saving)
  assert.deepEqual(await fs.readdir(p.destination), [])
})

test('unused phone QR expires and closes the temporary listener', {timeout}, async () => {
  const expiry = Promise.withResolvers()
  const session = await phone.open({host, expires: Date.now() + 80, expired: expiry.resolve})
  await expiry.promise
  await assert.rejects(fetch(session.link))
})

test('an unavailable signaling service automatically selects a revocable local QR', {timeout}, async t => {
  const ready = Promise.withResolvers()
  const session = phoneRTC.start({
    host, expires: Date.now() + timeout,
    createSocket() { throw new TypeError('offline') },
    ready: (link, online) => ready.resolve({link, online}),
    failed: ready.reject, expired: ready.reject
  })
  t.after(session.close)
  const {link, online} = await ready.promise
  assert.equal(online, false)
  assert.equal(new URL(link).hostname, host)
  assert.equal((await fetch(link)).status, 200)
  session.close()
  await assert.rejects(fetch(link))
})
