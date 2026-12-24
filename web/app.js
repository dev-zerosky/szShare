'use strict'

const $ = id => document.getElementById(id)
const t = key => i18n.translate(document.documentElement.lang, key)
let job, timer, toastTimer, objectURL, installPrompt, view, retryAction, wake
const disk = typeof window.showSaveFilePicker === 'function'
const supported = window.top === window && window.isSecureContext && window.RTCPeerConnection && Promise.withResolvers && AbortSignal.any
const size = value => {
  const i = Math.max(0, Math.min(5, Math.floor(Math.log(value || 1) / Math.log(1024))))
  return Number((value / 1024 ** i).toFixed(1)) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][i]
}
const duration = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
const left = expiry => Math.max(0, Math.ceil((expiry - Date.now()) / 1000))
function keyFor(e) {
  if (typeof e?.code === 'string' && Object.hasOwn(i18n.messages, e.code)) return e.code
  if (['QuotaExceededError', 'NotAllowedError', 'NotReadableError'].includes(e?.name)) return 'saveFailed'
  return i18n.errorKey(e || {})
}

function language(locale) {
  document.documentElement.lang = $('language').value = locale
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t)
  for (const el of document.querySelectorAll('[data-label]')) {
    el.title = t(el.dataset.label)
    el.setAttribute('aria-label', el.title)
  }
  $('code').placeholder = t('enterCode')
  const policy = $('privacyPolicy')
  policy.hreflang = locale
  policy.href = new URL(locale === 'ko-KR' ? 'privacy.txt' : 'privacy.' + locale + '.txt', policy.href).href
  $('version').title = 'v@version'
}
let locale
try { locale = localStorage.getItem('szShare.language') } catch {}
language(i18n.locales.includes(locale) ? locale : i18n.systemLocale(navigator.languages))
$('language').onchange = () => {
  language($('language').value)
  try { localStorage.setItem('szShare.language', $('language').value) } catch {}
}

function toast(key) {
  clearTimeout(toastTimer)
  $('toast').textContent = t(key)
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 2800)
}
function show(id) {
  view = id
  for (const section of document.querySelectorAll('main section')) section.hidden = section.id !== id
  $('language').disabled = id === 'status'
  $('homeDrop').hidden = true
  $('code').value = $('invalid').textContent = ''
  if (id === 'download') $('code').focus()
  if (id !== 'status') {
    retryAction = null
    $('output').value = $('url').value = ''
    $('fileItems').replaceChildren()
    $('name').textContent = $('info').textContent = ''
    $('moreItems').onclick = null
    $('save').removeAttribute('href')
    if (objectURL) URL.revokeObjectURL(objectURL)
    objectURL = null
  }
}
function stage(title, hint, busy = false) {
  clearInterval(timer)
  $('qrDialog').close()
  $('phoneCode').width = 0
  for (const id of ['decision', 'meter', 'waiting', 'details', 'save', 'retry', 'done']) $(id).hidden = true
  $('heading').textContent = t(title)
  $('hint').textContent = t(hint)
  $('indicator').hidden = !busy
  $('indicator').className = 'busy'
  $('indicator').textContent = $('countdown').textContent = ''
  $('cancel').textContent = t('cancel')
  $('cancel').hidden = false
}
function list(bundle) {
  const {summary, entries} = bundle
  $('details').hidden = false
  $('details').open = !entries
  $('name').textContent = summary.name
  const more = summary.count > 1 ? t('more').replace('{n}', summary.count - 1) + ' · ' : ''
  $('info').textContent = more + size(summary.total)
  $('fileItems').replaceChildren()
  $('moreItems').hidden = true
  $('moreItems').onclick = null
  if (!entries) return
  let offset = 0
  const moreItems = () => {
    for (const entry of entries.slice(offset, offset + 100)) {
      const row = document.createElement('li')
      const label = document.createElement('span')
      label.textContent = entry.size === null ? t('folder') : size(entry.size)
      row.append(entry.name, label)
      $('fileItems').append(row)
      offset++
    }
    $('moreItems').hidden = offset >= entries.length
  }
  $('moreItems').onclick = moreItems
  moreItems()
}
function resetLink() {
  $('linkBox').hidden = true
  $('url').value = ''
  $('copyLink').disabled = $('qr').disabled = false
  $('copyLink').textContent = t('copyLink')
  $('qrDialog').close()
  $('phoneCode').width = 0
}
async function copy(input) {
  const value = input.value
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    toast('copied')
  } catch {
    input.focus()
    input.select()
    toast('copyFailed')
  }
}
function displayQR() {
  if (!$('url').value) return
  const qr = qrcode(0, 'M')
  qr.addData($('url').value)
  qr.make()
  const n = qr.getModuleCount()
  const canvas = $('phoneCode')
  canvas.width = canvas.height = (n + 8) * 10
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000'
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (qr.isDark(y, x)) ctx.fillRect((x + 4) * 10, (y + 4) * 10, 10, 10)
  }
  $('qrDialog').showModal()
}
function useLink(action) {
  if (!job || $('waiting').hidden) return
  if ($('url').value) return action()
  $('copyLink').disabled = $('qr').disabled = true
  $('copyLink').textContent = t('linkPreparing')
  job.linkAction = action
  job.createLink()
}
$('output').onclick = $('url').onclick = e => e.target.select()
$('copyCode').onclick = () => copy($('output'))
$('copyLink').onclick = () => useLink(() => copy($('url')))
$('qr').onclick = () => useLink(displayQR)
$('endLink').onclick = () => {
  if (job.request) return cancel()
  job.endLink()
  resetLink()
}
async function keepAwake() {
  if (wake || !job?.moving || document.hidden || !navigator.wakeLock) return
  const current = job
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (job !== current || !current.moving) return lock.release()
    wake = lock
    lock.addEventListener('release', () => { if (wake === lock) wake = null })
  } catch { /* Some browsers or power policies disable wake locks. */ }
}
document.addEventListener('visibilitychange', keepAwake)

function progress(bundle, sending) {
  job.signal.throwIfAborted()
  job.moving = true
  job.sending = sending
  keepAwake()
  stage(sending ? 'sending' : 'receiving', 'stay')
  list(bundle)
  $('status').classList.toggle('mint', !sending)
  $('meter').hidden = false
  const measure = transferRate(0)
  let bytes = 0
  const total = bundle.summary.total
  const refresh = () => {
    const ratio = total ? bytes / total : 1
    $('meter').querySelector('progress').value = ratio
    $('percent').textContent = Math.floor(ratio * 100) + '%'
    $('amount').textContent = size(bytes) + ' / ' + size(total)
    const {rate, left, stalled} = measure(bytes, total)
    $('speed').textContent = rate ? size(rate) + '/s' : t(stalled ? 'checkingPeer' : 'measuring')
    $('eta').textContent = bytes === total ? t('finishing') : left ? t('timeLeft').replace('{time}', left) : ''
  }
  refresh()
  timer = setInterval(refresh, 500)
  return length => { bytes += length }
}

function decision(bundle, upload, deadline) {
  job.signal.throwIfAborted()
  if (bundle) webFiles.checkOutput(bundle, disk)
  const current = job
  const choice = Promise.withResolvers()
  stage(bundle ? 'approve' : 'uploadPrompt', bundle?.archive ? 'archiveHint' : 'stay')
  $('status').classList.toggle('mint', !!bundle)
  if (bundle) list(bundle)
  $('decision').hidden = false
  $('warning').textContent = !disk && bundle?.summary.total > 64 * 1024 ** 2 ? t('largeFile') : ''
  $('start').textContent = t(!bundle ? 'chooseFiles' : disk ? 'downloadFile' : 'accept')
  $('start').disabled = false
  if (upload) $('cancel').textContent = t('decline')
  if (deadline) {
    const countdown = () => {
      const n = left(deadline)
      $('countdown').textContent = t('declineIn').replace('{n}', n)
      if (!n) choice.reject(wire.error('requestExpired'))
    }
    countdown()
    timer = setInterval(countdown, 500)
  }
  current.decline = () => choice.reject(wire.error('notAccepted'))
  current.signal.addEventListener('abort', () => choice.reject(current.signal.reason), {once: true})
  $('start').onclick = async () => {
    if (!bundle) {
      current.pick = choice
      $('picker').click()
      return
    }
    $('start').disabled = true
    try {
      const handle = disk ? await window.showSaveFilePicker({suggestedName: webFiles.outputName(bundle)}) : null
      choice.resolve(handle)
    } catch (e) {
      if (e.name !== 'AbortError') choice.reject(e)
      else $('start').disabled = false
    }
  }
  return choice.promise.finally(() => {
    current.pick = current.decline = null
    if (current === job) {
      clearInterval(timer)
      $('start').onclick = null
      $('decision').hidden = true
      $('countdown').textContent = ''
    }
  })
}

function cancel() {
  if (job?.decline && job.request) return job.decline()
  job?.controller.abort()
}
async function run(task, retry) {
  if (job) return
  if (!supported) return toast('unsupported')
  const controller = new AbortController()
  const current = job = {
    controller, signal: controller.signal, progress,
    approve: decision, choose: () => decision(null),
    ready(text, phone, expires) {
      if (job !== current || current.moving) return
      if (!phone || current.request) {
        stage(current.request ? 'requestReady' : 'ready', 'stay')
        $('waiting').hidden = false
        $('codeBox').hidden = !!current.request
        if (!phone) {
          $('output').value = text
          list(current.bundle)
        }
        const countdown = () => { $('time').textContent = duration(left(expires)) }
        countdown()
        timer = setInterval(countdown, 500)
      }
      if (phone) {
        resetLink()
        $('url').value = text
        $('linkBox').hidden = false
        if (current.linkAction) {
          try { current.linkAction() } catch { toast('actionFailed') }
        }
        current.linkAction = null
      }
    },
    linkFailed(e) {
      if (job !== current) return
      resetLink()
      toast(keyFor(e))
    },
    waitApproval() {
      stage('requestSent', 'waitingApproval', true)
      const end = Date.now() + 30000
      const refresh = () => { $('countdown').textContent = duration(left(end)) }
      timer = setInterval(refresh, 500)
      refresh()
    }
  }
  show('status')
  resetLink()
  $('status').classList.remove('mint')
  stage('connecting', 'stay', true)
  try {
    const result = await task(current)
    current.signal.throwIfAborted()
    stage(current.sending ? 'sent' : 'received', current.sending ? 'delivered' : result ? 'saveHint' : 'downloaded')
    if (result) {
      objectURL = URL.createObjectURL(result.blob)
      $('save').href = objectURL
      $('save').download = result.name
      $('save').hidden = false
    }
    $('indicator').className = ''
    $('indicator').textContent = '✓'
  } catch (e) {
    if (current.signal.aborted || (e.code === 'notAccepted' && current.request)) return show('home')
    stage('failed', keyFor(e))
    $('indicator').className = 'error'
    $('indicator').textContent = '!'
    retryAction = retry
    $('retry').hidden = !retry
  } finally {
    current.moving = false
    clearInterval(timer)
    controller.abort()
    wake?.release().catch(() => {})
    wake = null
    job = null
    $('indicator').hidden = false
    $('output').value = $('url').value = ''
    $('qrDialog').close()
    $('phoneCode').width = 0
    $('name').textContent = $('info').textContent = ''
    $('cancel').hidden = true
    $('done').hidden = false
    $('fileItems').replaceChildren()
    $('moreItems').onclick = null
    $('start').onclick = null
  }
}

function share(items) {
  run(async current => {
    stage('preparing', 'preparingHint', true)
    const selection = Array.isArray(items) ? items : await webFiles.dropped(items, current.signal)
    current.signal.throwIfAborted()
    current.bundle = webFiles.collect(selection)
    return transfers.share(current.bundle, current)
  }, () => show('upload'))
}
function request() {
  run(current => {
    current.request = true
    $('status').classList.add('mint')
    return transfers.share(null, current)
  }, request)
}
function receive(text) {
  if (job) return
  text = text.trim()
  try { wire.parse(text) } catch (e) {
    show('download')
    $('invalid').textContent = t(keyFor(e))
    return
  }
  run(current => transfers.open(text, current), () => show('download'))
}
function fromFragment() {
  if (!location.hash) return
  const secret = location.hash.slice(1)
  history.replaceState(null, '', '/szshare/')
  if (job) return toast('actionFailed')
  if (objectURL) return toast('saveHint')
  show('home')
  receive(szProtocol.ORIGIN + '/szshare#' + secret)
}
$('send').onclick = () => show('upload')
$('receive').onclick = () => { show('download'); $('code').focus() }
$('request').onclick = request
$('pick').onclick = () => $('picker').click()
$('pickFolder').hidden = !('webkitdirectory' in $('directory'))
$('pickFolder').onclick = () => $('directory').click()
$('picker').onchange = $('directory').onchange = event => {
  const selected = Array.from(event.target.files)
  event.target.value = ''
  if (!selected.length) return
  if (job?.pick) {
    try { job.pick.resolve(webFiles.collect(selected)) } catch (e) { job.pick.reject(e) }
  } else if (!job && ['home', 'upload'].includes(view)) share(selected)
}
$('connect').onclick = () => receive($('code').value)
$('code').onkeydown = e => { if (e.key === 'Enter') $('connect').click() }
$('code').oninput = e => {
  $('invalid').textContent = ''
  if (e.inputType === 'insertFromPaste') $('connect').click()
}
$('paste').onclick = async () => {
  try {
    const text = await navigator.clipboard.readText()
    if (view === 'download') receive(text)
  } catch {
    $('code').focus()
    $('invalid').textContent = t('manualPaste')
  }
}
$('cancel').onclick = cancel
$('done').onclick = () => show('home')
$('retry').onclick = () => retryAction?.()
$('helpButton').onclick = () => $('help').showModal()
$('supportLink').onclick = () => $('support').showModal()
for (const button of document.querySelectorAll('.back')) button.onclick = $('done').onclick
for (const button of document.querySelectorAll('.close')) button.onclick = () => button.closest('dialog').close()
window.addEventListener('paste', e => {
  if (view === 'home' && !document.querySelector('dialog[open]')) receive(e.clipboardData.getData('text/plain'))
})
window.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.repeat) return
  if (e.key === 'Escape' && ['upload', 'download'].includes(view)) show('home')
  if (e.key === 'F1') { e.preventDefault(); $('helpButton').click() }
  if (!e.ctrlKey && !e.metaKey) return
  if (e.key.toLowerCase() === 'o' && ['upload', 'home'].includes(view)) {
    e.preventDefault()
    $(e.shiftKey ? 'pickFolder' : 'pick').click()
  }
  if (e.key.toLowerCase() === 'c' && job && !$('waiting').hidden) {
    e.preventDefault()
    $(e.shiftKey || job.request ? 'copyLink' : 'copyCode').click()
  }
})
function canDrop(e) {
  return ['home', 'upload'].includes(view) && !document.querySelector('dialog[open]') && e.dataTransfer.types.includes('Files')
}
window.addEventListener('dragover', e => {
  e.preventDefault()
  $('homeDrop').hidden = !canDrop(e)
})
window.addEventListener('dragleave', e => { if (!e.relatedTarget) $('homeDrop').hidden = true })
window.addEventListener('drop', e => {
  e.preventDefault()
  $('homeDrop').hidden = true
  if (canDrop(e)) share(e.dataTransfer)
})
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  installPrompt = e
  $('install').hidden = false
})
$('install').onclick = async () => {
  await installPrompt.prompt()
  $('install').hidden = true
  installPrompt = null
}
window.addEventListener('hashchange', fromFragment)
window.addEventListener('pagehide', () => { job?.controller.abort() })
show('home')
fromFragment()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/szshare/sw.js', {scope: '/szshare/'}).catch(() => {})
