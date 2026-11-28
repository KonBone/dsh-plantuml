import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, inject, name } from '../src/index.ts'

test('exports the Loader row face', () => {
  assert.equal(name, 'plantuml')
  assert.deepEqual(inject, [])
  assert.equal(typeof apply, 'function')
})

test('the Host half stays inert', () => {
  assert.equal(apply(), undefined)
})
