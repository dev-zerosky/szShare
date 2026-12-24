'use strict'

const $ = id => document.getElementById(id)
const lang = navigator.language.split('-')[0]
const language = ['ko', 'en', 'ja', 'zh'].indexOf(lang)
document.documentElement.lang = language < 0 ? 'en' : lang
const messages = {
  connecting: ['PC에 연결 중…', 'Connecting to PC…', 'PCに接続中…', '正在连接电脑…'],
  network: ['같은 네트워크에서 직접 전송', 'Direct transfer on this network', '同じネットワークで直接転送', '同一网络内直接传输'],
  download: ['PC에서 파일 받기', 'Receive from PC', 'PCから受け取る', '从电脑接收'],
  upload: ['PC로 파일 보내기', 'Send to PC', 'PCに送る', '发送到电脑'],
  choose: ['파일 선택', 'Choose files', 'ファイルを選択', '选择文件'],
  pick: ['사진이나 파일을 선택하세요. PC에서 수락하면 전송이 시작됩니다.', 'Choose photos or files. Transfer starts when the PC accepts.', '写真やファイルを選択し、PC側で許可してください。', '请选择照片或文件。电脑接受后即开始传输。'],
  receive: ['받기 시작', 'Start transfer', '受け取りを開始', '开始接收'],
  send: ['전송 요청', 'Request transfer', '転送をリクエスト', '请求传输'],
  wait: ['PC에서 수락 대기 중', 'Waiting for PC approval', 'PCの承認待ち', '正在等待电脑接受'],
  timeLeft: ['약 {time} 남음', 'About {time} left', '残り約 {time}', '约剩 {time}'],
  moving: ['전송 중', 'Transferring', '転送中', '正在传输'],
  stay: ['완료될 때까지 이 페이지를 열어 두세요.', 'Keep this page open until the transfer finishes.', '完了するまでこのページを開いておいてください。', '传输完成前请保持此页面打开。'],
  archive: ['폴더와 여러 파일은 ZIP 하나로 저장됩니다.', 'Folders and multiple files are saved as one ZIP.', 'フォルダーや複数のファイルはZIPにまとめて保存されます。', '文件夹或多个文件将合并为一个 ZIP 文件。'],
  complete: ['전송 완료', 'Transfer complete', '転送完了', '传输完成'],
  saved: ['PC에 저장했습니다.', 'Saved on the PC.', 'PCに保存しました。', '已保存到电脑。'],
  save: ['파일 저장', 'Save file', 'ファイルを保存', '保存文件'],
  saveHint: ['페이지를 닫기 전에 파일을 저장하세요.', 'Save the file before closing this page.', 'ページを閉じる前に保存してください。', '关闭页面前请先保存文件。'],
  cancel: ['취소', 'Cancel', 'キャンセル', '取消'],
  cancelled: ['전송을 취소했습니다. 이 페이지를 닫아도 됩니다.', 'Transfer cancelled. You can close this page.', '転送をキャンセルしました。このページを閉じてください。', '传输已取消。可以关闭此页面。'],
  stopped: ['전송 중단', 'Transfer stopped', '転送を中止しました', '传输已停止'],
  failed: ['같은 네트워크인지 확인하고 새 링크나 QR 코드로 다시 시도하세요.', 'Check that both devices are on the same network and try a new link or QR code.', '同じネットワークに接続し、新しいリンクかQRコードで再試行してください。', '请确认设备位于同一网络，然后使用新链接或二维码重试。'],
  declined: ['PC에서 요청을 거절했거나 시간이 만료됐습니다.', 'The PC declined the request or it timed out.', 'PCで拒否されたか、時間切れになりました。', '电脑已拒绝请求或请求已超时。'],
  invalid: ['파일 이름이 중복되거나 지원되지 않습니다. 파일을 나눠서 다시 시도하세요.', 'Duplicate or unsupported file names. Try sending fewer files.', 'ファイル名が重複しているか無効です。分けて送信してください。', '文件名重复或不受支持。请分批发送。'],
  large: ['ZIP 용량을 초과했습니다. 파일을 나누어 보내세요.', 'Too large for one ZIP. Send smaller groups.', 'ZIPの上限を超えています。分けて送信してください。', '超出 ZIP 大小限制，请分批发送。']
}
const t = key => messages[key][language < 0 ? 1 : language]
let socket, timer, finished = false
function screen(heading, hint) {
  $('heading').textContent = t(heading)
  $('hint').textContent = t(hint)
}
function stop(reason = 'failed') {
  if (finished) return
  clearInterval(timer)
  finished = true
  socket?.close()
  screen('stopped', reason)
  for (const id of ['meter', 'start', 'choose', 'cancel', 'info']) $(id).hidden = true
}
function summary(name, count, total) {
  $('info').hidden = false
  $('name').textContent = name + (count > 1 ? '  +' + (count - 1) : '')
  $('size').textContent = total < 1024 ? total + ' B' : total < 1048576 ?
    (total / 1024).toFixed(1) + ' KB' : (total / 1048576).toFixed(1) + ' MB'
}
function progress(total) {
  screen('moving', 'stay')
  $('meter').hidden = false
  let bytes = 0
  const measure = transferRate(0)
  timer = setInterval(() => {
    const {rate, left} = measure(bytes, total)
    if (!rate || bytes === total) {
      $('hint').textContent = t('stay')
      return
    }
    const speed = rate >= 1048576 ? (rate / 1048576).toFixed(1) + ' MB/s' : (rate / 1024).toFixed(1) + ' KB/s'
    $('hint').textContent = speed + ' · ' + t('timeLeft').replace('{time}', left)
  }, 500)
  return length => {
    bytes += length
    $('meter').value = total ? bytes / total : 1
    $('heading').textContent = t('moving') + ' · ' + Math.floor($('meter').value * 100) + '%'
  }
}
function complete(hint) {
  clearInterval(timer)
  finished = true
  $('meter').hidden = $('cancel').hidden = true
  screen('complete', hint)
}
async function upload(io, chunk) {
  const files = Array.from($('picker').files)
  const entries = files.map(({name, size}) => ({name, size}))
  const json = new TextEncoder().encode(JSON.stringify(entries))
  if (entries.length > 1000 || json.length > chunk) return stop('invalid')
  io.write(json)
  screen('upload', 'wait')
  const deadline = Date.now() + 30000
  const countdown = () => {
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    $('hint').textContent = t('wait') + ' · 0:' + String(seconds).padStart(2, '0')
  }
  countdown()
  timer = setInterval(countdown, 500)
  const reply = await io.next()
  clearInterval(timer)
  if (reply !== 'accepted') return stop(reply === 'invalid' ? 'invalid' : 'declined')
  const tick = progress(files.reduce((n, file) => n + file.size, 0))
  for (const file of files) {
    for (let offset = 0; offset < file.size; offset += chunk) {
      const data = new Uint8Array(await file.slice(offset, offset + chunk).arrayBuffer())
      io.write(data)
      await io.expect('ack')
      tick(data.length)
    }
  }
  io.send('end')
  await io.expect('saved')
  complete('saved')
}
async function download(io, offer) {
  const {summary, archive, chunk} = offer
  const tick = progress(summary.total)
  io.send('download')
  const {entries} = szProtocol.inspect(await io.next(), offer)
  const parts = []
  const zip = archive && new fflate.Zip((error, data) => {
    if (error) throw error
    parts.push(new Blob([data]))
  })
  io.send('ready')
  for (const {name, size} of entries) {
    const entry = archive && new fflate.ZipPassThrough(size === null ? name + '/' : name)
    if (entry) {
      zip.add(entry)
      if (!size) entry.push(new Uint8Array(), true)
    }
    for (let offset = 0; offset < size; offset += chunk) {
      const data = await io.receive(Math.min(chunk, size - offset))
      if (entry) entry.push(data, offset + data.length === size)
      else parts.push(new Blob([data]))
      tick(data.length)
      io.send('ack')
    }
  }
  await io.expect('end')
  if (zip) zip.end()
  const blob = new Blob(parts, {type: archive ? 'application/zip' : 'application/octet-stream'})
  $('save').href = URL.createObjectURL(blob)
  $('save').download = archive ? 'szShare.zip' : summary.name
  $('save').textContent = t('save')
  $('save').hidden = false
  io.send('received')
  complete('saveHint')
}

async function connected(key) {
  const io = await phoneChannel(socket, key)
  const offer = await io.next()
  try { szProtocol.checkOffer(offer) } catch { return stop('invalid') }
  const sending = offer.mode === 'upload'
  $('cancel').hidden = false
  $('cancel').textContent = t('cancel')
  $('cancel').onclick = () => stop('cancelled')
  $('start').textContent = t(sending ? 'send' : 'receive')
  if (sending) {
    screen('upload', 'pick')
    $('choose').hidden = false
    $('choose').textContent = t('choose')
    $('choose').onclick = () => $('picker').click()
    $('picker').onchange = () => {
      const files = Array.from($('picker').files)
      $('start').hidden = $('info').hidden = !files.length
      if (files.length) {
        try { files.forEach(file => szProtocol.checkName(file.name)) } catch { return stop('invalid') }
        summary(files[0].name, files.length, files.reduce((n, f) => n + f.size, 0))
      }
    }
  } else {
    if (offer.tooLarge) return stop('large')
    screen('download', offer.archive ? 'archive' : 'stay')
    summary(offer.summary.name, offer.summary.count, offer.summary.total)
    $('start').hidden = false
  }
  $('start').onclick = () => {
    $('start').hidden = $('choose').hidden = true
    const job = sending ? upload(io, offer.chunk) : download(io, offer)
    job.catch(() => stop())
  }
}

async function init() {
  if (window.top !== window) return stop()
  screen('connecting', 'stay')
  $('network').textContent = t('network')
  const secret = location.hash.slice(1)
  history.replaceState(null, '', location.pathname)
  // A second scan may reuse this tab and change only its URL fragment.
  window.addEventListener('hashchange', () => {
    if (location.hash && finished) location.reload()
  })
  if (!/^[\w-]{43}$/.test(secret)) return stop()
  const key = Uint8Array.from(atob(secret.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  socket = new WebSocket('ws://' + location.host + '/transfer')
  const timeout = setTimeout(() => stop(), 15000)
  socket.onopen = () => connected(key).catch(() => stop()).finally(() => clearTimeout(timeout))
  socket.addEventListener('close', () => stop())
  window.addEventListener('pagehide', () => socket.close())
}
init().catch(() => stop())
