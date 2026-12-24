'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')

const {MAX_ENTRIES, MAX_INDEX, checkName, validate} = require('./protocol')

async function collect(paths, signal) {
  const entries = []
  const sources = []
  async function walk(src, name) {
    signal.throwIfAborted()
    if (entries.length >= MAX_ENTRIES || name.length > 4096) throw new Error('항목이 너무 많거나 경로가 너무 깁니다.')
    const stat = await fs.lstat(src)
    if (!stat.isFile() && !stat.isDirectory()) {
      throw new Error('바로 가기 링크나 특수 파일은 전송할 수 없습니다.')
    }
    entries.push({name, size: stat.isDirectory() ? null : stat.size})
    sources.push({src, mtimeMs: stat.mtimeMs, dev: stat.dev, ino: stat.ino})
    if (stat.isDirectory()) {
      for (const child of await fs.readdir(src)) {
        await walk(path.join(src, child), name + '/' + child)
      }
    }
  }
  const used = new Set()
  for (const src of new Set(paths)) {
    if (!path.isAbsolute(src)) throw new Error('잘못된 경로입니다.')
    const base = path.basename(src)
    checkName(base)
    const {name, ext} = path.parse(base)
    let root = base
    for (let n = 2; used.has(root.toLowerCase()); n++) root = name + ' (' + n + ')' + ext
    used.add(root.toLowerCase())
    await walk(src, root)
  }
  const summary = validate(entries)
  const index = Buffer.from(JSON.stringify(entries))
  if (index.length > MAX_INDEX) throw new Error('파일 목록이 너무 큽니다. 나누어 보내 주세요.')
  return {entries, index, sources, summary}
}

async function readSource({src, mtimeMs, dev, ino}, size, send, chunkSize) {
  const changed = () => new Error('전송 중 원본 파일이 변경되었습니다.')
  if ((await fs.lstat(src)).isSymbolicLink()) throw changed()
  const file = await fs.open(src, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size !== size || stat.mtimeMs !== mtimeMs ||
        stat.dev !== dev || stat.ino !== ino) throw changed()
    const buffer = Buffer.allocUnsafe(Math.min(chunkSize, size))
    for (let left = size; left > 0;) {
      const length = Math.min(left, chunkSize)
      for (let offset = 0; offset < length;) {
        const {bytesRead} = await file.read(buffer, offset, length - offset)
        if (bytesRead === 0) throw changed()
        offset += bytesRead
      }
      await send(buffer.subarray(0, length))
      left -= length
    }
    if ((await file.stat()).mtimeMs !== mtimeMs) throw changed()
  } finally {
    await file.close()
  }
}

// Entries are validated parent-first. Accumulate each subfolder once.
function folderSizes(entries) {
  const totals = new Map()
  for (let i = entries.length - 1; i >= 0; i--) {
    const {name, size} = entries[i]
    const slash = name.lastIndexOf('/')
    if (slash < 0) continue
    const parent = name.slice(0, slash).toLowerCase()
    const bytes = size ?? totals.get(name.toLowerCase()) ?? 0
    totals.set(parent, (totals.get(parent) || 0) + bytes)
  }
  return totals
}

async function checkSpace(destination, total) {
  // The selected download directory may not exist yet. Query its volume
  // without creating anything before the recipient accepts the request.
  let dir = destination
  for (;;) {
    try {
      const {bavail, bsize} = await fs.statfs(dir, {bigint: true})
      if (bavail >= 0n && bsize > 0n && bavail * bsize < BigInt(total)) {
        throw Object.assign(new Error('Insufficient space'), {code: 'ENOSPC'})
      }
      return
    } catch (error) {
      if (error.code === 'ENOSPC') throw error
      const parent = path.dirname(dir)
      // Some network drives cannot report capacity. Normal write errors
      // and cleanup still apply when an estimate is unavailable.
      if (error.code !== 'ENOENT' || parent === dir) return
      dir = parent
    }
  }
}

async function save(entries, destination, receive, chunkSize, signal) {
  await checkSpace(destination, entries.reduce((total, entry) => total + (entry.size ?? 0), 0))
  signal.throwIfAborted()
  await fs.mkdir(destination, {recursive: true})
  const dir = await fs.mkdtemp(path.join(destination, 'szShare-'))
  try {
    for (const {name, size} of entries) {
      signal.throwIfAborted()
      const target = path.join(dir, name)
      if (size === null) {
        await fs.mkdir(target)
        continue
      }
      const file = await fs.open(target, 'wx')
      try {
        for (let left = size; left > 0;) {
          signal.throwIfAborted()
          const block = await receive(Math.min(left, chunkSize))
          await file.writeFile(block)
          left -= block.length
        }
      } finally {
        await file.close()
      }
    }
    await receive(0) // Authenticated end marker, including for empty folders.
    signal.throwIfAborted()
    return dir
  } catch (error) {
    await fs.rm(dir, {recursive: true, force: true, maxRetries: 3})
    throw error
  }
}

module.exports = {MAX_INDEX, validate, collect, readSource, save, checkSpace, folderSizes}
