import {createHash} from 'node:crypto'
import {readdirSync, readFileSync, realpathSync, rmdirSync, unlinkSync} from 'node:fs'
import {join, relative} from 'node:path'

export function assetId(files) {
  const hash = createHash('sha256')
  for (const [name, data] of files) hash.update(name).update(data)
  return hash.digest('hex').slice(0, 16)
}

export function cleanOldAssets(output, currentId, files) {
  const assets = join(output, 'assets')
  if (relative(assets, realpathSync(assets))) throw Error('Unexpected web assets path: ' + assets)
  // Earlier builds used a PNG in the same position in the asset list.
  const names = [...files.keys()].flatMap(name =>
    name === 'dev-zerosky-profile.webp' ? [name, 'dev-zerosky-profile.png'] : [name])
  for (const entry of readdirSync(assets, {withFileTypes: true})) {
    if (!entry.isDirectory() || !/^[a-f0-9]{16}$/.test(entry.name) || entry.name === currentId) continue
    const dir = join(assets, entry.name)
    const entries = readdirSync(dir, {withFileTypes: true})
    const regular = new Set(entries.filter(item => item.isFile()).map(item => item.name))
    const old = names.filter(name => regular.has(name))
    // Verify the generated files before deleting any. Leave unrelated files intact.
    if (!old.includes('app.js') || assetId(old.map(name => [name, readFileSync(join(dir, name))])) !== entry.name) continue
    for (const name of old) unlinkSync(join(dir, name))
    if (entries.length === old.length) rmdirSync(dir)
    console.log('Removed old web assets: ' + dir)
  }
}
