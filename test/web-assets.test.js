'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {assetId, cleanOldAssets} = require('../scripts/web-assets.mjs')

test('web cleanup removes verified old builds only and is safe to repeat', t => {
  const output = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'szshare-web-'))
  t.after(() => fs.rmSync(output, {recursive: true, force: true}))
  const assets = join(output, 'assets')
  function build(version, ext = 'webp') {
    const files = new Map([['app.js', version], ['dev-zerosky-profile.' + ext, 'image'], ['send.svg', 'svg']])
    const id = assetId(files)
    const dir = join(assets, id)
    fs.mkdirSync(dir, {recursive: true})
    for (const [name, data] of files) fs.writeFileSync(join(dir, name), data)
    return {id, dir, files}
  }
  const current = build('current')
  const legacy = build('legacy', 'png')
  const previous = build('previous')
  const modified = build('modified')
  fs.writeFileSync(join(modified.dir, 'app.js'), 'edited')
  fs.writeFileSync(join(previous.dir, 'custom.txt'), 'custom')
  fs.writeFileSync(join(output, 'server.txt'), 'server')
  fs.mkdirSync(join(assets, 'custom'))

  cleanOldAssets(output, current.id, current.files)
  cleanOldAssets(output, current.id, current.files)
  assert.equal(fs.existsSync(legacy.dir), false)
  assert.deepEqual(fs.readdirSync(previous.dir), ['custom.txt'])
  assert.equal(fs.readFileSync(join(modified.dir, 'app.js'), 'utf8'), 'edited')
  assert.equal(fs.readFileSync(join(output, 'server.txt'), 'utf8'), 'server')
  assert.ok(fs.existsSync(join(assets, 'custom')))
  for (const [name, data] of current.files) assert.equal(fs.readFileSync(join(current.dir, name), 'utf8'), data)
})
