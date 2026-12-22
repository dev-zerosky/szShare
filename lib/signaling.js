'use strict'

const crypto = require('node:crypto')
const {deflateRawSync, inflateRawSync} = require('node:zlib')

// Only one authenticated WebRTC description in each direction. This module
// never receives file paths, manifests, sizes, or a transport stream.
const SERVICE = 'https://ntfy.sh'
const INVALID = '직접 연결 정보를 확인할 수 없습니다.'

function validate(sdp) {
  if (typeof sdp !== 'string' || sdp.length > 32768 || !sdp.startsWith('v=0\r\n') ||
      !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) ||
      (sdp.match(/^m=/gm) || []).length !== 1 || /\btyp\s+relay\b/i.test(sdp)) {
    throw new Error(INVALID)
  }
  return sdp
}

function signaling(secret, request = fetch) {
  const derive = label => crypto.createHmac('sha256', secret).update('szshare-rtc/' + label).digest()
  const url = role => SERVICE + '/sz-' + derive('topic/' + role).toString('base64url')

  async function publish(role, sdp, signal) {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', derive('sdp/' + role), iv)
    const body = Buffer.concat([iv, cipher.update(deflateRawSync(validate(sdp))), cipher.final(), cipher.getAuthTag()]).toString('base64url')
    if (body.length > 4000) throw new Error(INVALID)
    const res = await request(url(role), {
      method: 'POST', redirect: 'error', signal,
      headers: {'X-Cache': 'no', 'X-Firebase': 'no', 'Content-Type': 'text/plain'},
      body
    })
    await res.body?.cancel()
    if (!res.ok) throw new Error('연결 정보를 전달할 수 없습니다. 잠시 후 다시 시도해 주세요.')
  }

  async function listen(role, signal, ready) {
    const res = await request(url(role) + '/json', {signal, redirect: 'error'})
    if (!res.ok) {
      await res.body?.cancel()
      throw new Error('연결 정보 서비스에 접속할 수 없습니다.')
    }
    let pending = '', opened = false
    for await (const chunk of res.body) {
      pending += Buffer.from(chunk).toString('utf8')
      if (pending.length > 32768) throw new Error(INVALID)
      const lines = pending.split('\n')
      pending = lines.pop()
      for (const line of lines) {
        if (!line) continue
        const event = JSON.parse(line)
        if (!opened && event.event === 'open') {
          opened = true
          await ready()
        }
        if (!opened || event.event !== 'message') continue
        if (typeof event.message !== 'string' || event.message.length > 4000) throw new Error(INVALID)
        const data = Buffer.from(event.message, 'base64url')
        const cipher = crypto.createDecipheriv('aes-256-gcm', derive('sdp/' + role), data.subarray(0, 12))
        cipher.setAuthTag(data.subarray(-16))
        const compressed = Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()])
        return validate(inflateRawSync(compressed, {maxOutputLength: 32768}).toString())
      }
    }
    throw new Error('연결 대기가 중단되었습니다. 새 코드로 다시 시도해 주세요.')
  }

  return {
    wait: (signal, ready) => listen('offer', signal, ready),
    answer: (sdp, signal) => publish('answer', sdp, signal),
    offer: (sdp, signal) => listen('answer', signal, () => publish('offer', sdp, signal))
  }
}

module.exports = {signaling}
