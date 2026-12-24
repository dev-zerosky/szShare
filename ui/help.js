'use strict'

const guide = $('guide')
const notices = $('notices')
let names = [], lastFocus, reading = 0

$('minimize').onclick = () => api.windowControl('minimize')
$('maximize').onclick = () => api.windowControl('maximize')
$('closeWindow').onclick = () => api.windowControl('close')
api.onMaximized(maximized => {
  const button = $('maximize')
  button.dataset.label = maximized ? 'restore' : 'maximize'
  button.title = t(button.dataset.label)
  button.setAttribute('aria-label', button.title)
})

function showNotices(open) {
  $('topics').hidden = $('viewLicenses').hidden = open
  notices.hidden = !open
  const heading = $('guideTitle')
  heading.dataset.t = open ? 'licenses' : 'help'
  heading.textContent = t(heading.dataset.t)
  if (!open) {
    reading++
    names = []
    $('components').replaceChildren()
    $('licenseText').textContent = ''
    api.licenses(null)
    $('viewLicenses').focus()
  }
}

function toggleHelp() {
  if (!$('supportPage').hidden) {
    toggleSupport()
    if (!guide.hidden) return
  }
  const open = guide.hidden
  if (open) lastFocus = document.activeElement
  if (!notices.hidden) showNotices(false)
  $('transferPage').hidden = open
  guide.hidden = !open
  updateNavigation()
  $('helpButton').setAttribute('aria-expanded', String(open))
  if (open) $('guideTitle').focus()
  else if (lastFocus?.getClientRects().length && lastFocus !== document.body) lastFocus.focus()
  else $('helpButton').focus()
}

$('helpButton').onclick = toggleHelp
window.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || event.repeat) return
  if (event.key === 'F1') {
    event.preventDefault()
    toggleHelp()
  }
})

function licenseStatus(key) {
  $('componentName').dataset.t = key
  $('componentName').textContent = t(key)
}

async function readNotice() {
  const request = ++reading
  const list = $('components')
  const text = $('licenseText')
  text.textContent = ''
  if (list.selectedIndex === -1) {
    licenseStatus('noComponent')
    return
  }
  const index = Number(list.value)
  delete $('componentName').dataset.t
  $('componentName').textContent = names[index]
  try {
    const content = await api.licenses(index)
    if (request === reading) {
      text.textContent = content
      text.scrollTop = 0
    }
  } catch {
    if (request === reading) text.textContent = t('licenseFailed')
  }
}

function filterNotices() {
  if (!names.length) return
  const query = $('findLicense').value.trim().toLowerCase()
  const list = $('components')
  const options = []
  names.forEach((name, index) => {
    if (name.toLowerCase().includes(query)) options.push(new Option(name, index))
  })
  list.replaceChildren(...options)
  list.selectedIndex = options.length ? 0 : -1
  list.scrollTop = 0
  readNotice()
}

$('components').onchange = readNotice
$('findLicense').oninput = filterNotices
$('viewLicenses').onclick = async () => {
  showNotices(true)
  $('findLicense').value = ''
  $('findLicense').focus()
  licenseStatus('loadingLicenses')
  const request = ++reading
  try {
    const result = await api.licenses()
    if (request !== reading) return
    names = result
    filterNotices()
  } catch {
    if (request === reading) licenseStatus('licenseFailed')
  }
}
