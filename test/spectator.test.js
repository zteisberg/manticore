import test from 'node:test'
import assert from 'node:assert/strict'
import desktop from '../app/feed.cjs'
import { Match as BrowserMatch } from '../src/web/feed.js'
import { pod } from '../src/pods.js'
import { publicTable } from '../src/sharing-state.js'
import { playSpotlights, spectatorChanges } from '../src/spectator-events.js'

function liveMatch(Match) {
  const match = new Match({ key: 'test', id: 1, client: 'standalone', join: { player_id: 1 } })
  match.player(1, { user_info: { name: 'Ann' } })
  match.player(2, { user_info: { name: 'Ben' } })
  match.snapshot({ game_started: true })
  const apply = (type, body) => match.apply({ player_id: 1, ['[Event_' + type + '.ext]']: body })
  const move = (from, to, id, props) =>
    apply('MoveCard', {
      start_player_id: 1,
      target_player_id: 1,
      start_zone: from,
      target_zone: to,
      card_id: id,
      ...props,
    })
  return { match, apply, move, view: () => publicTable(match.view()) }
}

for (const [platform, Match] of [
  ['desktop', desktop.Match],
  ['browser', BrowserMatch],
]) {
  test(platform + ' broadcasts table chat and public actions without private faces or peeks', () => {
    const { match, apply, move, view } = liveMatch(Match)
    const start = view()
    apply('DrawCards', {
      cards: [
        { id: 10, name: 'Secret draw', provider_id: 'Secret print' },
        { id: 11, name: 'Secret hand' },
      ],
    })
    move('hand', 'table', 10, { face_down: true, new_card_id: 21 })
    apply('RevealCards', {
      zone_name: 'table',
      other_player_id: 1,
      card_id: [21],
      cards: [{ id: 21, face_down: true, name: 'Secret peek' }],
    })
    apply('SetCardCounter', { zone_name: 'table', card_id: 21, counter_id: 1, counter_value: 2 })
    apply('RevealCards', { zone_name: 'deck', card_id: [0], cards: [{ name: 'Secret library' }] })
    apply('GameSay', { message: 'Any responses?' })
    const current = view()
    assert.match(JSON.stringify(match.view().log), /Secret peek/)
    assert.doesNotMatch(JSON.stringify(current), /Secret/)
    const { entries } = spectatorChanges(start, current)
    assert.deepEqual(
      entries.map((e) => e.kind),
      ['draw', 'move', 'chat'],
    )
    assert.equal(
      entries.some((e) => e.play),
      false,
    )
    assert.equal(entries.at(-1).text, 'Any responses?')
    assert.equal(entries.at(-1).who, 'Ann')
  })

  test(platform + ' keeps plays in order through resolution and skips duplicate updates and resyncs', () => {
    const { match, apply, move, view } = liveMatch(Match)
    const start = view()
    apply('DrawCards', {
      cards: [
        { id: 1, name: 'First', provider_id: 'printing' },
        { id: 2, name: 'Second' },
      ],
    })
    move('hand', 'table', 1)
    move('table', 'grave', 1)
    move('hand', 'table', 2)
    move('table', 'table', 2, { x: 4 })
    const current = view()
    const { entries, reset } = spectatorChanges(start, current)
    assert.equal(reset, false)
    const plays = entries.filter((e) => e.play)
    assert.deepEqual(
      plays.map((e) => e.play.name),
      ['First', 'Second'],
    )
    assert.equal(plays[0].play.print, 'printing')
    assert.equal(spectatorChanges(null, current).reset, true)
    assert.deepEqual(spectatorChanges(current, view()).entries, [])
    match.snapshot({
      game_started: true,
      player_list: [
        {
          properties: { player_id: 1 },
          zone_list: [{ name: 'table', card_list: [{ id: 2, name: 'Second' }] }],
        },
      ],
    })
    assert.deepEqual(spectatorChanges(current, view()).entries, [])
    for (let i = 0; i < 110; i++) apply('GameSay', { message: String(i) })
    assert.equal(view().publicLog.length, 100)
    assert.equal(view().publicLog.at(-1).text, '109')
  })
}

test('local displays only spotlight new public plays and ignore initial and repeated boards', () => {
  const before = publicTable(pod(5, 4))
  const after = publicTable(pod(6, 4))
  assert.equal(
    spectatorChanges(null, before).entries.some((e) => e.play),
    false,
  )
  assert.deepEqual(
    spectatorChanges(before, after)
      .entries.filter((e) => e.play)
      .map((e) => e.play.name),
    ['Elderwood'],
  )
  assert.deepEqual(spectatorChanges(after, after).entries, [])
  const hidden = { ...after, cards: [...after.cards, { side: 0, zone: 'table', uid: 'down', hidden: true }] }
  const { entries } = spectatorChanges(after, hidden)
  assert.equal(entries[0].text, 'played a face-down card')
  assert.equal(
    entries.some((e) => e.play),
    false,
  )
})

test('a commander entrance pauses active previews and delays new ones until the board is visible', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const active = new Set()
  const spots = playSpotlights(
    ({ play }) => {
      active.add(play.name)
      return play.name
    },
    (name) => active.delete(name),
  )
  spots.add({ play: { name: 'First' } })
  t.mock.timers.tick(2000)
  spots.setPaused(true)
  spots.add({ play: { name: 'Commander' } })
  t.mock.timers.tick(6000)
  assert.deepEqual([...active], ['First'])
  spots.setPaused(false)
  t.mock.timers.tick(2999)
  assert.deepEqual([...active], ['First', 'Commander'])
  t.mock.timers.tick(1)
  assert.deepEqual([...active], ['Commander'])
  t.mock.timers.tick(2000)
  assert.equal(active.size, 0)
})

test('each play gets five seconds with three visible at once and cancellable overflow', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const active = new Set()
  const spots = playSpotlights(
    ({ play }) => {
      active.add(play.name)
      return play.name
    },
    (name) => active.delete(name),
  )
  const play = (name) => spots.add({ play: { name } })
  spots.add({ play: { name: 'Secret', peeked: true } })
  play('A')
  t.mock.timers.tick(1000)
  for (const name of ['B', 'C', 'D']) play(name)
  t.mock.timers.tick(3999)
  assert.deepEqual([...active], ['A', 'B', 'C'])
  t.mock.timers.tick(1)
  assert.deepEqual([...active], ['B', 'C', 'D'])
  t.mock.timers.tick(1000)
  assert.deepEqual([...active], ['D'])
  t.mock.timers.tick(4000)
  assert.equal(active.size, 0)
  for (const name of ['E', 'F', 'G', 'H']) play(name)
  spots.clear()
  assert.equal(active.size, 0)
  t.mock.timers.tick(5000)
  assert.equal(active.size, 0)
})
