import { test } from 'node:test'
import assert from 'node:assert/strict'
import { costSymbols } from '../src/mana.js'

test('mana badges handle compact and braced costs without splitting multi-digit and hybrid symbols', () => {
  assert.deepEqual(costSymbols(''), [])
  assert.deepEqual(costSymbols('12WW'), ['12', 'W', 'W'])
  assert.deepEqual(costSymbols('{12}{W}{W}'), costSymbols('12WW'))
  assert.deepEqual(costSymbols('{X}{2/U}{G/P}{C}'), ['X', '2/U', 'G/P', 'C'])
  assert.deepEqual(costSymbols('2{B/R}G'), ['2', 'B/R', 'G'])
})

test('unrecognized cost notation stays readable', () => {
  for (const value of ['2(U/R)', '{1}{W} // {4}{G}', '{U', '1a']) {
    assert.deepEqual(costSymbols(value), [value])
  }
})
