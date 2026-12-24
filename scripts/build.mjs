import {mkdirSync, readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {registerHooks} from 'node:module'
import {downloadArtifact} from '@electron/get'
import {storePackage} from './store.mjs'

// Packager 20 imports plist's former default export even on Windows.
// Limit the compatibility shim to Electron tooling during its initial load.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'plist' && context.parentURL?.includes('/node_modules/@electron/')) {
      return {url: new URL('./plist-compat.mjs', import.meta.url).href, shortCircuit: true}
    }
    return nextResolve(specifier, context)
  }
})
const {packager, defaultSanitizePackageJson} = await import('@electron/packager')
hooks.deregister()

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const pkg = json('package.json')
const electronVersion = pkg.devDependencies.electron
const version = pkg.version
const icon = resolve('ui/icon.ico')
const arches = ['x64', 'arm64']
const args = process.argv.slice(2)
const preparing = args.length === 1 && args[0] === '--prepare'
if (!preparing && (args[0] !== '--store' || args.slice(1).some(arg => arg !== '--preview'))) {
  throw Error('Use --prepare or --store with optional --preview')
}
if (process.platform !== 'win32') throw Error('Run the Windows build on Windows')
if (electronVersion !== json('node_modules/electron/package.json').version) {
  throw Error('Electron version does not match. Restore the pinned dependencies first.')
}

const download = {
  cacheRoot: resolve('.build/electron-cache'),
  tempDirectory: resolve('.build/tmp'),
  checksums: json('node_modules/electron/checksums.json')
}
mkdirSync(download.tempDirectory, {recursive: true})

if (preparing) {
  for (const arch of arches) {
    console.log('Caching Electron', electronVersion, arch)
    await downloadArtifact({...download, version: electronVersion, artifactName: 'electron', platform: 'win32', arch})
  }
  process.exit(0)
}

// Include only application files and the runtime dependencies used by transfers.
function include(path) {
  if (path === '/node_modules' || /^\/node_modules\/(qrcode-generator|tweetnacl|ws|fflate)(\/|$)/.test(path)) {
    return !/\/(test|experiment|esm)(\/|$)/.test(path)
  }
  if (['', '/', '/package.json', '/main.js', '/preload.js'].includes(path)) return true
  return /^\/(ui|lib)(\/|$)/.test(path)
}

const store = storePackage(pkg, args.includes('--preview'))
for (const arch of arches) {
  const [directory] = await packager({
    dir: '.', out: 'dist/store', name: 'szShare', icon, appVersion: version,
    sanitizePackageJson: [defaultSanitizePackageJson, store.sanitize],
    platform: 'win32', arch, electronVersion, download,
    prune: false, ignore: path => !include(path),
    tmpdir: download.tempDirectory, overwrite: true
  })
  store.pack(arch, directory)
}
store.bundle()
