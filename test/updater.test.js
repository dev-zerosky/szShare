'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {createUpdater} = require('../lib/updater')

const target = {PackageId: 'szShare', Type: 'Full', Version: '0.0.2'}

function setup(overrides = {}) {
  let busy = false
  const operations = []
  const manager = {
    getUpdatePendingRestart: () => null,
    getAppId: () => 'szShare',
    checkForUpdatesAsync: async () => ({TargetFullRelease: target}),
    downloadUpdateAsync: async (info, tick) => { operations.push(info); tick(80) },
    waitExitThenApplyUpdate: (...args) => operations.push(args),
    ...overrides
  }
  const states = []
  const updater = createUpdater({manager, busy: () => busy, notify: state => states.push(state)})
  return {updater, operations, states, setBusy: value => { busy = value }}
}

test('an update downloads once and cannot restart an active transfer', async () => {
  const {updater, operations, states, setBusy} = setup()
  setBusy(true)
  await Promise.all([updater.check(), updater.check()])
  assert.deepEqual(states.map(s => s.stage), ['checking', 'downloading', 'downloading', 'ready'])
  assert.equal(updater.apply(true), false)
  assert.equal(updater.apply(false), false)
  assert.equal(operations.length, 1)
  setBusy(false)
  assert.equal(updater.apply(true), true)
  assert.equal(updater.apply(false), false)
  assert.deepEqual(operations[1], [target, true, true])
})

test('downloaded updates apply on normal exit without relaunching', async () => {
  const {updater, operations} = setup({getUpdatePendingRestart: () => target})
  await updater.check()
  assert.equal(updater.apply(false), true)
  assert.deepEqual(operations, [[target, true, false]])
})

test('no download for a current build or downgrade', async () => {
  for (const result of [null, {IsDowngrade:true, TargetFullRelease:target}]) {
    const {updater, operations} = setup({checkForUpdatesAsync: async () => result})
    await updater.check()
    assert.equal(updater.status().stage, 'current')
    assert.equal(operations.length, 0)
  }
})
