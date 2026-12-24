'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const transferRate = require('../ui/progress')

test('speed and remaining time adjust after a pause without a stale estimate', () => {
  const measure = transferRate(0, 0)
  assert.deepEqual(measure(500, 61500, 500), {rate: 1000, left: '1:01', stalled: false})
  for (let time = 1000; time <= 4000; time += 500) measure(500, 61500, time)
  assert.deepEqual(measure(500, 61500, 4500), {rate: 0, left: '', stalled: true})
  assert.deepEqual(measure(4500, 61500, 5000), {rate: 1000, left: '0:57', stalled: false})
  assert.equal(measure(61500, 61500, 5500).left, '')
  assert.equal(transferRate(0, 0)(0, 0, 500).left, '')
})
