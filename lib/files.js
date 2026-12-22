'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')

const MAX_ENTRIES = 100000
const MAX_INDEX = 16 * 1024 * 1024

// Wire paths are relative and use '/' on every platform.
function checkName(name) {
  if (!name || name.length > 255 || /[<>:"/\\|?*\x00-\x1f]|[. ]$/u.test(name) ||
      /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i.test(name)) {
    throw new Error('사용할 수 없는 파일 이름이 있습니다.')
  }
}

function validate(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES) {
    throw new Error('파일 목록이 비어 있거나 너무 큽니다.')
  }
  const seen = new Map()
  let total = 0
  let files = 0
  for (const { name, size } of entries) {
    if (typeof name !== 'string' || name.length > 4096) throw new Error('파일 경로가 잘못되었습니다.')
    const parts = name.split('/')
    parts.forEach(checkName)
    const key = name.toLowerCase()
    const parent = key.substring(0, key.lastIndexOf('/'))
    if (seen.has(key) || (parent && seen.get(parent) !== null)) {
      throw new Error('이름이 중복되거나 폴더 구조가 잘못되었습니다.')
    }
    seen.set(key, size)
    if (size === null) continue
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(total + size)) {
      throw new Error('잘못된 파일 크기입니다.')
    }
    total += size
    files++
  }
  const roots = entries.filter(item => !item.name.includes('/'))
  return { total, files, name: roots[0].name, count: roots.length }
}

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

async function save(entries, destination, receive, chunkSize, signal) {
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

module.exports = {MAX_INDEX, validate, collect, readSource, save}
