'use strict'

// Sample every half second. Forget old bursts after four seconds of inactivity.
function transferRate(initialBytes, start = performance.now()) {
  const samples = [{time: start, bytes: initialBytes}]
  return (bytes, total, time = performance.now()) => {
    samples.push({time, bytes})
    while (samples.length > 1 && time - samples[0].time > 4250) samples.shift()
    const rate = (bytes - samples[0].bytes) * 1000 / Math.max(1, time - samples[0].time)
    const seconds = rate && Math.ceil((total - bytes) / rate)
    const left = seconds > 0 ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : ''
    return {rate, left, stalled: !rate && time - start >= 4000}
  }
}

if (typeof module !== 'undefined') module.exports = transferRate
