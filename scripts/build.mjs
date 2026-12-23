import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, existsSync, statSync, createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {registerHooks} from 'node:module'
import {downloadArtifact} from '@electron/get'
import {buildSetup} from './setup.mjs'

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
const preparing = args.includes('--prepare')
const appOnly = args.includes('--app')
const storeBuild = args.includes('--store')
if (args.includes('--preview') && !storeBuild) throw Error('--preview requires --store')
if (storeBuild && args.some(a => !['--store', '--preview'].includes(a))) {
  throw Error('Use --store with optional --preview to build both architectures')
}
const selected = args.filter(a => !a.startsWith('--'))
if (selected.some(a => !arches.includes(a))) throw Error('Expected x64 or arm64')
const targets = selected.length ? selected : appOnly ? [process.arch] : arches
if (process.platform !== 'win32') throw Error('Run the Windows build on Windows')
const store = storeBuild
  ? (await import('./store.mjs')).storePackage(pkg, args.includes('--preview'))
  : null
if (pkg.dependencies.velopack !== json('.config/dotnet-tools.json').tools.vpk.version ||
    pkg.dependencies.velopack !== json('node_modules/velopack/package.json').version ||
    electronVersion !== json('node_modules/electron/package.json').version) {
  throw Error('Tool versions do not match. Restore the pinned dependencies first.')
}

const download = {
  cacheRoot: resolve('.build/electron-cache'),
  tempDirectory: resolve('.build/tmp'),
  checksums: json('node_modules/electron/checksums.json')
}
const env = {
  ...process.env, DOTNET_CLI_HOME: resolve('.build/dotnet-home'),
  TEMP: resolve('.build/tmp'), TMP: resolve('.build/tmp'),
  DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1',
  NUGET_PACKAGES: resolve('.build/nuget')
}
const dotnet = (...cmd) => execFileSync('dotnet', cmd, {stdio: 'inherit', env})
mkdirSync(env.DOTNET_CLI_HOME, {recursive: true})
mkdirSync(env.TEMP, {recursive: true})

if (preparing) {
  dotnet('tool', 'restore')
  for (const arch of targets) {
    console.log('Caching Electron', electronVersion, arch)
    await downloadArtifact({...download, version: electronVersion, artifactName: 'electron', platform: 'win32', arch})
  }
  process.exit(0)
}

// Explicitly exclude local build tools, tests, project metadata and other native binaries.
function include(path, arch) {
  if (store && path.startsWith('/node_modules')) return false
  if (['', '/', '/package.json', '/main.js', '/preload.js', '/node_modules', '/node_modules/@neon-rs'].includes(path)) return true
  if (/^\/(ui|lib)(\/|$)/.test(path)) return true
  if (path.endsWith('.node')) return path === '/node_modules/velopack/lib/native/velopack_nodeffi_win_' + arch + '_msvc.node'
  return /^\/node_modules\/(velopack|@neon-rs\/load)(\/|$)/.test(path)
}

for (const arch of targets) {
  const channel = 'win-' + arch
  const [directory] = await packager({
    dir: '.', out: store ? 'dist/store' : 'dist', name: 'szShare', icon, appVersion: version,
    sanitizePackageJson: store ? [defaultSanitizePackageJson, store.sanitize] : undefined,
    platform: 'win32', arch, electronVersion, download,
    prune: false, ignore: path => !include(path, arch),
    tmpdir: resolve('.build/tmp'), overwrite: true
  })
  if (store) {
    store.pack(arch, directory)
    continue
  }
  const native = resolve(directory, 'resources/app.asar.unpacked/node_modules/velopack/lib/native/velopack_nodeffi_win_' + arch + '_msvc.node')
  if (!existsSync(native)) throw Error('Missing native module for ' + arch)
  if (appOnly) continue

  const output = resolve('Releases', version, channel)
  mkdirSync(output, {recursive: true})
  dotnet('tool', 'run', 'vpk', '--', 'pack', '--skip-updates', '--yes',
    '--packId', 'szShare', '--packTitle', 'szShare', '--packAuthors', pkg.author, '--packVersion', version,
    '--packDir', directory, '--mainExe', 'szShare.exe', '--icon', icon,
    '--runtime', channel, '--channel', channel, '--outputDir', output, '--noPortable')

  const feed = json(resolve(output, 'releases.' + channel + '.json'))
  const full = feed.Assets.find(a => a.Type === 'Full' && a.Version === version && a.PackageId === 'szShare')
  if (!full) throw Error('Update package missing from release feed')
  const path = resolve(output, full.FileName)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  if (statSync(path).size !== full.Size || hash.digest('hex') !== full.SHA256.toLowerCase()) {
    throw Error('Update package does not match its feed')
  }
  console.log('Verified', full.FileName)
}

if (store) store.bundle()
else if (!appOnly && arches.every(arch => targets.includes(arch))) await buildSetup(version, icon)
