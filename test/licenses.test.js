'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const {loadLicenses} = require('../lib/licenses')

test('offline notices cover Electron, runtime dependencies and Chromium', async t => {
  const dir = await fs.mkdtemp(path.resolve('.test-licenses-'))
  t.after(() => fs.rm(dir, {recursive: true, force: true}))
  await fs.writeFile(path.join(dir, 'LICENSE'), 'Electron notice')
  await fs.writeFile(path.join(dir, 'LICENSES.chromium.html'), [
    '<span class="title">One &amp; two</span><div><pre>A &lt; B\n&quot;C&quot;</pre></div>',
    '<span class="title">Node.js</span><pre>&amp;lt;code&amp;gt;</pre>'
  ].join('\n'))
  const licenses = await loadLicenses(dir)
  assert.deepEqual(licenses.names, ['Electron', 'fflate', 'tweetnacl', 'ws', 'qrcode-generator', 'One & two', 'Node.js'])
  assert.equal(licenses.text(0), 'Electron notice')
  assert.equal(licenses.text(5), 'A < B\n"C"')
  assert.equal(licenses.text(6), '&lt;code&gt;')
  for (const value of [-1, 7, '0', '../package.json']) assert.throws(() => licenses.text(value))
})
