import test from 'node:test'
import assert from 'node:assert/strict'
import { cardAnnotation, layoutAnnotation } from '../src/annotation.js'
import { Match as WebMatch } from '../src/web/feed.js'
import { Match as DesktopMatch } from '../app/feed.cjs'

const approxMeasure = (str, fontSize) => str.length * fontSize * 0.56

test('cardAnnotation extracts battlefield/command annotations and skips Demo flavor text', () => {
  assert.equal(cardAnnotation({ zone: 'table', note: '  Flying, Lifelink  ' }), 'Flying, Lifelink')
  assert.equal(cardAnnotation({ zone: 'table', hidden: true, faceDown: true, note: 'Ward 2' }), 'Ward 2')
  assert.equal(cardAnnotation({ zone: 'table', hidden: true, note: 'Hidden' }), '')
  assert.equal(cardAnnotation({ zone: 'stack', note: 'Commander tax +2' }), 'Commander tax +2')
  assert.equal(cardAnnotation({ zone: 'stack', hidden: true, note: 'Hidden' }), '')
  assert.equal(cardAnnotation({ zone: 'hand', note: 'In hand' }), '')
  assert.equal(cardAnnotation({ zone: 'grave', note: 'In grave' }), '')
  assert.equal(cardAnnotation({ zone: 'table', art: 0, note: 'A watchful spirit of the first grove.' }), '')
  assert.equal(cardAnnotation({ zone: 'table', note: '   \n  ' }), '')
  assert.equal(cardAnnotation({ zone: 'table', note: 'Line 1\r\n  Line 2  \r\n' }), 'Line 1\nLine 2')
})

test('layoutAnnotation fits short notes on a single compact pill and stays within card width', () => {
  const res = layoutAnnotation('Copy', approxMeasure)
  assert.ok(res)
  assert.deepEqual(res.lines, ['Copy'])
  assert.equal(res.fontSize, 92)
  assert.ok(res.canvasW >= 144 && res.canvasW < 512)
  assert.ok(res.worldW < 1.5)
  assert.ok(res.worldH > 0.25 && res.worldH < 0.45)
})

test('layoutAnnotation wraps medium notes onto multiple lines with smaller tiers', () => {
  const medium = layoutAnnotation('Copy of Sol Ring', approxMeasure)
  assert.ok(medium)
  assert.equal(medium.lines.length, 2)
  assert.equal(medium.fontSize, 72)
  assert.ok(medium.canvasW <= 512)
  assert.ok(medium.worldW <= 1.5)

  const longer = layoutAnnotation('Exiled with Dauthi Voidwalker', approxMeasure)
  assert.ok(longer)
  assert.ok(longer.lines.length >= 2 && longer.lines.length <= 3)
  assert.equal(longer.fontSize, 58)
  assert.ok(longer.worldH < 0.8)
})

test('layoutAnnotation breaks overly long single tokens and truncates overflowing paragraphs with ellipsis', () => {
  const longWord = layoutAnnotation('Supercalifragilisticexpialidocious', approxMeasure)
  assert.ok(longWord)
  assert.ok(longWord.lines.length >= 2)
  assert.ok(longWord.lines.every((line) => approxMeasure(line, longWord.fontSize) <= 512))

  const paragraph = layoutAnnotation(
    'This is a very long text annotation that describes many triggered abilities, replacement effects, and continuous modifiers on a single permanent',
    approxMeasure,
  )
  assert.ok(paragraph)
  assert.equal(paragraph.lines.length, 4)
  assert.ok(paragraph.lines[3].endsWith('…'))
  assert.ok(paragraph.worldH < 0.8)
  assert.equal(layoutAnnotation('   ', approxMeasure), null)
  assert.deepEqual(layoutAnnotation('a\nb\nc\nd\ne and more words here', approxMeasure).lines, [
    'a',
    'b',
    'c',
    'd…',
  ])
})

for (const [platform, Match] of [
  ['desktop', DesktopMatch],
  ['web', WebMatch],
]) {
  test(`${platform} updates and clears face-down battlefield annotations without showing identity`, () => {
    const match = new Match({ key: 'standalone-1', id: 1, client: 'standalone', join: { player_id: 7 } })
    match.player(7)
    match.apply({
      player_id: 7,
      '[Event_CreateToken.ext]': {
        zone_name: 'table',
        card_id: 3,
        face_down: true,
        card_name: 'secret',
        card_provider_id: 'secret-print',
        annotation: 'Morph',
        pt: '2/2',
      },
    })
    const change = (value) =>
      match.apply({
        player_id: 7,
        '[Event_SetCardAttr.ext]': {
          zone_name: 'table',
          card_id: 3,
          attribute: 'AttrAnnotation',
          attr_value: value,
        },
      })
    const card = () => match.view().cards[0]
    assert.equal(card().hidden, true)
    assert.equal(card().pt, undefined)
    assert.equal(cardAnnotation(card()), 'Morph')
    change('Ward 2')
    assert.equal(cardAnnotation(card()), 'Ward 2')
    change('')
    assert.equal(cardAnnotation(card()), '')
    assert.doesNotMatch(JSON.stringify(match.view()), /secret/)
  })
}
