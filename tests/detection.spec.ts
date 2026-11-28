import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ENGINE_CDN,
  ENGINE_VERSION,
  errorMessage,
  isPlantUmlSource,
  sanitizeSvg,
} from '../src/client/engine.ts'

test('detects PlantUML by its @start directive', () => {
  const diagrams = [
    '@startuml\nAlice -> Bob\n@enduml',
    '  \n@startmindmap\n* root\n@endmindmap',
    '@STARTGANTT',
    '@startjson\n{}\n@endjson',
    '@startditaa\n+---+\n@endditaa',
  ]
  for (const source of diagrams) assert.equal(isPlantUmlSource(source), true, source)
})

test('does not claim other code blocks', () => {
  const code = [
    '',
    'const value = 1',
    'hello @startuml',
    '@startx',
    '@startumlfoo',
    '@startuml2',
  ]
  for (const source of code) assert.equal(isPlantUmlSource(source), false, source)
})

test('strips scripts and inline handlers from the engine SVG', () => {
  const dirty = [
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">',
    '<script>alert(1)</script>',
    '<rect x="0" y="0" width="10" height="10" onclick=\'alert(2)\'/>',
    '</svg>',
  ].join('')
  const clean = sanitizeSvg(dirty)
  assert.doesNotMatch(clean, /<script/i)
  assert.doesNotMatch(clean, /\son[a-z]+\s*=/i)
  assert.match(clean, /<svg /)
  assert.match(clean, /<rect /)
})

test('keeps a clean SVG unchanged', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0"/></svg>'
  assert.equal(sanitizeSvg(svg), svg)
})

test('the engine version is pinned and drives the CDN URL', () => {
  assert.match(ENGINE_VERSION, /^\d+\.\d{4}\.\d+$/)
  assert.equal(ENGINE_CDN, `https://unpkg.com/@plantuml/core@${ENGINE_VERSION}`)
})

test('normalizes unknown thrown values', () => {
  assert.equal(errorMessage(new Error('boom')), 'boom')
  assert.equal(errorMessage('boom'), 'boom')
  assert.equal(errorMessage(42), '42')
})
