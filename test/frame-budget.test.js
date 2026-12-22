import test from 'node:test'
import assert from 'node:assert/strict'
import { frameBudget } from '../src/frame-budget.js'

const fallback = { getExtension: () => null, isContextLost: () => false }
function frames(b, n, ms) {
  for (let i = 0; i < n; i++) {
    b.begin(ms)
    b.end()
  }
}
test('short stalls do not resize and sustained overload reduces effects first', () => {
  const b = frameBudget(fallback, true)
  frames(b, 30, 35)
  frames(b, 1, 2000)
  frames(b, 50, 35)
  assert.equal(b.postScale, 1)
  frames(b, 14, 35)
  assert.equal(b.postScale, 0.75)
  assert.equal(b.scale(1), 1.24)
  frames(b, 300, 35)
  assert.equal(b.scale(1), 1)
  assert.equal(b.scale(2), 1.44)
  frames(b, 120, 16)
  assert.equal(b.scale(2), 1.44)
  frames(b, 1500, 16)
  assert.equal(b.scale(2), 2)
})
test('touch devices retain antialiasing and reduce supersampling directly', () => {
  const b = frameBudget(fallback, false)
  frames(b, 64, 27)
  assert.equal(b.scale(3), 1.8)
})
test('GPU timing never waits, rejects disjoint samples and ignores a slow display', () => {
  let ready = false,
    invalid = false,
    queries = 0,
    reads = 0
  const b = frameBudget(
    {
      ...fallback,
      getExtension: () => ({}),
      createQuery() {
        queries++
        return {}
      },
      beginQuery() {},
      endQuery() {},
      deleteQuery() {
        queries--
      },
      QUERY_RESULT_AVAILABLE: 1,
      getQueryParameter(q, key) {
        if (key === 1) return ready
        reads++
        return 6000000
      },
      getParameter: () => invalid,
    },
    true,
  )
  frames(b, 90, 33)
  assert.equal(queries, 1)
  assert.equal(reads, 0)
  ready = invalid = true
  frames(b, 10, 33)
  assert.equal(reads, 0)
  invalid = false
  frames(b, 100, 33)
  assert.equal(b.gpuMs, 6)
  assert.equal(b.postScale, 1)
  b.dispose()
  assert.equal(queries, 0)
})
