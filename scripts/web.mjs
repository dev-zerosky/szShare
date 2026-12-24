import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:http'
import {extname, join} from 'node:path'
import {assetId, cleanOldAssets} from './web-assets.mjs'
import i18n from '../ui/i18n.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = name => readFileSync(join(root, name))
const version = JSON.parse(read('package.json')).version
const output = join(root, 'dist/web')
const scripts = [
  'ui/i18n.js', 'web/messages.js', 'lib/protocol.js', 'ui/rtc.js', 'ui/progress.js',
  'node_modules/tweetnacl/nacl-fast.min.js', 'node_modules/fflate/umd/index.js',
  'node_modules/qrcode-generator/dist/qrcode.js', 'lib/phone-channel.js',
  'web/transport.js', 'web/files.js', 'web/transfer.js', 'web/app.js'
]
const staticFiles = new Map()
for (const src of [...scripts, 'ui/style.css', 'web/web.css', 'web/icon.png', 'web/icon-192.png',
  'web/dev-zerosky-profile.webp', 'ui/send.svg', 'ui/receive.svg']) {
  const name = src.split('/').pop()
  if (staticFiles.has(name)) throw new Error('Duplicate asset ' + name)
  const data = read(src)
  staticFiles.set(name, src === 'web/app.js' ? data.toString().replaceAll('@version', version) : data)
}
staticFiles.set('licenses.txt', ['lib/QR.LICENSE.txt', 'node_modules/fflate/LICENSE', 'node_modules/tweetnacl/LICENSE']
  .map(name => name.replace('/LICENSE', '').replace('node_modules/', '') + '\n\n' + read(name)).join('\n\n'))
for (const locale of i18n.locales) {
  const suffix = locale === 'ko-KR' ? '' : '.' + locale
  staticFiles.set('privacy' + suffix + '.txt', read('PRIVACY' + suffix + '.txt'))
}
const currentId = assetId(staticFiles)
const folder = 'assets/' + currentId
const files = new Map()
for (const [name, data] of staticFiles) files.set(folder + '/' + name, data)
const tags = scripts.map(src => '<script defer src="@asset/' + src.split('/').pop() + '"></script>').join('\n  ')
const template = name => read('web/' + name).toString().replace('<!-- scripts -->', tags).replaceAll('@asset', '/szshare/' + folder)
files.set('index.html', template('index.html'))
files.set('manifest.webmanifest', template('manifest.webmanifest'))
const paths = [...files.keys()].map(name => '/szshare/' + (name === 'index.html' ? '' : name))
const revision = createHash('sha256').update(files.get('index.html')).update(files.get('manifest.webmanifest')).digest('hex')
files.set('sw.js', read('web/sw.js').toString().replace('@revision', revision).replace('/* static paths */[]', JSON.stringify(paths)))
mkdirSync(join(output, folder), {recursive: true})
for (const [name, data] of files) writeFileSync(join(output, name), data)
console.log('szShare Web ' + version + ' · dist/web · /szshare/')

if (process.argv.includes('--copy-server')) {
  const serverRoot = join(root, '..', 'szShareServer')
  const target = join(serverRoot, 'dist', 'web')
  if (statSync(serverRoot, {throwIfNoEntry: false})?.isDirectory()) {
    mkdirSync(join(target, folder), {recursive: true})
    for (const name of files.keys()) copyFileSync(join(output, name), join(target, name))
    console.log('Copied ' + files.size + ' files to ' + target)
    cleanOldAssets(target, currentId, staticFiles)
  } else {
    console.warn('Skipping server copy. Project directory not found at ' + serverRoot)
  }
}
cleanOldAssets(output, currentId, staticFiles)

if (process.argv.includes('--serve')) {
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webmanifest':'application/manifest+json',
    '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.txt':'text/plain'}
  const server = createServer((req, res) => {
    const url = req.url.split('?')[0]
    if (url === '/' || url === '/szshare') return res.writeHead(302, {Location:'/szshare/'}).end()
    const name = url === '/szshare/' ? 'index.html' : url.slice('/szshare/'.length)
    if (!['GET','HEAD'].includes(req.method) || !url.startsWith('/szshare/') || !files.has(name)) {
      return res.writeHead(404).end()
    }
    res.writeHead(200, {'Content-Type':types[extname(name)] + '; charset=utf-8', 'Cache-Control':'no-cache',
      'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY', 'Referrer-Policy':'no-referrer'})
    res.end(files.get(name))
  })
  server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port + '/szshare/'))
}
