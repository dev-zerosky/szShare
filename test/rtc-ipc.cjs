'use strict'

// Exercise the Electron main/renderer boundary with real WebRTC and no STUN.
const {app, BrowserWindow, MessageChannelMain} = require('electron')
const assert = require('node:assert/strict')
const path = require('node:path')
const {mkdirSync} = require('node:fs')
const {randomBytes} = require('node:crypto')
const {portPeer} = require('../lib/direct')
const {address} = require('../lib/transfer')

const profile = path.resolve('.build/rtc-ipc-profile')
mkdirSync(profile, {recursive: true})
app.setPath('userData', profile)
app.disableHardwareAcceleration()

async function peer() {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true, contextIsolation: true, backgroundThrottling: false,
      preload: path.resolve('ui/rtc.js')
    }
  })
  await win.loadFile(path.resolve('ui/rtc.html'))
  const {port1, port2} = new MessageChannelMain()
  const endpoint = portPeer(port1, new AbortController().signal, () => win.destroy())
  win.webContents.postMessage('rtc-port', 'loopback', [port2])
  return endpoint
}

async function verify(sender, receiver, size) {
  const input = randomBytes(size)
  const reading = async () => {
    let offset = 0
    for await (const chunk of receiver.socket) {
      assert.ok(input.subarray(offset, offset + chunk.length).equals(chunk))
      offset += chunk.length
      if (offset === size) return
    }
    assert.fail('Connection closed before delivery')
  }
  await Promise.all([reading(), sender.call('write', input)])
}

async function test() {
  await app.whenReady()
  const [a, b] = await Promise.all([peer(), peer()])
  const host = address()
  const local = sdp => sdp.replace(/[a-z0-9-]+\.local\b/gi, host)
  const offer = local(await a.call('offer'))
  await a.call('accept', local(await b.call('answer', offer)))
  await Promise.all([a.call('open'), b.call('open')])
  await verify(a, b, 4 * 1024 * 1024 + 19)
  await verify(b, a, 32)
  console.log('Verified bidirectional Electron IPC and WebRTC transfer')
}

function fail(error) {
  console.error(error)
  app.exit(1)
}
process.on('uncaughtException', fail)
setTimeout(() => fail(new Error('Electron transfer timed out')), 30000)
test().then(() => app.exit(0), fail)
