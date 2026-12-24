'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {randomBytes} = require('node:crypto')
const {unzipSync} = require('fflate')
const {locales, messages, translate} = require('../ui/i18n')
const szProtocol = require('../lib/protocol')
const context = vm.createContext({
  szProtocol, TextEncoder, btoa, atob, Blob, Uint8Array, DataView, fflate: require('fflate'),
  i18n: {messages: {...messages}}
})
for (const file of ['transport', 'files', 'messages']) {
  vm.runInContext(fs.readFileSync(require.resolve('../web/' + file + '.js'), 'utf8'), context)
}
const {wire, webFiles} = vm.runInContext('({wire, webFiles})', context)

test('web codes, links and QR secrets match desktop wire formats', () => {
  const secret = randomBytes(30)
  const key = randomBytes(32)
  const link = szProtocol.ORIGIN + '/szshare#' + key.toString('base64url')
  assert.deepEqual(Buffer.from(wire.parse(link).secret), key)
  assert.equal(wire.parse(link).phone, true)
  assert.deepEqual(Buffer.from(wire.parse('SZ2-' + wire.encode(secret)).secret), secret)
  secret.set([192, 168, 4, 3, 20, 0])
  assert.deepEqual(Buffer.from(wire.parse('SZ3-' + wire.encode(secret)).secret), secret.subarray(6))
  assert.throws(() => wire.parse('SZ1-' + wire.encode(secret)), {code: 'lanOnly'})
  for (const bad of [link + '?', link.replace('/szshare', '/other'), link.replace('.com', '.com.example'),
    link.replace('https:', 'http:'), 'SZ2-x', 'SZ3-' + wire.encode(new Uint8Array(30))]) assert.throws(() => wire.parse(bad))
})

test('folder inputs, empty directories and streamed ZIP fallback preserve bytes', async () => {
  const file = new File(['한글'], 'test.txt')
  const bundle = webFiles.collect([{path:'A/test.txt', file}, {path:'A/empty', file:null}])
  assert.equal(bundle.summary.files, 1)
  assert.equal(bundle.summary.count, 1)
  const signal = new AbortController().signal
  const parts = []
  await webFiles.send(bundle, async b => parts.push(b), signal, () => {})
  const result = await webFiles.receive(bundle, null, async () => parts.shift(), async () => {}, signal, () => {})
  const zip = unzipSync(new Uint8Array(await result.blob.arrayBuffer()))
  assert.equal(Buffer.from(zip['A/test.txt']).toString(), '한글')
  assert.equal(zip['A/empty/'].length, 0)
  assert.equal(result.name, 'szShare.zip')
})

test('unsafe paths, duplicate names and oversized browser downloads stop before saving', () => {
  for (const name of ['../x', '/tmp/f', 'C:\\x', 'NUL', 'a\u202ex']) {
    assert.throws(() => webFiles.inspect([{name, size: 1}]))
  }
  assert.throws(() => webFiles.inspect([{name:'x',size:1},{name:'X',size:1}]))
  const file = webFiles.inspect([{name:'x', size: webFiles.memoryLimit + 1}])
  assert.throws(() => webFiles.checkOutput(file, false), {code: 'browserLimit'})
  webFiles.checkOutput(file, true)
  const tooLarge = webFiles.inspect([{name:'x',size:2 ** 32}, {name:'y',size:0}])
  assert.throws(() => webFiles.checkOutput(tooLarge, true), {code:'zipLimit'})
})

test('link previews reject unsafe names before approval and show only the checked summary', async () => {
  const offer = {mode: 'download', chunk: szProtocol.CHUNK, archive: false,
    summary: {count: 1, files: 1, total: 5}, entries: [{name: 'unverified', size: 5}]}
  const mock = {...wire, connect: async () => ({close() {}, disconnected: new Promise(() => {})}),
    linkSession: async () => ({next: async () => offer})}
  const transfers = vm.runInNewContext(fs.readFileSync(require.resolve('../web/transfer.js'), 'utf8') +
    '\ntransfers', {wire: mock, webFiles, szProtocol})
  const link = szProtocol.ORIGIN + '/szshare#' + randomBytes(32).toString('base64url')
  let preview
  const job = {approve(bundle) { preview = bundle; throw Error('approval reached') }}
  for (const name of ['a\u202ex', 'a\u2066x', 'a\u200fx', 'a\u061cx']) {
    offer.summary.name = name
    await assert.rejects(transfers.open(link, job), {code: 'badName'})
    assert.throws(() => webFiles.inspect([{name, size: 5}]), {code: 'badName'})
  }
  assert.equal(preview, undefined)
  offer.summary.name = '보고서.txt'
  await assert.rejects(transfers.open(link, job), /approval reached/)
  assert.equal(preview.summary.name, offer.summary.name)
  assert.equal(preview.entries, undefined)
})

test('a failed final marker aborts the temporary writer without committing', async () => {
  const bundle = webFiles.inspect([{name:'x', size:1}])
  const calls = []
  const handle = {createWritable: async () => ({
    write: async () => calls.push('write'), close: async () => calls.push('close'), abort: async () => calls.push('abort')
  })}
  await assert.rejects(webFiles.receive(bundle, handle, async () => new Uint8Array([9]),
    async () => { throw Error('bad marker') }, new AbortController().signal, () => {}))
  assert.deepEqual(calls, ['write', 'abort'])
})

test('all web controls have translations in the four app languages', () => {
  const html = fs.readFileSync(require.resolve('../web/index.html'), 'utf8')
  for (const [, key] of html.matchAll(/data-(?:label|t)="([^"]+)"/g)) assert.ok(context.i18n.messages[key], key)
  for (const [key, row] of Object.entries(context.i18n.messages)) {
    assert.equal(row.length, locales.length)
    for (const [i, locale] of locales.entries()) {
      assert.ok((messages[key] ? translate(locale, key) : row[i]).trim())
    }
  }
})
