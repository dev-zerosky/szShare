'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

test('receiver bounds unacknowledged WebRTC messages and restores capacity after each ack', async () => {
  let closed = false, delivered = 0
  const dc = {send() {}}
  const port = {
    start() {},
    postMessage({kind}, transfer) {
      assert.equal(transfer, undefined)
      if (kind === 'data') delivered++
    }
  }
  const context = {
    ArrayBuffer,
    RTCPeerConnection: class {
      createDataChannel() { return dc }
      close() { closed = true }
    }
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../ui/rtc.js'), 'utf8'), context)
  context.startRTC(port, [])
  const receive = () => dc.onmessage({data: new ArrayBuffer(1)})
  for (let i = 0; i < 128; i++) receive()
  await port.onmessage({data: {kind: 'ack'}})
  receive()
  assert.equal(closed, false)
  assert.equal(delivered, 129)
  receive()
  assert.equal(closed, true)
  assert.equal(delivered, 129)
})
