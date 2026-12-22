import test from 'node:test'
import assert from 'node:assert/strict'
import { horizon, bakeLandscape } from '../src/vertex-light.js'

test('local horizon darkens crevices and leaves exposed ridges alone', () => {
  const shade = horizon([[1 / 6, 1, 0, -1 / 6, 1, 0, 0, 1, 1 / 6, 0, 1, -1 / 6]])
  assert.equal(shade(0, 1, 0, 0, 0), 1)
  assert.equal(shade(0, 0, 0, 0, 0), 0.65)
})
test('ground reflects on downward faces and the meadow favors green', () => {
  const batch = { xyz: [0, 1, 0, 0, 1, 0], normals: [0, 1, 0, 0, -1, 0], colors: Array(6).fill(1) }
  bakeLandscape(new Map([['granite', batch]]), 'meadow')
  assert.deepEqual(batch.colors.slice(0, 3), [1, 1, 1])
  assert.ok(batch.colors[4] > batch.colors[3] && batch.colors[5] > 1)
})
