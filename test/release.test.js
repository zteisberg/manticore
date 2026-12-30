import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkRelease, nextVersion } from '../scripts/release.mjs'

const read = (file) => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
const pkg = read('package.json')
const lock = read('package-lock.json')
const history = read('releases.json')

test('releases default to patch and reset smaller components on feature and breaking changes', () => {
  assert.equal(nextVersion('0.5.9'), '0.5.10')
  assert.equal(nextVersion('0.5.9', 'minor'), '0.6.0')
  assert.equal(nextVersion('1.5.9', 'major'), '2.0.0')
  assert.throws(() => nextVersion('0.05.9'), /Invalid version/)
  assert.throws(() => nextVersion('0.5.9', 'feature'), /Choose/)
})

test('bundled patch history matches both package files and lists every increment newest first', () => {
  checkRelease(pkg, lock, history, history[1].version)
  assert.throws(() => checkRelease(pkg, lock, history, pkg.version), /Expected one new release/)
  assert.throws(() => checkRelease(pkg, { ...lock, version: '0.0.0' }, history), /Versions must match/)
  assert.throws(() => checkRelease(pkg, lock, [history[0], ...history]), /Invalid version increment/)
})

test('release notes need readable text and a real calendar date', () => {
  for (const notes of [[], ['  '], ['Valid', null]]) {
    assert.throws(() => checkRelease(pkg, lock, [{ ...history[0], notes }]), /player-facing note/)
  }
  assert.throws(() => checkRelease(pkg, lock, [{ ...history[0], date: '2026-02-30' }]), /Invalid date/)
})
