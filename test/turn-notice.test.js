import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canControlTurn,
  canPassTurn,
  createTurnNotice,
  notYourTurnToast,
  passTurnTitle,
  tableTransition,
  turnWaitReason,
} from '../src/turn-notice.js'
import { rotatePractice, startPractice } from '../src/practice.js'

const players = [
  { id: 12, name: 'Rin' },
  { id: 7, name: 'Veyr' },
]
const game = { key: 'a', started: true, players, active: 1, turn: 4, phase: 10 }

test('turn notices ignore snapshots, seat renumbering, pregame and table switches', () => {
  assert.equal(tableTransition(null, game), null)
  assert.equal(tableTransition(game, { ...game }), null)
  assert.equal(tableTransition(game, { ...game, active: 0, players: [players[1]] }), null)
  assert.equal(tableTransition(game, { ...game, active: 0, started: false }), null)
  assert.equal(tableTransition(game, { ...game, active: 0, key: 'b' }), null)
  assert.deepEqual(tableTransition(game, { ...game, turn: 5 }), { turn: true, cue: 'turn' })
  assert.deepEqual(tableTransition({ ...game, started: false }, game), { turn: true, cue: 'gameStart' })
})

test('Practice rotation announces a new turn even when the seat index stays zero', () => {
  const decks = players.map(({ name }) => ({ name, main: [], side: [] }))
  const practice = startPractice(decks, () => 'card')
  const prev = { ...practice }
  rotatePractice(practice)
  assert.equal(practice.players[practice.active].name, 'Veyr')
  assert.deepEqual(tableTransition(prev, practice), { turn: true, cue: 'turn' })
})

test('a simultaneous turn and phase change shows the player, then rapid phases take over immediately', (t) => {
  let reduced = false
  globalThis.window = { matchMedia: () => ({ matches: reduced }) }
  t.after(() => delete globalThis.window)
  const nodes = { small: {}, bdi: {}, span: {} }
  const animations = []
  const element = {
    querySelector: (key) => nodes[key],
    animate(frames) {
      const animation = {
        frames,
        cancel() {
          this.cancelled = true
        },
      }
      animations.push(animation)
      return animation
    },
  }
  const notice = createTurnNotice(element, () => {})
  const untap = { ...game, active: 0, phase: 0, turn: 5 }
  const change = tableTransition(game, untap)
  assert.deepEqual(change, { turn: true, cue: 'myTurn' })
  notice.show(untap, change)
  assert.equal(nodes.small.textContent, 'Turn 05 · Untap')
  assert.equal(nodes.bdi.textContent, 'Rin')
  assert.equal(nodes.span.hidden, false)
  const draw = { ...untap, phase: 2 }
  notice.show(draw, tableTransition(untap, draw))
  assert.equal(animations[0].cancelled, true)
  assert.equal(animations[1].frames[0].opacity, 1)
  assert.equal(nodes.small.textContent, 'Turn 05 · Rin')
  assert.equal(nodes.bdi.textContent, 'Draw')
  assert.equal(nodes.span.hidden, true)
  animations[0].onfinish()
  assert.equal(element.hidden, false)
  reduced = true
  notice.show(game, tableTransition(draw, game))
  assert.ok(animations[2].frames.every((frame) => !frame.transform && frame.opacity === 1))
  animations[2].onfinish()
  assert.equal(element.hidden, true)
})

test('turn control guards and off-turn messages identify whose turn it is and conceded state', () => {
  const myTurn = {
    ...game,
    active: 0,
    players: [
      { id: 12, name: 'Rin' },
      { id: 7, name: 'Veyr' },
    ],
  }
  assert.equal(canControlTurn(myTurn, true), true)
  assert.equal(canControlTurn(myTurn, false), false)
  assert.equal(canPassTurn(myTurn, true), true)
  assert.equal(canPassTurn(myTurn, false), false)
  assert.equal(passTurnTitle(myTurn, true), 'Pass turn (Ctrl+Enter)')
  assert.equal(passTurnTitle(myTurn, false), 'Pass turn (Ctrl+Enter)')

  const rivalTurn = { ...myTurn, active: 1 }
  assert.equal(canControlTurn(rivalTurn, true), false)
  assert.equal(canPassTurn(rivalTurn, true), true)
  assert.equal(passTurnTitle(rivalTurn, true), 'Pass Veyr’s turn (Ctrl+Enter)')
  assert.equal(turnWaitReason(rivalTurn), 'Veyr’s turn')
  assert.equal(notYourTurnToast(rivalTurn), 'It’s not your turn · Veyr’s turn')

  const unknownActive = { ...myTurn, active: -1 }
  assert.equal(canControlTurn(unknownActive, true), false)
  assert.equal(canPassTurn(unknownActive, true), true)
  assert.equal(passTurnTitle(unknownActive, true), 'Pass turn (Ctrl+Enter)')
  assert.equal(turnWaitReason(unknownActive), 'Not your turn')
  assert.equal(notYourTurnToast(unknownActive), 'It’s not your turn')

  const unnamedRival = {
    ...myTurn,
    active: 1,
    players: [
      { id: 12, name: 'Rin' },
      { id: 7, name: '  ' },
    ],
  }
  assert.equal(canPassTurn(unnamedRival, true), true)
  assert.equal(passTurnTitle(unnamedRival, true), 'Pass turn (Ctrl+Enter)')
  assert.equal(turnWaitReason(unnamedRival), 'Not your turn')
  assert.equal(notYourTurnToast(unnamedRival), 'It’s not your turn')

  const conceded = {
    ...myTurn,
    active: 0,
    players: [
      { id: 12, name: 'Rin', conceded: true },
      { id: 7, name: 'Veyr' },
    ],
  }
  assert.equal(canControlTurn(conceded, true), false)
  assert.equal(canPassTurn(conceded, true), false)
  assert.equal(passTurnTitle(conceded, true), 'Pass turn · You conceded')
  assert.equal(turnWaitReason(conceded), 'You conceded')
  assert.equal(notYourTurnToast(conceded), 'You have conceded')

  const concededRivalTurn = { ...conceded, active: 1 }
  assert.equal(canPassTurn(concededRivalTurn, true), false)
  assert.equal(passTurnTitle(concededRivalTurn, true), 'Pass turn · You conceded')
})
