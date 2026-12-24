'use strict'

const webFiles = (() => {
  const {MAX_ENTRIES, MAX_INDEX, CHUNK, inspect} = szProtocol
  const {error, utf8} = wire
  const memoryLimit = 256 * 1024 ** 2

  function collect(items) {
    const sources = [], entries = [], folders = new Set()
    let length = 2
    function add(name, file) {
      const entry = {name, size: file ? file.size : null}
      length += utf8(JSON.stringify(entry)).length + (entries.length ? 1 : 0)
      if (length > MAX_INDEX || entries.length >= MAX_ENTRIES) throw error('tooLarge')
      entries.push(entry)
      sources.push(file)
    }
    for (const item of items) {
      const name = item.path || item.webkitRelativePath || item.name
      const file = item.path ? item.file : item
      const parts = name.split('/')
      let folder = ''
      for (const part of parts.slice(0, file ? -1 : parts.length)) {
        folder = folder ? folder + '/' + part : part
        if (!folders.has(folder)) { folders.add(folder); add(folder, null) }
      }
      if (file) add(name, file)
    }
    const bundle = inspect(entries)
    const index = utf8(JSON.stringify(entries))
    const overhead = entries.reduce((n, e) => n + 128 + 2 * utf8(e.name).length, 22)
    const tooLarge = bundle.archive && (entries.length >= 65535 || bundle.summary.total + overhead >= 0xffffffff)
    return {...bundle, index, sources, tooLarge}
  }

  async function dropped(transfer, signal) {
    const roots = Array.from(transfer.items, item => item.webkitGetAsEntry?.()).filter(Boolean)
    if (!roots.length) return Array.from(transfer.files)
    const items = []
    async function walk(node, prefix) {
      signal.throwIfAborted()
      if (items.length >= MAX_ENTRIES) throw error('tooMany')
      const path = prefix + node.name
      if (node.isFile) {
        const file = await new Promise((resolve, reject) => node.file(resolve, reject))
        items.push({path, file})
      } else if (node.isDirectory) {
        items.push({path, file: null})
        const reader = node.createReader()
        for (;;) {
          const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
          if (!batch.length) break
          for (const child of batch) await walk(child, path + '/')
        }
      } else throw error('special')
    }
    for (const node of roots) await walk(node, '')
    return items
  }

  async function send(bundle, write, signal, tick) {
    for (const file of bundle.sources) {
      if (!file) continue
      for (let offset = 0; offset < file.size; offset += CHUNK) {
        signal.throwIfAborted()
        const bytes = new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer())
        if (bytes.length !== Math.min(CHUNK, file.size - offset)) throw error('changed')
        await write(bytes)
        tick(bytes.length)
      }
    }
  }

  function checkOutput({archive, summary, entries, tooLarge}, disk) {
    if (tooLarge || (archive && (summary.total >= 0xffffffff || (entries && (entries.length >= 65535 ||
        entries.reduce((n, e) => n + 128 + 2 * utf8(e.name).length, summary.total + 22) >= 0xffffffff))))) {
      throw error('zipLimit')
    }
    if (!disk && summary.total > memoryLimit) throw error('browserLimit')
  }
  const outputName = bundle => bundle.archive ? 'szShare.zip' : bundle.summary.name

  async function receive(bundle, handle, read, finish, signal, tick) {
    checkOutput(bundle, !!handle)
    signal.throwIfAborted()
    const stream = handle && await handle.createWritable()
    const parts = []
    let pending = [], bytes = 0
    function emit(data) {
      bytes += data.length
      if (!stream && bytes > memoryLimit) throw error('browserLimit')
      if (stream) pending.push(data)
      else parts.push(new Blob([data]))
    }
    async function flush() {
      for (const data of pending) await stream.write(data)
      pending = []
    }
    const zip = bundle.archive && new fflate.Zip((err, data) => {
      if (err) throw err
      emit(data)
    })
    try {
      for (const {name, size} of bundle.entries) {
        signal.throwIfAborted()
        const entry = zip && new fflate.ZipPassThrough(size === null ? name + '/' : name)
        if (entry) {
          zip.add(entry)
          if (!size) entry.push(new Uint8Array(), true)
          await flush()
        }
        for (let left = size; left > 0;) {
          signal.throwIfAborted()
          const n = Math.min(CHUNK, left)
          const data = await read(n)
          if (data.length !== n) throw error('badSize')
          if (entry) entry.push(data, n === left)
          else emit(data)
          await flush()
          tick(n)
          left -= n
        }
      }
      await finish()
      if (zip) { zip.end(); await flush() }
      signal.throwIfAborted()
      if (stream) await stream.close()
      else return {name: outputName(bundle), blob: new Blob(parts, {type: zip ? 'application/zip' : 'application/octet-stream'})}
    } catch (e) {
      await stream?.abort().catch(() => {})
      throw e
    }
  }

  return {collect, dropped, inspect, send, receive, outputName, checkOutput, memoryLimit}
})()
