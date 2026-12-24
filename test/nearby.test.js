'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {createSocket} = require('node:dgram')
const {once} = require('node:events')
const nearby = require('../lib/nearby')
const {share, receive, receiveNearby} = require('../lib/transfer')

async function pair(t) {
  const host = '127.0.0.1'
  // Let Windows select an available UDP port outside its reserved ranges.
  const probe = createSocket('udp4')
  probe.bind(0)
  await once(probe, 'listening')
  const {port} = probe.address()
  await new Promise(resolve => probe.close(resolve))
  const root = await fs.mkdtemp(path.resolve('.test-nearby-'))
  const source = path.join(root, '자료')
  const destination = path.join(root, 'downloads')
  const controller = new AbortController()
  const ready = Promise.withResolvers()
  const found = Promise.withResolvers()
  const waiting = Promise.withResolvers()
  const request = Promise.withResolvers()
  const withdrawn = Promise.withResolvers()
  const options = {
    host, signal: controller.signal,
    createSocket: () => { throw new TypeError('offline') },
    update: state => { if (state.stage === 'waiting') waiting.resolve(state) },
    onNearbyReady: send => { options.send = send }
  }
  let scan, sent
  const listener = nearby.listen({
    host, port, name: 'RECEIVER', ready: ready.resolve,
    failed: () => ready.reject(new Error('listener failed')),
    offered(offer) { request.resolve(offer); return withdrawn.resolve }
  })
  t.after(async () => {
    scan?.close()
    listener.close()
    controller.abort()
    await sent?.catch(() => {})
    await fs.rm(root, {recursive: true, force: true, maxRetries: 3})
  })
  const pin = await ready.promise
  scan = nearby.scan({
    // The default suite works even when a sandbox filters multicast packets.
    group: process.env.SZSHARE_TEST_MULTICAST ? undefined : host,
    host, port, changed: list => { if (list.length) found.resolve(list[0]) },
    failed: () => found.reject(new Error('scan failed'))
  })
  const device = await found.promise
  assert.equal(device.pin, pin)
  assert.equal(device.name, 'RECEIVER')
  assert.deepEqual(Object.keys(device).sort(), ['id', 'name', 'pin'])
  const data = randomBytes(530000)
  await fs.mkdir(path.join(source, 'empty'), {recursive: true})
  await fs.writeFile(path.join(source, 'hello.bin'), data)
  sent = share([source], options)
  sent.catch(waiting.reject)
  const state = await waiting.promise
  const invite = (signal = controller.signal, summary = state) =>
    nearby.invite(scan.find(device.id), summary, signal, 'SENDER')
  return {listener, scan, data, destination, sent, options, state, invite, request: request.promise, withdrawn: withdrawn.promise}
}

test('nearby discovery, explicit approval and a direct encrypted folder transfer', {timeout: 10000}, async t => {
  const p = await pair(t)
  const inviting = p.invite()
  const offer = await p.request
  assert.equal(offer.device, 'SENDER')
  assert.equal(offer.summary.name, '자료')
  assert.equal(offer.summary.total, p.data.length)
  assert.equal(offer.summary.files, 1)
  await assert.rejects(fs.stat(p.destination), {code:'ENOENT'})
  const peer = offer.take()
  p.listener.close()
  const receiving = receiveNearby(peer, p.destination, p.options)
  const [result] = await Promise.all([receiving, inviting.then(p.options.send), p.sent])
  assert.deepEqual(await fs.readFile(path.join(result.directory,'자료','hello.bin')), p.data)
  assert.deepEqual(await fs.readdir(path.join(result.directory,'자료','empty')), [])
  await assert.rejects(receive(p.state.code, p.destination, p.options))
})

test('nearby rejects invalid filenames before presenting an approval request', {timeout: 10000}, async t => {
  const p = await pair(t)
  for (const name of ['NUL.txt', 'a\u200fb']) {
    const result = await Promise.race([
      p.request.then(() => 'prompt'),
      p.invite(undefined, {...p.state, name}).then(() => 'accepted', () => 'rejected')
    ])
    assert.equal(result, 'rejected')
  }
  await assert.rejects(fs.stat(p.destination), {code:'ENOENT'})
})

test('declining leaves the original transfer code usable', {timeout: 10000}, async t => {
  const p = await pair(t)
  const inviting = p.invite()
  const offer = await p.request
  offer.decline()
  assert.equal(await inviting, null)
  await assert.rejects(fs.stat(p.destination), {code:'ENOENT'})
  await Promise.all([receive(p.state.code, p.destination, p.options), p.sent])
})

test('withdrawing a request closes the prompt and leaves the code usable', {timeout: 10000}, async t => {
  const p = await pair(t)
  const controller = new AbortController()
  const inviting = p.invite(controller.signal)
  const offer = await p.request
  controller.abort()
  await assert.rejects(inviting)
  await p.withdrawn
  assert.throws(() => offer.take())
  await Promise.all([receive(p.state.code, p.destination, p.options), p.sent])
})

test('an offer cannot silently change the advertised size', {timeout: 10000}, async t => {
  const p = await pair(t)
  const inviting = p.invite(undefined, {...p.state, total: 1})
  const offer = await p.request
  const receiving = receiveNearby(offer.take(), p.destination, p.options)
  await Promise.all([assert.rejects(receiving), inviting.then(p.options.send), assert.rejects(p.sent)])
  await assert.rejects(fs.stat(p.destination), {code:'ENOENT'})
})

test('a code recipient wins if approval arrives after the code was used', {timeout: 10000}, async t => {
  const p = await pair(t)
  const inviting = p.invite()
  const offer = await p.request
  const [result] = await Promise.all([receive(p.state.code, p.destination, p.options), p.sent])
  const late = receiveNearby(offer.take(), p.destination, p.options)
  await Promise.all([assert.rejects(late), assert.rejects(inviting.then(p.options.send))])
  assert.deepEqual(await fs.readdir(p.destination), [path.basename(result.directory)])
})
