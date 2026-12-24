'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const {folderSizes, checkSpace, save} = require('../lib/files')

test('file list counts nested content once and does not change the manifest', () => {
  const entries = [
    {name: 'Photos', size: null},
    {name: 'Photos/a.png', size: 10},
    {name: 'Photos/Trip', size: null},
    {name: 'Photos/Trip/b.jpg', size: 25},
    {name: 'Photos/Trip/c.jpg', size: 5},
    {name: 'Other', size: null},
    {name: 'Other/empty', size: 0},
    {name: 'root.txt', size: 100}
  ]
  const totals = folderSizes(entries)
  assert.equal(totals.get('photos'), 40)
  assert.equal(totals.get('photos/trip'), 30)
  assert.equal(totals.get('other'), 0)
  assert.equal(entries[0].size, null)
})

test('low space stops the receive before creating a folder or consuming bytes', async t => {
  const root = await fs.mkdtemp(path.resolve('.test-space-'))
  t.after(() => fs.rm(root, {recursive: true, force: true}))
  const destination = path.join(root, 'new')
  t.mock.method(fs, 'statfs', async (dir, options) => {
    assert.equal(options.bigint, true)
    if (dir === destination) throw Object.assign(new Error(), {code: 'ENOENT'})
    assert.equal(dir, root)
    return {bavail: 2n, bsize: 4096n}
  })
  await checkSpace(destination, 8192)
  const entries = [{name:'one', size:4096}, {name:'two', size:4097}]
  await assert.rejects(save(entries, destination, () => assert.fail('received bytes'), 4096,
    new AbortController().signal), {code: 'ENOSPC'})
  assert.deepEqual(await fs.readdir(root), [])
})

test('unavailable quota information does not block a network drive', async t => {
  t.mock.method(fs, 'statfs', async () => { throw Object.assign(new Error(), {code: 'ENOTSUP'}) })
  await checkSpace(process.cwd(), 1048576)
})
