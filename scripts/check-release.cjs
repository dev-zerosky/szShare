'use strict'

const {resolve} = require('node:path')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {version} = require('../package.json')

// Verify both embedded installers and OS detection without launching installation.
const setup = resolve('Releases', version, 'szShare-Setup.exe')
const arch = execFileSync(setup, ['--verify'], {encoding: 'utf8', windowsHide: true}).trim()
assert.ok(['x64', 'arm64'].includes(arch))
console.log('Verified both embedded installers. Selected architecture:', arch)
