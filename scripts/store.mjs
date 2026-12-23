import {execFileSync} from 'node:child_process'
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import i18n from '../ui/i18n.js'

const previewIdentity = {
  Name: 'szShare.LocalPreview', Publisher: 'CN=szSharePreview', PublisherDisplayName: 'szShare Preview'
}

function readIdentity() {
  const file = resolve('store.identity.json')
  if (!existsSync(file)) {
    throw Error('Missing store.identity.json. Use the Product identity values from Partner Center or run npm run package:store -- --preview.')
  }
  const identity = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  for (const key of Object.keys(previewIdentity)) {
    if (typeof identity[key] !== 'string' || !identity[key].trim() || identity[key] === previewIdentity[key]) {
      throw Error('Set the Partner Center value for ' + key)
    }
  }
  if (!/^[a-zA-Z0-9.-]{3,50}$/.test(identity.Name) || !identity.Publisher.startsWith('CN=')) {
    throw Error('Check the Partner Center Name and Publisher fields')
  }
  return identity
}

function sdkTool() {
  const bin = resolve(process.env['ProgramFiles(x86)'], 'Windows Kits/10/bin')
  const versions = readdirSync(bin).filter(v => /^10\.0\.\d+\.\d+$/.test(v))
    .sort((a, b) => b.localeCompare(a, 'en', {numeric: true}))
  for (const version of versions) {
    for (const arch of [process.arch, 'x64', 'x86']) {
      const tool = join(bin, version, arch, 'makeappx.exe')
      if (existsSync(tool)) return tool
    }
  }
  throw Error('MakeAppx.exe not found. Install the Windows 10 or 11 SDK.')
}

function logos(directory) {
  mkdirSync(join(directory, 'Assets'), {recursive: true})
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Drawing
    $source = [Drawing.Image]::FromFile($env:SZSHARE_ICON)
    foreach ($size in 44, 50, 150) {
      $image = [Drawing.Bitmap]::new($size, $size)
      $g = [Drawing.Graphics]::FromImage($image)
      $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.DrawImage($source, 0, 0, $size, $size)
      $image.Save((Join-Path $PWD "Assets/Logo$size.png"), [Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose()
      $image.Dispose()
    }
    $source.Dispose()
  `], {cwd: directory, windowsHide: true, env: {...process.env, SZSHARE_ICON: resolve('ui/icon.png')}})
}

function xml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function storeVersion(appVersion) {
  // The Store requires a positive major number and reserves the last field.
  if (!/^[1-9]\d*(?:\.(?:0|[1-9]\d*)){2}$/.test(appVersion) ||
      appVersion.split('.').some(part => Number(part) > 65535)) {
    throw Error('Store builds require a stable major.minor.patch version with major >= 1 and each part <= 65535')
  }
  return appVersion + '.0'
}

export function storePackage(pkg, preview) {
  const version = storeVersion(pkg.version)
  const identity = preview ? previewIdentity : readIdentity()
  const tool = sdkTool()
  const display = xml(identity.DisplayName || pkg.productName)
  const output = resolve('dist/store', preview ? 'preview' : 'submission', version)
  const packages = join(output, 'packages')
  mkdirSync(packages, {recursive: true})
  if (preview) console.warn('LOCAL PREVIEW ONLY: temporary identity. Do not submit to Partner Center.')
  const make = (...args) => execFileSync(tool, args, {windowsHide: true, stdio: 'inherit'})
  return {
    sanitize(metadata) {
      delete metadata.dependencies
      metadata.distribution = 'ms-store'
      return metadata
    },
    pack(arch, directory) {
      logos(directory)
      const manifest = `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${xml(identity.Name)}" Publisher="${xml(identity.Publisher)}" Version="${version}" ProcessorArchitecture="${arch}" />
  <Properties>
    <DisplayName>${display}</DisplayName>
    <PublisherDisplayName>${xml(identity.PublisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\Logo50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    ${i18n.locales.map(locale => `<Resource Language="${locale}" />`).join('\n    ')}
  </Resources>
  <Applications>
    <Application Id="szShare" Executable="szShare.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${display}" Description="${display}"
        BackgroundColor="transparent" Square44x44Logo="Assets\\Logo44.png" Square150x150Logo="Assets\\Logo150.png" />
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`
      writeFileSync(join(directory, 'AppxManifest.xml'), manifest)
      make('pack', '/o', '/d', directory, '/p', join(packages, 'szShare-' + arch + '.msix'))
    },
    bundle() {
      const name = preview ? 'szShare-PREVIEW-' : 'szShare-'
      const file = join(output, name + version + '.msixbundle')
      make('bundle', '/o', '/bv', version, '/d', packages, '/p', file)
      console.log('Created', file)
    }
  }
}
