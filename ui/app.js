'use strict'

const $ = id => document.getElementById(id)
const api = window.share
let view, mode, timer, copied, toastTimer, pending = false

let locale = 'en-US', state, toastKey, discovery
const t = key => i18n.translate(locale, key)

function toast(key) {
  toastKey = key
  clearTimeout(toastTimer)
  $('toast').textContent = t(key)
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3000)
}

function displayInfo({name, destination, version, locale: selected, discovery}) {
  $('language').value = selected
  if (document.documentElement.lang !== selected) {
    locale = selected
    document.documentElement.lang = locale
    for (const element of document.querySelectorAll('[data-t]')) {
      element.textContent = t(element.dataset.t)
    }
    $('language').setAttribute('aria-label', t('language'))
    $('version').title = t('version')
    $('code').placeholder = t('enterCode')
    $('code').setAttribute('aria-label', t('code'))
    $('output').setAttribute('aria-label', t('output'))
    if ($('invalid').textContent) $('invalid').textContent = t('invalid')
    if (toastKey) $('toast').textContent = t(toastKey)
    if (view === 'status') statusText(state)
  }
  $('version').textContent = 'v' + version
  $('host').textContent = name
  $('dir').textContent = destination.split(/[\\/]/).filter(Boolean).pop() || destination
  $('settings').title = destination + ' · ' + t('changeLocation')
  $('location').querySelector('span').textContent = destination
  $('location').title = destination
  $('savePath').title = $('savePath').textContent = destination
  displayNearby(discovery)
}

function formatPin(pin) {
  return pin.slice(0, 3) + ' ' + pin.slice(3)
}

function displayNearby(next) {
  if (!next) return
  discovery = next
  const {enabled, unavailable, pin, devices, inviting, request} = next
  if (state?.stage === 'waiting') statusText(state)
  $('network').hidden = false
  $('network').setAttribute('aria-checked', String(enabled))
  $('network').title = t(enabled ? 'hideDevice' : 'showDevice')
  const host = $('host')
  host.title = pin ? host.textContent + ' · ' + formatPin(pin) : host.textContent
  $('nearby').hidden = !enabled
  $('withdraw').hidden = !inviting
  const names = devices.map(device => device.name.trim().normalize().toLowerCase())
  const duplicates = new Set(names.filter((name, i) => names.indexOf(name) !== i))
  const hint = duplicates.size ? 'matchDevice' : 'selectDevice'
  $('nearbyHint').textContent = inviting ? t('inviting').replace('{device}', () => inviting)
    : t(unavailable ? 'noLan' : devices.length ? hint : 'looking')
  $('devices').replaceChildren()
  if (!inviting) {
    for (const [index, device] of devices.entries()) {
      const button = document.createElement('button')
      const label = document.createElement('span')
      label.className = 'truncate'
      label.textContent = device.name
      button.append(label)
      const digits = formatPin(device.pin)
      button.title = device.name + ' · ' + digits
      if (duplicates.has(names[index])) {
        const badge = document.createElement('b')
        badge.textContent = digits
        button.append(badge)
      }
      button.onclick = () => run(async () => {
        const error = await api.invite(device.id)
        if (error) toast(error)
      })
      $('devices').append(button)
    }
  }
  const dialog = $('request')
  if (request) {
    const {device, ip, summary} = request
    $('sender').textContent = device + ' · ' + ip
    $('offerFile').textContent = summary.name
    $('offerSize').textContent = summaryText(summary)
    if (!dialog.open) dialog.showModal()
  } else if (dialog.open) dialog.close()
}

function show(id) {
  clearInterval(timer)
  clearTimeout(copied)
  view = id
  state = copied = undefined
  pending = false
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== id
  $('settings').disabled = id === 'status'
  $('back').hidden = !['upload', 'download', 'support'].includes(id)
  $('supportLink').hidden = id !== 'home'
  $('invalid').textContent = $('code').value = $('output').value = ''
  $('drop').classList.remove('over')
  if (id === 'download') $('code').focus()
  if (id === 'support') $('back').focus()
}

function size(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let i = 0
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024
    i++
  }
  return Number(bytes.toFixed(i ? 1 : 0)) + ' ' + units[i]
}

function summaryText({count, total}) {
  const more = count > 1 ? t('more').replace('{n}', count - 1) + ' ' : ''
  return more + '· ' + size(total)
}

function statusText({mode, stage, localOnly, error, count, total, name}) {
  const sending = mode === 'send'
  const shareHint = discovery?.enabled && !discovery.unavailable ? 'shareNearby' : 'share'
  const [heading, message] = {
    preparing: sending ? ['preparing', 'preparingHint'] : ['connecting', 'connectingHint'],
    connecting: ['linking', 'linkingHint'],
    waiting: ['ready', localOnly ? 'localOnly' : shareHint],
    moving: sending ? ['sending', 'sendingHint'] : ['receiving', 'receivingHint'],
    complete: sending ? ['sent', 'sentHint'] : ['received', 'receivedHint'],
    error: ['failed', error || 'retryHint']
  }[stage]
  $('heading').textContent = t(heading)
  $('message').textContent = t(message)
  if (name) {
    $('summary').querySelector('span').textContent = summaryText({count, total})
  }
  if (stage === 'waiting') $('copyCode').querySelector('span').textContent = t(copied ? 'copied' : 'copy')
}

function status(next) {
  const {stage, name, bytes, total} = next
  mode = next.mode
  if (stage === 'cancelled') return show('home')
  const sending = mode === 'send'
  const moving = stage === 'moving'
  const waiting = stage === 'waiting'
  const complete = stage === 'complete'
  const failed = stage === 'error'
  show('status')
  state = next
  statusText(state)
  $('status').classList.toggle('mint', !sending)
  $('indicator').className = failed ? 'error' : complete || waiting ? '' : 'busy'
  $('indicator').querySelector('use').setAttribute('href', failed ? '#alert' : waiting ? '#copy' : '#check')
  $('cancel').hidden = complete || failed
  $('cancel').disabled = false
  $('done').hidden = !complete && !failed
  $('retry').hidden = !failed
  $('open').hidden = !complete || sending
  $('summary').hidden = !name
  if (name) {
    const title = $('summary').querySelector('strong')
    title.textContent = title.title = name
  }
  $('waiting').hidden = !waiting
  $('meter').hidden = !moving
  if (waiting) {
    $('output').value = state.code
    const countdown = () => {
      const left = Math.max(0, Math.ceil((state.expires - Date.now()) / 1000))
      $('time').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
    }
    countdown()
    timer = setInterval(countdown, 500)
  }
  if (moving) {
    const ratio = total ? bytes / total : 0
    $('meter').querySelector('progress').value = ratio
    $('amount').textContent = size(bytes) + ' / ' + size(total)
    $('percent').textContent = Math.floor(100 * ratio) + '%'
  }
}

async function run(action) {
  try { await action() } catch {
    pending = false
    toast('actionFailed')
  }
}

function checkCode(force = false) {
  const code = $('code').value.trim()
  if (pending || view !== 'download') return
  $('invalid').textContent = ''
  if (!/^SZ[123]-[\w-]{40}$/.test(code)) {
    if (force || code.length >= 44) $('invalid').textContent = t('invalid')
    return
  }
  pending = true
  run(() => api.receive(code))
}

$('network').onclick = () => run(async () => {
  $('network').disabled = true
  try { await api.toggleNearby(!discovery.enabled) } finally { $('network').disabled = false }
})
$('withdraw').onclick = () => run(() => api.withdraw())
function answer(accept) {
  if (discovery.request) run(() => api.answer(discovery.request.id, accept))
}
$('accept').onclick = () => answer(true)
$('decline').onclick = () => answer(false)
$('request').oncancel = event => {
  event.preventDefault()
  answer(false)
}
$('language').onchange = () => run(async () => {
  const select = $('language')
  select.disabled = true
  try {
    displayInfo(await api.language(select.value))
  } catch (error) {
    displayInfo(await api.info())
    throw error
  } finally {
    select.disabled = false
  }
})
$('send').onclick = () => show('upload')
$('receive').onclick = () => show('download')
$('supportLink').onclick = () => show('support')
$('koFi').onclick = async () => {
  $('koFi').disabled = true
  try {
    await api.openKoFi()
  } catch {
    toast('supportFailed')
  } finally {
    $('koFi').disabled = false
  }
}
$('back').onclick = $('done').onclick = () => show('home')
$('retry').onclick = () => show(mode === 'send' ? 'upload' : 'download')
$('pick').onclick = () => run(() => api.choose(false))
$('pickFolder').onclick = () => run(() => api.choose(true))
$('settings').onclick = $('location').onclick = () => run(async () => displayInfo(await api.destination()))
$('paste').onclick = () => run(async () => {
  $('code').value = await api.paste()
  checkCode(true)
})
$('code').oninput = event => checkCode(event.inputType === 'insertFromPaste')
$('code').onkeydown = event => { if (event.key === 'Enter') checkCode(true) }
$('output').onclick = () => $('output').select()
$('copyCode').onclick = () => run(async () => {
  await api.copy($('output').value)
  clearTimeout(copied)
  const label = $('copyCode').querySelector('span')
  label.textContent = t('copied')
  copied = setTimeout(() => {
    copied = undefined
    label.textContent = t('copy')
  }, 1800)
})
$('cancel').onclick = () => run(async () => {
  $('cancel').disabled = true
  await api.cancel()
})
$('open').onclick = () => run(async () => {
  if (await api.open()) toast('openFailed')
})
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('request').open && !$('back').hidden) show('home')
})
window.addEventListener('dragover', event => {
  event.preventDefault()
  const over = view === 'upload' && $('drop').contains(event.target)
  $('drop').classList.toggle('over', over)
  event.dataTransfer.dropEffect = over ? 'copy' : 'none'
})
$('drop').ondragleave = e => {
  if (!$('drop').contains(e.relatedTarget)) $('drop').classList.remove('over')
}
window.addEventListener('drop', event => {
  event.preventDefault()
  $('drop').classList.remove('over')
  if (view !== 'upload' || !$('drop').contains(event.target)) return
  const files = Array.from(event.dataTransfer.files)
  if (files.length) run(() => api.drop(files))
  else toast('dropFailed')
})
window.addEventListener('focus', () => run(async () => displayInfo(await api.info())))
document.body.classList.toggle('mac', !!api.mac)
api.onNearby(displayNearby)
api.onStatus(status)
show('home')
run(async () => displayInfo(await api.info()))
