'use strict'

const transfers = (() => {
  const {CHUNK, MAX_INDEX, EXPIRE, ORIGIN} = szProtocol
  const {error, connect, codeSession, linkSession} = wire
  function waitForInput(rtc, choice) {
    return Promise.race([choice, rtc.disconnected.then(() => { throw error('interrupted') })])
  }
  const description = ({summary, archive, tooLarge}) => ({summary, archive, tooLarge})

  async function sendCode(rtc, secret, bundle, job, claim) {
    const session = await codeSession(rtc, secret, true)
    claim()
    const tick = job.progress(bundle, true)
    await session.write(wire.lengthBytes(bundle.index.length))
    await session.write(bundle.index)
    await webFiles.send(bundle, session.write, job.signal, tick)
    await session.write(new Uint8Array())
    if (!nacl.verify(session.receipt, await rtc.read(32))) throw error('interrupted')
  }

  async function receiveCode(rtc, secret, job) {
    const session = await codeSession(rtc, secret, false)
    const n = new DataView((await session.read(4)).buffer).getUint32(0)
    if (!n || n > MAX_INDEX) throw error('badList')
    const entries = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await session.read(n)))
    const bundle = webFiles.inspect(entries)
    const handle = await waitForInput(rtc, job.approve(bundle, false))
    const result = await webFiles.receive(bundle, handle, session.read, () => session.read(0),
      job.signal, job.progress(bundle, false))
    await rtc.write(session.receipt)
    await rtc.finish()
    return result
  }

  async function sendLink(io, bundle, job, upload) {
    io.write(bundle.index)
    if (upload) {
      job.waitApproval()
      const reply = await io.next()
      if (reply !== 'accepted') throw error(reply === 'invalid' ? 'badList' : 'notAccepted')
    } else await io.expect('ready')
    await webFiles.send(bundle, async data => {
      io.write(data)
      await io.expect('ack')
    }, job.signal, job.progress(bundle, true))
    io.send('end')
    await io.expect(upload ? 'saved' : 'received')
  }

  async function receiveLink(rtc, io, bundle, handle, job, upload) {
    const tick = job.progress(bundle, false)
    io.send(upload ? 'accepted' : 'ready')
    const result = await webFiles.receive(bundle, handle, async n => {
      const data = await io.receive(n)
      io.send('ack')
      return data
    }, () => io.expect('end'), job.signal, tick)
    io.send(upload ? 'saved' : 'received')
    await io.flush()
    await rtc.finish()
    return result
  }

  async function open(text, job) {
    const {secret, phone} = wire.parse(text)
    const rtc = await connect(secret, job.signal, phone)
    try {
      if (!phone) return await receiveCode(rtc, secret, job)
      const io = await linkSession(rtc, secret, false)
      const offer = await io.next()
      szProtocol.checkOffer(offer)
      if (offer.mode === 'upload') {
        const bundle = await waitForInput(rtc, job.choose())
        if (bundle.entries.length > 1000 || bundle.index.length > CHUNK || bundle.entries.some(e => e.size === null)) {
          throw error('linkLimit')
        }
        return await sendLink(io, bundle, job, true)
      }
      // Only the checked summary is available for display until the full list arrives.
      const handle = await waitForInput(rtc, job.approve(description(offer), false))
      io.send('download')
      const bundle = webFiles.inspect(await io.next(), offer)
      return await receiveLink(rtc, io, bundle, handle, job, false)
    } finally { rtc.close() }
  }

  async function hostLink(rtc, key, bundle, job, claim, expires) {
    const io = await linkSession(rtc, key, true)
    if (bundle) {
      io.send({mode: 'download', ...description(bundle), chunk: CHUNK})
      await io.expect('download')
      claim()
      return sendLink(io, bundle, job, false)
    }
    io.send({mode: 'upload', chunk: CHUNK})
    const entries = await io.next()
    if (!Array.isArray(entries) || entries.length > 1000 || entries.some(e => e.size === null || /[\/\\]/.test(e.name))) {
      throw error('badList')
    }
    const incoming = webFiles.inspect(entries)
    const deadline = Math.min(Date.now() + 30000, expires)
    let handle
    try {
      handle = await waitForInput(rtc, job.approve(incoming, true, deadline))
      if (Date.now() >= deadline) throw error('requestExpired')
    } catch (e) {
      if (e.code !== 'interrupted') {
        io.send('declined')
        await io.flush()
        await rtc.finish()
      }
      throw e
    }
    claim()
    return receiveLink(rtc, io, incoming, handle, job, true)
  }

  // A code and its optional QR link use independent v1 rooms. Only the first
  // authenticated claimant may start reading files; the other room is revoked.
  async function share(bundle, job) {
    const result = Promise.withResolvers()
    const rooms = new Map()
    let claimed = false
    const expires = Date.now() + EXPIRE
    const expiry = setTimeout(() => result.reject(error('expired')), EXPIRE)
    const cancel = () => result.reject(job.signal.reason)
    job.signal.throwIfAborted()
    job.signal.addEventListener('abort', cancel, {once: true})
    function end(phone) {
      rooms.get(phone)?.abort()
      rooms.delete(phone)
    }
    async function listen(phone) {
      if (claimed || rooms.has(phone) || job.signal.aborted) return
      const controller = new AbortController()
      rooms.set(phone, controller)
      const signal = controller.signal
      const secret = wire.random(phone ? 32 : 30)
      const text = (phone ? ORIGIN + '/szshare#' : 'SZ2-') + wire.encode(secret)
      let rtc
      const claim = () => {
        signal.throwIfAborted()
        if (claimed || Date.now() >= expires) throw error('expired')
        claimed = true
        clearTimeout(expiry)
        end(!phone)
      }
      try {
        rtc = await connect(secret, signal, phone, () => job.ready(text, phone, expires))
        const output = phone ? await hostLink(rtc, secret, bundle, job, claim, expires)
          : await sendCode(rtc, secret, bundle, job, claim)
        result.resolve(output)
      } catch (e) {
        if (signal.aborted) return
        if (phone && bundle && !claimed) {
          end(phone)
          job.linkFailed(e)
        } else result.reject(e)
      } finally { rtc?.close() }
    }
    job.createLink = () => listen(true)
    job.endLink = () => end(true)
    listen(!bundle)
    try { return await result.promise }
    finally {
      clearTimeout(expiry)
      job.signal.removeEventListener('abort', cancel)
      end(false)
      end(true)
    }
  }
  return {open, share}
})()
