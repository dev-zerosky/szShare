'use strict'

// Optional integration test. Serve the RTC worker and synthetic bytes to a
// local browser only. No STUN or external signaling infrastructure is used.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {address} = require('../lib/transfer')
const server = http.createServer(async (req, res) => {
  if (req.url === '/result' && req.method === 'POST') {
    let result = ''
    for await (const data of req) result += data
    console.log(result)
    res.end()
    process.exitCode = result.startsWith('PASS') ? 0 : 1
    server.close()
    clearTimeout(timer)
  } else if (req.url === '/test-address') {
    res.end(address())
  } else if (req.url === '/' || req.url === '/rtc.js') {
    const js = req.url === '/rtc.js'
    res.setHeader('Content-Type', js ? 'text/javascript' : 'text/html')
    fs.createReadStream(path.join(__dirname, js ? '../ui/rtc.js' : 'rtc-smoke.html')).pipe(res)
  } else {
    res.writeHead(404).end()
  }
})
const timer = setTimeout(() => {
  console.error('RTC smoke test timed out')
  server.closeAllConnections()
  server.close()
  process.exitCode = 1
}, 30000)
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port))
