'use strict'

// Run against the real native Velopack module with isolated, disposable
// package directories. No Windows installation, restart or network needed.
const {FileSource, UpdateManager} = require('velopack')
const {mkdtempSync, mkdirSync, writeFileSync, rmSync, copyFileSync} = require('node:fs')
const {resolve, join} = require('node:path')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {createUpdater} = require('../lib/updater')
const {version, dependencies} = require('../package.json')

async function verify(channel) {
  const root = mkdtempSync(resolve('.build', 'verify-'))
  const locator = {
    RootAppDir: root, CurrentBinaryDir: join(root, 'current'), PackagesDir: join(root, 'packages'),
    ManifestPath: join(root, 'current', 'sq.version'), UpdateExePath: join(root, 'Update.exe'), IsPortable: false
  }
  try {
    mkdirSync(locator.CurrentBinaryDir)
    mkdirSync(locator.PackagesDir)
    copyFileSync(resolve('.build/nuget/vpk', dependencies.velopack, 'vendor',
      'update_' + channel.slice(4) + '.exe'), locator.UpdateExePath)
    writeFileSync(locator.ManifestPath, '<package><metadata><id>szShare</id><version>0.0.2</version><channel>' +
      channel + '</channel><mainExe>szShare.exe</mainExe></metadata></package>')
    const source = new FileSource(resolve('Releases', version, channel))
    const manager = new UpdateManager(source, undefined, locator)
    const updater = createUpdater({manager, busy: () => false, notify: () => {}})
    await updater.check()
    assert.deepEqual(updater.status(), {stage: 'ready', version})
    const saved = manager.getUpdatePendingRestart()
    assert.equal(saved.Version, version)
    assert.ok(saved.FileName.includes(channel))
    console.log('Verified local Velopack update:', saved.FileName)
  } finally {
    rmSync(root, {recursive: true, force: true, maxRetries: 3})
  }
}

async function verifyRelease() {
  const setup = resolve('Releases', version, 'szShare-Setup.exe')
  const arch = execFileSync(setup, ['--verify'], {encoding: 'utf8', windowsHide: true}).trim()
  assert.ok(['x64', 'arm64'].includes(arch))
  console.log('Verified both embedded installers. Selected architecture:', arch)
  await verify('win-x64')
  await verify('win-arm64')
}

verifyRelease().catch(error => {
  console.error(error)
  process.exitCode = 1
})
