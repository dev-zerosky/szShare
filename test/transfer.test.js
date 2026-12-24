'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {share, receive, decode} = require('../lib/transfer')
const {validate} = require('../lib/files')

async function setup(t) {
  const root = await fs.mkdtemp(path.resolve('.test-'))
  const controller = new AbortController()
  const ready = Promise.withResolvers()
  const events = []
  const options = {
    signal: controller.signal, host: '127.0.0.1',
    createSocket: () => { throw new TypeError('offline') },
    update(e) {
      events.push(e)
      if (e.code) ready.resolve(e.code)
    }
  }
  t.after(async () => {
    controller.abort()
    await fs.rm(root, {recursive: true, force: true, maxRetries: 3})
  })
  const source = path.join(root, '문서')
  const dest = path.join(root, '받은 파일')
  await fs.mkdir(path.join(source, '빈 폴더'), {recursive: true})
  await fs.writeFile(path.join(source, '메모.txt'), '한글 테스트')
  await fs.writeFile(path.join(source, 'empty'), '')
  function start(paths = [source]) {
    const sent = share(paths, options)
    sent.catch(ready.reject)
    return {sent, code: ready.promise}
  }
  return {root, source, dest, options, start, events, controller}
}

test('folders, multiple roots, unicode, empty files, chunk boundaries, single use', async t => {
  const {root, source, dest, options, start, events} = await setup(t)
  const data = randomBytes(2 * 1024 * 1024 + 7)
  const file = path.join(root, 'sample.bin')
  await fs.writeFile(file, data)
  const {sent, code} = start([source, file])
  const [s, r] = await Promise.all([sent, receive(await code, dest, options)])
  assert.equal(s.files, 3)
  assert.equal(r.total, s.total)
  assert.deepEqual(await fs.readFile(path.join(r.directory, 'sample.bin')), data)
  assert.equal(await fs.readFile(path.join(r.directory, '문서', '메모.txt'), 'utf8'), '한글 테스트')
  assert.equal((await fs.stat(path.join(r.directory, '문서', 'empty'))).size, 0)
  assert.deepEqual(await fs.readdir(path.join(r.directory, '문서', '빈 폴더')), [])
  assert.ok(events.some(e => e.stage === 'moving'))
  assert.ok(events.some(e => e.localOnly && e.code.startsWith('SZ1-')))
  await assert.rejects(receive(await code, dest, options))
})

test('wrong secret leaves sender waiting for the real recipient', async t => {
  const {dest, options, start} = await setup(t)
  const {sent, code} = start()
  const valid = await code
  await assert.rejects(receive(valid.slice(0, -1) + (valid.endsWith('A') ? 'B' : 'A'), dest, options))
  await Promise.all([sent, receive(valid, dest, options)])
})

test('a stalled signaling service cannot prevent an offline local transfer', async t => {
  const {options, start, dest} = await setup(t)
  let cancelled = false
  options.createSocket = () => ({readyState: 0, close() { cancelled = true }})
  const {sent, code} = start()
  const local = await code
  assert.ok(cancelled)
  assert.match(local, /^SZ1-/)
  await Promise.all([sent, receive(local, dest, options)])
})

test('cancel waiting and expire', async t => {
  const {start, controller, options, source} = await setup(t)
  const {code, sent} = start()
  await code
  controller.abort()
  await assert.rejects(sent, {name: 'AbortError'})
  await assert.rejects(share([source], {...options, signal: new AbortController().signal, lifetime: 20}), /만료/)
})

test('modified source aborts and deletes incomplete download', async t => {
  const {start, source, dest, options} = await setup(t)
  const {code, sent} = start()
  await code
  await fs.writeFile(path.join(source, '메모.txt'), 'changed')
  await Promise.all([assert.rejects(sent, /변경/), assert.rejects(receive(await code, dest, options))])
  assert.deepEqual(await fs.readdir(dest), [])
})

test('reject invalid codes, traversal, reserved names and collisions', () => {
  for (const code of ['', 'SZ1-' + 'A'.repeat(40), 'SZ1-' + '_'.repeat(40)]) assert.throws(() => decode(code))
  for (const name of ['../evil', 'C:\\foo', '/x', 'a\\..\\b', 'file:stream', 'NUL.txt', 'x.', 'a/b']) {
    assert.throws(() => validate([{name, size: 1}]))
  }
  assert.throws(() => validate([{name: 'a', size: null}, {name: 'A', size: 1}]))
  for (const name of ['a\u202eb', 'a\u2066b', 'a\u200fb', 'a\u061cb']) {
    assert.throws(() => validate([{name: 'folder', size: null}, {name: 'folder/' + name, size: 1}]), {code: 'badName'})
  }
})

test('cancel before connect settles without consuming the code', async t => {
  const {start, dest, options} = await setup(t)
  const {sent, code} = start()
  const ctl = new AbortController()
  const first = receive(await code, dest, {...options, signal: ctl.signal})
  ctl.abort()
  await assert.rejects(first, {name: 'AbortError'})
  await Promise.all([sent, receive(await code, dest, options)])
})

test('receiver cancellation interrupts sender and removes partial files', async t => {
  const {source, start, dest, options} = await setup(t)
  await fs.writeFile(path.join(source, 'big'), randomBytes(4194304))
  const {sent, code} = start()
  const ctl = new AbortController()
  const download = receive(await code, dest, {
    signal: ctl.signal,
    update: event => { if (event.bytes > 0) ctl.abort() }
  })
  await Promise.all([assert.rejects(sent), assert.rejects(download)])
  assert.deepEqual(await fs.readdir(dest), [])
})

test('duplicate top-level filenames and existing downloads are preserved', async t => {
  const {source, root, dest, options, start} = await setup(t)
  const first = path.join(root, '메모.txt')
  await fs.writeFile(first, 'one')
  await fs.mkdir(dest)
  await fs.writeFile(path.join(dest, '메모.txt'), 'original')
  const {sent, code} = start([first, path.join(source, '메모.txt')])
  const {directory} = await receive(await code, dest, options)
  await sent
  assert.equal(await fs.readFile(path.join(directory, '메모.txt'), 'utf8'), 'one')
  assert.equal(await fs.readFile(path.join(directory, '메모 (2).txt'), 'utf8'), '한글 테스트')
  assert.equal(await fs.readFile(path.join(dest, '메모.txt'), 'utf8'), 'original')
})
