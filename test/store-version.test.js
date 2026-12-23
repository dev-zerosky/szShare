'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {storeVersion} = require('../scripts/store.mjs')
const {version} = require('../package.json')

test('Store version follows the app version and reserves the fourth field', () => {
  assert.equal(storeVersion(version), version + '.0')
  assert.equal(storeVersion('1.0.5'), '1.0.5.0')
  assert.equal(storeVersion('2.12.34'), '2.12.34.0')
  assert.equal(storeVersion('65535.65535.65535'), '65535.65535.65535.0')
})

test('reject invalid Store versions before packaging', () => {
  for (const value of ['0.1.0', '1.0', '1.0.5.0', '1.0.5-beta', '1.65536.0', '1.0.65536', '65536.0.0']) {
    assert.throws(() => storeVersion(value), /Store builds/)
  }
})
