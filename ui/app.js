'use strict'

const $ = id => document.getElementById(id)
const api = window.share
let view, mode, timer, copied, toastTimer, pending = false

function toast(message) {
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3000)
}

let currentVersion = '', updateStatus
function displayUpdate(state) {
  updateStatus = state
  const button = $('update')
  const stage = state?.stage
  const labels = {
    checking: '업데이트 확인 중',
    downloading: '업데이트 ' + (state?.percent ?? 0) + '%',
    ready: '재시작 후 업데이트',
    applying: '적용 중',
    error: '업데이트 재확인'
  }
  button.textContent = labels[stage] || 'v' + currentVersion
  button.classList.toggle('ready', stage === 'ready')
  button.title = !state ? '현재 버전' : stage === 'ready'
    ? 'v' + state.version + ' · 앱을 닫으면 자동으로 적용됩니다.'
    : stage === 'current' ? '최신 버전입니다. 다시 확인하기' : 'GitHub Releases에서 업데이트 확인'
  button.disabled = !state || ['checking','downloading','applying'].includes(stage)
}

function displayInfo({name, host, destination, version, update}) {
  currentVersion = version
  displayUpdate(update)
  $('local').title = host
  $('host').textContent = name
  $('dir').textContent = destination.split(/[\\/]/).filter(Boolean).pop() || destination
  $('settings').title = destination + ' · 저장 위치 변경'
  $('location').querySelector('span').textContent = destination
  $('location').title = destination
}

function show(id) {
  clearInterval(timer)
  clearTimeout(copied)
  view = id
  pending = false
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== id
  $('settings').disabled = id === 'status'
  $('back').hidden = !['upload', 'download'].includes(id)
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

function status(state) {
  const {stage, name, count, bytes, total} = state
  mode = state.mode
  if (stage === 'cancelled') return show('home')
  const sending = mode === 'send'
  const moving = stage === 'moving'
  const waiting = stage === 'waiting'
  const complete = stage === 'complete'
  const failed = stage === 'error'
  const text = {
    preparing: sending ? ['파일 확인 중', '보낼 항목을 확인하고 있어요.'] : ['연결 중', '보내는 기기에 연결하고 있어요.'],
    connecting: ['직접 연결 중', '두 기기를 연결하고 있어요. 파일은 중계 서버를 거치지 않아요.'],
    waiting: ['받기 코드가 준비됐어요', '상대방에게 코드를 공유하고 전송이 끝날 때까지 이 창을 열어 두세요.'],
    moving: sending ? ['파일 보내는 중', '상대방이 파일을 받고 있어요.'] : ['파일 받는 중', '선택한 위치에 파일을 저장하고 있어요.'],
    complete: sending ? ['파일을 보냈어요', '상대방이 모든 파일을 저장했어요.'] : ['파일을 받았어요', '저장 폴더에서 받은 파일을 확인하세요.'],
    error: ['전송할 수 없어요', state.message]
  }
  show('status')
  $('status').classList.toggle('mint', !sending)
  $('heading').textContent = text[stage][0]
  $('message').textContent = text[stage][1]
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
    $('summary').querySelector('span').textContent = (count > 1 ? '외 ' + (count - 1) + '개 ' : '') + '· ' + size(total)
  }
  $('waiting').hidden = !waiting
  $('meter').hidden = !moving
  if (waiting) {
    $('output').value = state.code
    $('copyCode').querySelector('span').textContent = '코드 복사'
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
    toast('작업을 완료하지 못했습니다. 다시 시도해 주세요.')
  }
}

function checkCode(force = false) {
  const code = $('code').value.trim()
  if (pending || view !== 'download') return
  $('invalid').textContent = ''
  if (!/^SZ[12]-[\w-]{40}$/.test(code)) {
    if (force || code.length >= 44) $('invalid').textContent = '올바른 받기 코드를 붙여넣어 주세요.'
    return
  }
  pending = true
  run(() => api.receive(code))
}

$('send').onclick = () => show('upload')
$('receive').onclick = () => show('download')
$('back').onclick = $('done').onclick = () => show('home')
$('retry').onclick = () => show(mode === 'send' ? 'upload' : 'download')
$('internet').onchange = $('local').onchange = () => {
  $('routeHint').textContent = $('internet').checked
    ? '서버는 연결 정보만 교환하며, 파일은 두 기기가 직접 주고받아요.'
    : $('local').title === '127.0.0.1' ? '현재 이 기기 안에서만 전송할 수 있어요.' : '외부 서버에 접속하지 않고 같은 네트워크 안에서 전송해요.'
}
$('pick').onclick = () => run(() => api.choose(false, $('internet').checked))
$('pickFolder').onclick = () => run(() => api.choose(true, $('internet').checked))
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
  label.textContent = '복사 완료'
  copied = setTimeout(() => { label.textContent = '코드 복사' }, 1800)
})
$('cancel').onclick = () => run(async () => {
  $('cancel').disabled = true
  await api.cancel()
})
$('open').onclick = () => run(async () => {
  if (await api.open()) toast('저장 폴더를 열 수 없습니다.')
})
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('back').hidden) show('home')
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
  if (files.length) run(() => api.drop(files, $('internet').checked))
  else toast('컴퓨터에 저장된 파일이나 폴더를 놓아 주세요.')
})
window.addEventListener('focus', () => run(async () => displayInfo(await api.info())))
document.body.classList.toggle('mac', !!api.mac)
api.onStatus(status)
api.onUpdate(displayUpdate)
$('update').onclick = () => run(async () => {
  if (updateStatus?.stage === 'ready') {
    if (await api.applyUpdate() === 'busy') toast('전송이 끝나면 업데이트할 수 있어요.')
  } else {
    await api.checkUpdate()
    if (updateStatus?.stage === 'current') toast('최신 버전을 사용 중입니다.')
    if (updateStatus?.stage === 'error') toast('업데이트를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
})
show('home')
run(async () => displayInfo(await api.info()))
