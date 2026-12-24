'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {locales, messages, translate, errorKey, systemLocale} = require('../ui/i18n')

test('use the first supported Windows language, including regional variants', () => {
  assert.equal(systemLocale(['ko']), 'ko-KR')
  assert.equal(systemLocale(['fr-FR', 'ja', 'ko-KR']), 'ja-JP')
  assert.equal(systemLocale(['zh-Hans-CN']), 'zh-CN')
  assert.equal(systemLocale(['en-GB', 'ja-JP']), 'en-US')
  assert.equal(systemLocale(['de-DE']), 'en-US')
})

test('menu and translations cover all Store locales', () => {
  const html = fs.readFileSync(require.resolve('../ui/index.html'), 'utf8')
  const options = Array.from(html.matchAll(/<option value="([^"]+)"/g), m => m[1])
  assert.deepEqual(options, locales)
  for (const [, key] of html.matchAll(/data-(?:t|label)="([^"]+)"/g)) assert.ok(messages[key], key)
  for (const [key, row] of Object.entries(messages)) {
    assert.equal(row.length, locales.length, key)
    for (const locale of locales) {
      const text = translate(locale, key)
      assert.ok(text.trim(), key)
      if (locale !== 'ko-KR') assert.doesNotMatch(text, /[가-힣]/)
      if (key === 'more') assert.match(text, /\{n\}/)
    }
  }
})

test('transfer errors map to translated keys and unknown details stay private', () => {
  assert.equal(errorKey({code: 'ENOSPC'}), 'ENOSPC')
  assert.equal(errorKey(new Error('private file path')), 'retryHint')
  assert.equal(errorKey(new Error('비공개 경로')), 'retryHint')
  for (const name of ['direct', 'protocol', 'files', 'signaling', 'transfer']) {
    const src = fs.readFileSync(require.resolve('../lib/' + name), 'utf8')
    for (const [, message] of src.matchAll(/'([가-힣][^'\n]+)'/g)) {
      assert.equal(translate('ko-KR', errorKey(new Error(message))), message)
    }
  }
})
