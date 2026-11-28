import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { COPY, LABEL_NS } from '../src/client/locales/index.ts'

const LOCALES = ['en', 'zh', 'ru'] as const

test('the namespace is stable', () => {
  assert.equal(LABEL_NS, 'plantuml')
})

test('every built-in locale ships a dictionary', () => {
  assert.deepEqual(Object.keys(COPY).sort(), [...LOCALES].sort())
})

test('all dictionaries share the same keys and no empty value', () => {
  const reference = Object.keys(COPY.en).sort()
  for (const locale of LOCALES) {
    const dictionary = COPY[locale] as Record<string, string>
    assert.deepEqual(Object.keys(dictionary).sort(), reference, locale)
    for (const [key, value] of Object.entries(dictionary)) {
      assert.equal(typeof value, 'string', `${locale}.${key}`)
      assert.notEqual(value.trim(), '', `${locale}.${key}`)
    }
  }
})

test('Plugin Manager metadata exists in every locale file', () => {
  for (const locale of LOCALES) {
    const file = new URL(`../locale/${locale}.json`, import.meta.url)
    const document = JSON.parse(readFileSync(file, 'utf8')) as {
      meta?: { title?: unknown, description?: unknown }
    }
    assert.equal(typeof document.meta?.title, 'string', locale)
    assert.equal(typeof document.meta?.description, 'string', locale)
    assert.notEqual(String(document.meta?.title).trim(), '', locale)
    assert.notEqual(String(document.meta?.description).trim(), '', locale)
  }
})
