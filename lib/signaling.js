'use strict'

const crypto = require('node:crypto')
const WebSocket = require('ws')

// Only one authenticated WebRTC description in each direction. This module
// never receives file paths, manifests, sizes, or a transport stream.
const {ORIGIN, ENDPOINT, INVALID, validateSDP: validate, exchange} = require('./protocol')

function socket(url) {
  const ws = new WebSocket(url, {handshakeTimeout: 8000, maxPayload: 12288, perMessageDeflate: false})
  // An abort during the handshake can still emit an error after cleanup.
  ws.on('error', () => {})
  return ws
}

function signaling(secret, createSocket = socket) {
  const derive = label => crypto.createHmac('sha256', secret).update('szshare/signal/v1/' + label).digest()
  const room = derive('room').toString('base64url')
  let ws

  function seal(type, sdp) {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', derive(type), iv)
    return Buffer.concat([iv, cipher.update(validate(sdp)), cipher.final(), cipher.getAuthTag()]).toString('base64url')
  }

  function open(type, box) {
    if (typeof box !== 'string' || !/^[\w-]{39,10923}$/.test(box)) throw new Error(INVALID)
    const data = Buffer.from(box, 'base64url')
    const cipher = crypto.createDecipheriv('aes-256-gcm', derive(type), data.subarray(0, 12))
    cipher.setAuthTag(data.subarray(-16))
    return validate(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString())
  }

  const close = () => ws?.close()
  return {
    close,
    async wait(signal, ready) {
      ws = createSocket(ENDPOINT)
      try {
        return open('offer', await exchange(ws, {type: 'wait', room}, signal, 'offer', ready))
      } catch (error) { close(); throw error }
    },
    async answer(sdp, signal) {
      try {
        await exchange(ws, {type: 'answer', box: seal('answer', sdp)}, signal, 'done')
      } finally { close() }
    },
    async offer(sdp, signal) {
      const box = seal('offer', sdp)
      ws = createSocket(ENDPOINT)
      try {
        return open('answer', await exchange(ws, {type: 'offer', room, box}, signal, 'answer'))
      } finally { close() }
    }
  }
}

module.exports = {signaling, ORIGIN}
