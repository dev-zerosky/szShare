'use strict'

const $ = id => document.getElementById(id)
const api = window.share
let view, mode, timer, copied, toastTimer, phoneTimer, linkTimer, pending = false

let requestTimer, inviteTimer, speedTimer, invalidKey, lastLink
let deviceName, fileOffset
let locale = 'en-US', state, toastKey, discovery
const t = key => i18n.translate(locale, key)

function toast(key) {
  toastKey = key
  clearTimeout(toastTimer)
  $('toast').textContent = t(key)
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3000)
}

function displayInfo({name, deviceName: custom, destination, version, locale: selected, discovery}) {
  deviceName = custom || ''
  $('language').value = selected
  if (document.documentElement.lang !== selected) {
    locale = selected
    document.documentElement.lang = locale
    for (const element of document.querySelectorAll('[data-t]')) {
      element.textContent = t(element.dataset.t)
    }
    for (const element of document.querySelectorAll('[data-label]')) {
      element.title = t(element.dataset.label)
      element.setAttribute('aria-label', element.title)
    }
    $('findLicense').placeholder = t('findLicense')
    $('language').setAttribute('aria-label', t('language'))
    $('version').title = t('version')
    $('code').placeholder = t('enterCode')
    $('code').setAttribute('aria-label', t('code'))
    $('output').setAttribute('aria-label', t('output'))
    if ($('invalid').textContent) $('invalid').textContent = t(invalidKey || 'invalid')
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
  if (next.phoneError && !discovery?.phoneError) toast(next.phoneError)
  discovery = next
  const {enabled, unavailable, pin, devices, inviting, request, qr} = next
  $('phoneSend').disabled = $('sendLink').disabled = !!inviting
  $('network').disabled = qr?.mode === 'receive'
  displayPhone(qr)
  if (state?.stage === 'waiting') statusText(state)
  $('network').hidden = false
  $('network').setAttribute('aria-checked', String(enabled))
  $('network').title = t(qr?.mode === 'receive' ? 'pausedNearby' : enabled ? 'hideDevice' : 'showDevice')
  const host = $('host')
  host.title = pin ? host.textContent + ' · ' + formatPin(pin) : host.textContent
  $('rename').title = t('rename') + ' · ' + host.title
  $('rename').disabled = !!inviting
  $('nearby').hidden = !enabled
  $('withdraw').hidden = !inviting
  const names = devices.map(device => device.name.trim().normalize().toLowerCase())
  const duplicates = new Set(names.filter((name, i) => names.indexOf(name) !== i))
  const hint = duplicates.size ? 'matchDevice' : 'selectDevice'
  const nearbyText = inviting ? t('inviting').replace('{device}', () => inviting)
    : t(unavailable ? 'noLan' : devices.length ? hint : 'looking')
  clearInterval(inviteTimer)
  const refreshInvite = () => {
    $('nearbyHint').textContent = nearbyText + (inviting && next.inviteBy ? ' · ' + remaining(next.inviteBy) : '')
  }
  refreshInvite()
  if (inviting) inviteTimer = setInterval(refreshInvite, 500)
  const focusId = document.activeElement?.dataset.device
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
      button.dataset.device = device.id
      $('devices').append(button)
      if (focusId === device.id) button.focus()
    }
  }
  const dialog = $('request')
  clearInterval(requestTimer)
  if (request) {
    $('requestTitle').textContent = t(request.phone ? 'linkIncoming' : 'incoming')
    $('spaceHint').textContent = request.space === 'full' ? t('ENOSPC') : request.space ? '' : t('checkingSpace')
    const countdown = () => {
      const seconds = Math.max(0, Math.ceil((request.acceptBy - Date.now()) / 1000))
      $('requestTime').textContent = request.acceptBy ? t('declineIn').replace('{n}', seconds) : ''
      $('accept').disabled = seconds === 0 || request.space !== 'ok'
    }
    countdown()
    requestTimer = setInterval(countdown, 500)
    const {device, ip, summary} = request
    $('sender').textContent = (request.phone ? t('phoneHelp') : device) + (ip ? ' · ' + ip : '')
    $('phoneFiles').hidden = !request.names || request.names.length < 2
    $('phoneFiles').replaceChildren(...(request.names || []).map(name => {
      const item = document.createElement('li')
      item.textContent = name
      return item
    }))
    $('offerFile').textContent = summary.name
    $('offerSize').textContent = summaryText(summary)
    if (!dialog.open) dialog.showModal()
  } else if (dialog.open) {
    dialog.close()
    $('phoneFiles').replaceChildren()
  }
}

function displayPhone(qr) {
  const dialog = $('phoneDialog')
  const canvas = $('phoneCode')
  clearInterval(phoneTimer)
  if (qr?.linkId !== lastLink) {
    lastLink = qr?.linkId
    resetLinkFeedback()
  }
  const tick = () => {
    const left = remaining(qr.expires)
    $('linkTime').textContent = $('phoneTime').textContent = left
    $('copyLink').disabled = !qr.linkId || Date.now() >= qr.expires
  }
  $('linkBar').hidden = !qr
  if (qr) {
    placeLinkBar(qr)
    $('linkState').textContent = t(!qr.linkId ? 'linkPreparing' : qr.online ? 'linkActive' : 'localLink')
    tick()
    phoneTimer = setInterval(tick, 500)
  }
  if (!qr || qr.visible === false) {
    if (dialog.open) {
      dialog.close()
      canvas.width = 0
    }
    return
  }
  $('phoneTitle').textContent = t(qr.mode === 'send' ? 'phoneSend' : 'phoneReceive')
  dialog.classList.toggle('mint', qr.mode === 'receive')
  canvas.hidden = !qr.grid
  $('phoneHint').textContent = t(!qr.grid ? 'phonePreparing' : qr.online ? 'phoneOnline' : 'phoneScan')
  if (!dialog.open) dialog.showModal()
  if (!qr.grid) return
  const scale = 10
  canvas.width = canvas.height = (qr.grid.length + 8) * scale
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#000'
  qr.grid.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) context.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale)
  }))
}

function placeLinkBar(qr) {
  if (!qr) return
  const parent = qr.mode === 'send' ? $('waiting').querySelector('.remaining') : $(view)
  if ($('linkBar').parentElement !== parent) parent.append($('linkBar'))
}

function remaining(expires) {
  const left = Math.max(0, Math.ceil((expires - Date.now()) / 1000))
  return Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
}

function updateNavigation() {
  const inGuide = !$('guide').hidden
  const support = !$('supportPage').hidden
  const label = $('back').querySelector('span')
  label.dataset.t = inGuide || support ? 'back' : 'home'
  label.textContent = t(label.dataset.t)
  $('back').hidden = !inGuide && !support && !['upload', 'download'].includes(view)
  $('supportLink').setAttribute('aria-expanded', String(support))
}

function show(id) {
  clearInterval(timer)
  clearInterval(speedTimer)
  $('homeDrop').hidden = true
  clearTimeout(copied)
  view = id
  placeLinkBar(discovery?.qr)
  state = copied = undefined
  pending = false
  for (const section of document.querySelectorAll('#transferPage > section')) section.hidden = section.id !== id
  if ($('listDialog').open) $('listDialog').close()
  $('settings').disabled = id === 'status'
  updateNavigation()
  $('invalid').textContent = $('code').value = $('output').value = ''
  $('drop').classList.remove('over')
  if (id === 'download') $('code').focus()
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

function statusText({mode, stage, localOnly, retry, limit, upgraded, error, count, total, name, phone}) {
  const sending = mode === 'send'
  const shareHint = discovery?.enabled && !discovery.unavailable ? 'shareNearby' : 'share'
  const waitingHint = retry ? 'localRetry' : localOnly ? 'localOnly' : upgraded ? 'codeUpgraded' : shareHint
  const [heading, message] = {
    preparing: sending ? ['preparing', 'preparingHint'] : ['connecting', 'connectingHint'],
    retrying: ['preparingCode', 'retryService'],
    choosing: ['uploadPrompt', 'chooseFiles'],
    approval: ['requestSent', 'waitingApproval'],
    connecting: ['linking', 'linkingHint'],
    waiting: ['ready', waitingHint],
    moving: sending ? ['sending', 'sendingHint'] : ['receiving', 'receivingHint'],
    complete: sending ? ['sent', phone ? 'phoneSent' : 'sentHint'] : ['received', 'receivedHint'],
    error: ['failed', error || 'retryHint']
  }[stage]
  $('heading').textContent = t(heading)
  $('message').textContent = t(message) + (retry ? ' (' + retry + '/' + limit + ')' : '')
  if (name) {
    $('summary').querySelector('span').textContent = summaryText({count, total})
  }
  if (stage === 'error') $('retry').textContent = t(state.canRetry ? 'renewCode' : sending ? 'reselect' : 'retry')
  if (stage === 'waiting') $('copyCode').querySelector('span').textContent = t(copied ? 'copied' : 'copy')
}

function status(next) {
  const {stage, name, bytes, total} = next
  if (stage === 'waiting' && state?.stage === 'waiting' && state.code === next.code) {
    state = {...next, upgraded: next.upgraded || state.upgraded}
    statusText(state)
    return
  }
  mode = next.mode
  if (stage === 'cancelled') return show('home')
  if (stage === 'moving' && state?.stage === 'moving') {
    state = next
    renderProgress(next)
    return
  }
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
  $('summary').disabled = !next.hasList
  if (name) {
    const title = $('summary').querySelector('strong')
    title.textContent = title.title = name
  }
  $('waiting').hidden = !waiting
  $('phoneSend').hidden = $('sendLink').hidden = !waiting
  $('reselect').hidden = !failed || !next.canRetry
  $('meter').hidden = !moving
  if (waiting) {
    $('output').value = state.code
    const countdown = () => { $('time').textContent = remaining(state.expires) }
    countdown()
    timer = setInterval(countdown, 500)
  }
  if (stage === 'approval') {
    const tick = () => { $('message').textContent = t('waitingApproval') + ' · ' + remaining(next.deadline) }
    tick()
    timer = setInterval(tick, 500)
  }
  if (moving) {
    renderProgress(next)
    trackSpeed()
  }
}

function renderProgress({total, bytes}) {
  const ratio = total ? bytes / total : 1
  $('meter').querySelector('progress').value = ratio
  $('amount').textContent = size(bytes) + ' / ' + size(total)
  $('percent').textContent = Math.floor(ratio * 100) + '%'
}

function trackSpeed() {
  const measure = transferRate(state.bytes)
  $('speed').textContent = t('measuring')
  $('eta').textContent = ''
  speedTimer = setInterval(() => {
    const {bytes, total} = state
    const {rate, left, stalled} = measure(bytes, total)
    $('speed').textContent = rate ? size(rate) + '/s' : t(stalled ? 'checkingPeer' : 'measuring')
    $('eta').textContent = bytes === total ? t('finishing') : left ? t('timeLeft').replace('{time}', left) : ''
  }, 500)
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
  const link = /^https?:\/\//i.test(code)
  if (!/^SZ[123]-[\w-]{40}$/.test(code) && !link) {
    invalidKey = 'invalid'
    if (force || code.length >= 44) $('invalid').textContent = t('invalid')
    return
  }
  if (link && !force && !/#[\w-]{43}$/.test(code)) return
  pending = true
  run(async () => {
    const error = await api.receive(code)
    if (error) {
      pending = false
      invalidKey = error
      $('invalid').textContent = t(error)
    }
  })
}

function openPhone(mode) {
  run(async () => {
    const error = await api.openPhone(mode)
    if (error) toast(error)
  })
}
$('phoneReceive').onclick = () => openPhone('receive')
$('phoneSend').onclick = () => openPhone('send')
function resetLinkFeedback() {
  clearTimeout(linkTimer)
  for (const id of ['copyLink', 'sendLink', 'receiveLink']) {
    const label = $(id).querySelector('span')
    label.textContent = t(label.dataset.t)
  }
}

async function copyTransferLink(button, mode) {
  resetLinkFeedback()
  const label = button.querySelector('span')
  if (!discovery?.qr?.linkId) label.textContent = t('linkPreparing')
  const id = mode ? await api.prepareLink(mode) : discovery?.qr?.linkId
  if (!id) {
    resetLinkFeedback()
    return
  }
  const ok = await api.copyLink(id).catch(() => false)
  if (discovery?.qr?.linkId !== id) return
  resetLinkFeedback()
  label.textContent = t(ok ? 'copied' : 'copyFailed')
  linkTimer = setTimeout(resetLinkFeedback, 1800)
}
$('sendLink').onclick = e => run(() => copyTransferLink(e.currentTarget, 'send'))
$('receiveLink').onclick = e => run(() => copyTransferLink(e.currentTarget, 'receive'))
$('copyLink').onclick = e => run(() => copyTransferLink(e.currentTarget))
$('endLink').onclick = () => run(() => api.endLink())
$('phoneClose').onclick = () => run(() => api.closePhone())
$('phoneDialog').oncancel = event => {
  event.preventDefault()
  $('phoneClose').click()
}
$('network').onclick = () => run(async () => {
  $('network').disabled = true
  try { await api.toggleNearby(!discovery.enabled) } finally { $('network').disabled = false }
})
$('withdraw').onclick = () => run(() => api.withdraw())
function answer(accept) {
  if (accept && !$('supportPage').hidden) toggleSupport()
  if (accept && !$('guide').hidden) toggleHelp()
  if (discovery.request) run(async () => {
    const error = await api.answer(discovery.request.id, accept)
    if (error) toast(error)
  })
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
function toggleSupport() {
  $('supportPage').hidden = !$('supportPage').hidden
  updateNavigation()
  if ($('supportPage').hidden) $('supportLink').focus()
  else $('back').focus()
}
$('supportLink').onclick = toggleSupport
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
$('back').onclick = () => {
  if (!$('supportPage').hidden) return toggleSupport()
  if (!$('notices').hidden) return showNotices(false)
  if (!$('guide').hidden) return toggleHelp()
  show('home')
}
function leaveResult(id) {
  if (state?.canRetry || state?.hasList) run(() => api.forgetSelection())
  show(id)
}
$('done').onclick = () => leaveResult('home')
$('reselect').onclick = () => leaveResult('upload')
$('retry').onclick = () => {
  if (!state?.canRetry) return leaveResult(mode === 'send' ? 'upload' : 'download')
  if (pending) return
  pending = true
  run(async () => {
    const error = await api.retrySend()
    if (error) {
      pending = false
      toast(error)
    }
  })
}
$('pick').onclick = () => run(() => api.choose(false))
$('pickFolder').onclick = () => run(() => api.choose(true))
$('requestLocation').onclick = $('settings').onclick = $('location').onclick = () => run(async () => {
  displayInfo(await api.destination())
})
$('rename').onclick = () => {
  $('nameError').hidden = true
  $('displayName').value = deviceName
  $('displayName').placeholder = deviceName ? t('deviceName') : $('host').textContent
  $('nameDialog').showModal()
  $('displayName').select()
}
$('closeName').onclick = () => $('nameDialog').close()
$('nameForm').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    $('saveName').disabled = true
    try {
      const result = await api.deviceName($('displayName').value.trim())
      if (!result) {
        $('nameError').textContent = t('invalidName')
        $('nameError').hidden = false
        return
      }
      displayInfo(result)
      $('nameDialog').close()
    } finally { $('saveName').disabled = false }
  })
}

async function listFiles(offset) {
  const snapshot = state
  const page = await api.listFiles(offset)
  if (!page || !state?.hasList || snapshot.stage !== state.stage) return
  fileOffset = offset
  $('listInfo').textContent = t('fileCount').replace('{n}', state.files) + ' · ' + size(state.total)
  const list = $('fileItems')
  list.replaceChildren(...page.items.map(({name, folder, size: bytes}) => {
    const row = document.createElement('li')
    const amount = document.createElement('span')
    row.classList.toggle('folder', folder)
    amount.textContent = (folder ? t('folder') + ' · ' : '') + size(bytes)
    row.append(name, amount)
    return row
  }))
  list.scrollTop = 0
  const end = offset + page.items.length
  $('filePages').hidden = end === page.total && !offset
  $('prevFiles').disabled = !offset
  $('nextFiles').disabled = end === page.total
  $('listRange').textContent = (offset + 1) + '–' + end + ' / ' + page.total
  if (!$('listDialog').open) $('listDialog').showModal()
}
$('summary').onclick = () => run(() => listFiles(0))
$('prevFiles').onclick = () => run(() => listFiles(fileOffset - 100))
$('nextFiles').onclick = () => run(() => listFiles(fileOffset + 100))
$('closeList').onclick = () => $('listDialog').close()
$('listDialog').onclose = () => $('fileItems').replaceChildren()
$('paste').onclick = () => run(async () => {
  $('code').value = await api.paste()
  checkCode(true)
})
$('code').oninput = event => checkCode(event.inputType === 'insertFromPaste')
$('code').onkeydown = event => { if (event.key === 'Enter') checkCode(true) }
$('output').onclick = () => $('output').select()
$('copyCode').onclick = () => run(async () => {
  const code = $('output').value
  await api.copy(code)
  if (code !== $('output').value) return
  if (state?.upgraded) {
    state.upgraded = false
    statusText(state)
  }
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
  if (document.querySelector('dialog[open]')) return
  if (event.key === 'Escape' && !$('back').hidden) {
    event.preventDefault()
    if (!event.repeat) $('back').click()
    return
  }
  if (!$('guide').hidden || !$('supportPage').hidden || event.altKey || event.isComposing ||
      !(event.ctrlKey || (api.mac && event.metaKey))) return
  const key = event.key.toLowerCase()
  let button
  if (key === 'o' && ['home', 'upload'].includes(view)) button = event.shiftKey ? 'pickFolder' : 'pick'
  if (key === 'v' && !event.shiftKey && view === 'home') button = 'paste'
  if (key === 'c' && state?.stage === 'waiting' && (event.shiftKey || !window.getSelection().toString())) {
    button = event.shiftKey ? 'sendLink' : 'copyCode'
  }
  if (!button) return
  event.preventDefault()
  if (event.repeat) return
  if (button === 'paste') show('download')
  $(button).click()
})
function acceptsDrop(event) {
  return event.dataTransfer.types.includes('Files') && $('guide').hidden && $('supportPage').hidden && !document.querySelector('dialog[open]') &&
    (view === 'home' || (view === 'upload' && $('drop').contains(event.target)))
}
function clearDrop() {
  $('homeDrop').hidden = true
  $('drop').classList.remove('over')
}
window.addEventListener('dragover', event => {
  event.preventDefault()
  const over = acceptsDrop(event)
  $('homeDrop').hidden = !over || view !== 'home'
  $('drop').classList.toggle('over', over && view === 'upload')
  event.dataTransfer.dropEffect = over ? 'copy' : 'none'
})
window.addEventListener('dragleave', e => {
  if (!e.relatedTarget || (view === 'upload' && !$('drop').contains(e.relatedTarget))) clearDrop()
})
window.addEventListener('dragend', clearDrop)
window.addEventListener('blur', clearDrop)
window.addEventListener('drop', event => {
  event.preventDefault()
  clearDrop()
  if (!acceptsDrop(event)) return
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
