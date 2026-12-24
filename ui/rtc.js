'use strict'

// Shared by the isolated Electron WebRTC window and the standalone web app.
// Only STUN for address discovery. Never configure TURN or add trickled candidates.
function startRTC(port, iceServers = [
  {urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']}
], phone = false) {
  const pc = new RTCPeerConnection({iceServers})
  const dc = pc.createDataChannel('szShare', {negotiated: true, id: 0, ordered: true})
  dc.binaryType = 'arraybuffer'
  dc.bufferedAmountLowThreshold = 512 * 1024
  let stopped = false
  const opened = Promise.withResolvers()
  const windowSize = 128
  let wake, outstanding = 0, unacknowledged = 0
  const post = (kind, data) => port.postMessage({kind, data})
  function close() {
    if (stopped) return
    stopped = true
    post('closed')
    wake?.()
    pc.close()
  }
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed'].includes(pc.connectionState)) close()
  }
  dc.onclose = dc.onerror = close
  dc.onopen = async () => {
    const transport = pc.sctp?.transport?.iceTransport
    const direct = new Set(['host', 'srflx', 'prflx'])
    const verify = async () => {
      try {
        const pair = transport?.getSelectedCandidatePair?.()
        if (pair) {
          if (!direct.has(pair.local?.type) || !direct.has(pair.remote?.type)) close()
          return
        }
        // Browsers without getSelectedCandidatePair must still prove a direct path.
        const stats = await pc.getStats()
        const values = Array.from(stats.values())
        const id = values.find(s => s.type === 'transport' && s.selectedCandidatePairId)?.selectedCandidatePairId
        const selected = id ? stats.get(id) : values.find(s => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded')
        if (!direct.has(stats.get(selected?.localCandidateId)?.candidateType) ||
            !direct.has(stats.get(selected?.remoteCandidateId)?.candidateType)) close()
      } catch { close() }
    }
    if (transport) transport.onselectedcandidatepairchange = verify
    await verify()
    if (!stopped) opened.resolve()
  }
  dc.onmessage = ({data}) => {
    if (stopped) return
    if (data === '' && outstanding > 0) {
      outstanding--
      wake?.()
    } else if (data instanceof ArrayBuffer && data.byteLength > 0 && data.byteLength <= 16384) {
      // A peer must wait for acknowledgments before sending another window.
      if (unacknowledged >= windowSize) return close()
      unacknowledged++
      // Electron MessagePortMain needs a cloned buffer, not a transfer list.
      post('data', data)
    } else close()
  }
  dc.onbufferedamountlow = () => wake?.()

  async function describe() {
    const gathered = Promise.withResolvers()
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete') gathered.resolve()
    }
    await pc.setLocalDescription()
    if (pc.iceGatheringState === 'complete') gathered.resolve()
    const timer = setTimeout(gathered.resolve, 5000)
    await gathered.promise
    clearTimeout(timer)
    return pc.localDescription.sdp
  }

  async function write(bytes) {
    // Bound both the browser send buffer and data waiting for the remote disk.
    for (let i = 0; i < bytes.length; i += 16384) {
      while (!stopped && (dc.bufferedAmount > 1024 * 1024 || outstanding >= windowSize)) {
        await new Promise(resolve => { wake = resolve })
      }
      if (stopped) throw new Error('closed')
      dc.send(bytes.subarray(i, i + 16384))
      // Phones acknowledge complete encrypted blocks in the file protocol.
      if (!phone) outstanding++
    }
  }

  async function call(kind, data) {
    switch (kind) {
      case 'offer': return describe()
      case 'answer':
        await pc.setRemoteDescription({type: 'offer', sdp: data})
        return describe()
      case 'accept': return pc.setRemoteDescription({type: 'answer', sdp: data})
      case 'open': return opened.promise
      case 'write': return write(data)
      default: throw new Error('unsupported')
    }
  }
  port.onmessage = async event => {
    try {
      if (!event.data || stopped) return close()
      const {kind, data} = event.data
      if (kind === 'ack') {
        if (!unacknowledged) return close()
        unacknowledged--
        if (!phone) dc.send('')
        return
      }
      if (kind === 'close') return close()
      post('result', await call(kind, data))
    } catch { close() }
  }
  port.start()
}

if (typeof require === 'function') {
  require('electron').ipcRenderer.once('rtc-port', (event, mode) =>
    startRTC(event.ports[0], mode === 'loopback' || mode === 'phone-loopback' ? [] : undefined,
      mode === 'phone' || mode === 'phone-loopback'))
}
