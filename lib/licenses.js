'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')

const entities = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'"}
const decode = text => text.replace(/&(?:amp|lt|gt|quot|#x27);/g, entity => entities[entity])

// Read the notices shipped beside the Electron executable. The generated
// Chromium credits include Node.js and V8. Never load the HTML as a web page.
async function loadLicenses(runtime) {
  const read = file => fs.readFile(path.join(runtime, file), 'utf8')
  const entries = [{name: 'Electron', text: await read('LICENSE')}]
  for (const name of ['fflate', 'tweetnacl', 'ws']) {
    entries.push({name, text: await fs.readFile(path.join(__dirname, '../node_modules', name, 'LICENSE'), 'utf8')})
  }
  entries.push({name: 'qrcode-generator', text: await fs.readFile(path.join(__dirname, 'QR.LICENSE.txt'), 'utf8')})
  const credits = await read('LICENSES.chromium.html')
  const products = credits.matchAll(/<span class="title">([^<]+)<\/span>[\s\S]*?<pre>([\s\S]*?)<\/pre>/g)
  const start = entries.length
  for (const [, name, text] of products) entries.push({name: decode(name), text})
  if (entries.length === start) throw new Error('Missing Chromium license notices')
  return {
    names: entries.map(entry => entry.name),
    text(index) {
      if (!Number.isInteger(index) || !entries[index]) throw new Error('Unknown license')
      return index < start ? entries[index].text : decode(entries[index].text)
    }
  }
}

module.exports = {loadLicenses}
