'use strict'

// Wire limits and validation shared by Electron and the standalone site.
const szProtocol = (() => {
  const CHUNK = 256 * 1024
  const EXPIRE = 10 * 60 * 1000
  function local(ip) {
    return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.0\.0\.1$)/.test(ip)
  }

  const MAX_ENTRIES = 100000
  const MAX_INDEX = 16 * 1024 * 1024

  // Wire paths are relative and use '/' on every platform.
  function checkName(name) {
    if (typeof name !== 'string' || !name || name.length > 255 ||
        /[<>:"/\\|?*\x00-\x1f\x7f\p{Bidi_Control}]|[. ]$/u.test(name) ||
        /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i.test(name)) {
      throw Object.assign(new Error('사용할 수 없는 파일 이름이 있습니다.'), {code: 'badName'})
    }
  }

  function validate(entries) {
    if (!Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES) {
      throw new Error('파일 목록이 비어 있거나 너무 큽니다.')
    }
    const seen = new Map()
    let total = 0
    let files = 0
    for (const { name, size } of entries) {
      if (typeof name !== 'string' || name.length > 4096) throw new Error('파일 경로가 잘못되었습니다.')
      const parts = name.split('/')
      parts.forEach(checkName)
      const key = name.toLowerCase()
      const parent = key.substring(0, key.lastIndexOf('/'))
      if (seen.has(key) || (parent && seen.get(parent) !== null)) {
        throw new Error('이름이 중복되거나 폴더 구조가 잘못되었습니다.')
      }
      seen.set(key, size)
      if (size === null) continue
      if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(total + size)) {
        throw new Error('잘못된 파일 크기입니다.')
      }
      total += size
      files++
    }
    const roots = entries.filter(item => !item.name.includes('/'))
    return { total, files, name: roots[0].name, count: roots.length }
  }

  // Link recipients see the summary before the sender releases the full list.
  function checkOffer(offer) {
    if (offer?.chunk !== CHUNK) throw Object.assign(new Error('Invalid link'), {code: 'invalidLink'})
    if (offer.mode === 'upload') return
    const {summary, archive} = offer
    if (offer.mode !== 'download' || !summary || typeof archive !== 'boolean' ||
        !Number.isSafeInteger(summary.total) || summary.total < 0 ||
        !Number.isInteger(summary.count) || summary.count < 1 || summary.count > MAX_ENTRIES ||
        !Number.isInteger(summary.files) || summary.files < 0 || summary.files > MAX_ENTRIES) {
      throw Object.assign(new Error('Invalid summary'), {code: 'badList'})
    }
    checkName(summary.name)
  }

  function inspect(entries, offer) {
    const summary = validate(entries)
    const archive = entries.length !== 1 || entries[0].size === null
    if (offer && (archive !== offer.archive ||
        ['name', 'files', 'total', 'count'].some(key => summary[key] !== offer.summary[key]))) {
      throw Object.assign(new Error('File list does not match offer'), {code: 'badList'})
    }
    return {entries, summary, archive}
  }

  const ORIGIN = 'https://www.dev-zerosky.com'
  const ENDPOINT = ORIGIN.replace('https:', 'wss:') + '/v1/signal'
  const INVALID = '직접 연결 정보를 확인할 수 없습니다.'

  function validateSDP(sdp) {
    if (typeof sdp !== 'string' || new TextEncoder().encode(sdp).length > 8164 || !sdp.startsWith('v=0\r\n') ||
        !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) ||
        (sdp.match(/^m=/gm) || []).length !== 1 || /\btyp\s+relay\b/i.test(sdp)) {
      throw new Error(INVALID)
    }
    return sdp
  }

  function exchange(ws, message, signal, expected, ready) {
    signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      // Bound each registration attempt, not the lifetime of a ready room.
      const registration = ready && setTimeout(fail, 5000)
      function cleanup() {
        clearTimeout(registration)
        signal.removeEventListener('abort', fail)
        ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null
      }
      function fail() {
        cleanup()
        reject(new TypeError('Signaling interrupted'))
      }
      signal.addEventListener('abort', fail, {once: true})
      ws.onclose = ws.onerror = fail
      ws.onmessage = ({data}) => {
        try {
          if (typeof data !== 'string' || data.length > 12288) return fail()
          const event = JSON.parse(data)
          if (event.type === 'unavailable') {
            cleanup()
            return reject(Object.assign(new Error('연결 대기가 중단되었습니다. 새 코드로 다시 시도해 주세요.'), {code: 'stopped'}))
          }
          if (ready && event.type === 'ready') {
            clearTimeout(registration)
            ready()
            ready = null
            return
          }
          if (ready || event.type !== expected) {
            if (event.type === 'busy') return fail()
            cleanup()
            return reject(new Error(INVALID))
          }
          cleanup()
          resolve(event.box)
        } catch { fail() }
      }
      const send = () => {
        try { ws.send(JSON.stringify(message)) } catch { fail() }
      }
      if (ws.readyState === 0) ws.onopen = send
      else if (ws.readyState === 1) send()
      else fail()
    })
  }


  return {CHUNK, EXPIRE, local, MAX_ENTRIES, MAX_INDEX, checkName, validate, checkOffer, inspect,
    ORIGIN, ENDPOINT, INVALID, validateSDP, exchange}
})()

if (typeof module !== 'undefined') module.exports = szProtocol
