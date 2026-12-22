export const phases = [
  'Untap',
  'Upkeep',
  'Draw',
  'First main',
  'Begin combat',
  'Declare attackers',
  'Declare blockers',
  'Combat damage',
  'End combat',
  'Second main',
  'Cleanup',
]
export const library = [
  ['Dawnkeeper', 'Spirit stag', '3/4', '#6ff5d5', 'A watchful spirit of the first grove.'],
  [
    'Ancient Warden',
    'Stone guardian',
    '6/6',
    '#96ed6a',
    'Each spring a new forest takes root on its shoulders.',
  ],
  ['Tidewing', 'Sky serpent', '4/3', '#70d7ff', 'The tide follows the sweep of its wings.'],
  ['Highspire', 'Sanctuary', '', '#ffe5a5', 'A city above the clouds.'],
  ['Ash Phoenix', 'Firebird', '4/2', '#ffb75c', 'From a single ember, a second sunrise.'],
  ['Cindermaw', 'Elder dragon', '5/5', '#ff7756', 'Where it sleeps, the mountains smolder.'],
  ['Stormfall', 'Sorcery', '', '#dc8aff', 'Thunder rolls through the hollow halls.'],
  ['Caldera', 'Volcanic land', '', '#ff8358', 'Rivers of fire cut through the ancient stone.'],
  ['Elderwood', 'Forest', '', '#aeeb68', 'A thousand summers in the shade of one tree.'],
  ['Moonwell', 'Waterfall', '', '#76dbff', 'Even at noon the water reflects the stars.'],
]
function card(uid, art, side, gx, gy, extra = {}) {
  const [name, type, pt, tint, note] = library[art]
  return { uid, art, name, type, pt, tint, note, side, gx, gy, zone: 'table', ...extra }
}
export const beats = [
  'The first strike',
  'A guardian answers',
  'Clash of wings',
  'Embers scatter',
  'The turn passes',
  'A new draw',
  'The grove awakens',
  'Tidewing arrives',
  'Rally the grove',
  'A counterattack',
  'The final blow',
  'Twilight settles',
]
export function showcase(step) {
  const cards = [
    card('a', 0, 0, 3, 0, { counters: { 1: 2 } }),
    card('b', 1, 0, 6, 0),
    card('c', 2, 0, 9, 0),
    card('d', 5, 1, 3, 0, { tapped: true }),
    card('e', 4, 1, 9, 0),
    ...[8, 8, 9, 9, 3].map((v, i) => card('land' + i, v, 0, i * 3, 2, { tapped: i === 0 })),
    ...[7, 7, 6, 7, 7].map((v, i) => card('landR' + i, v, 1, i * 3, 2, { tapped: i >= 3 })),
    ...[8, 0, 2, 1, 9].map((v, i) => card('hand' + i, v, 0, 0, 0, { zone: 'hand' })),
    card('grave', 3, 0, 0, 0, { zone: 'grave' }),
    card('graveR', 6, 1, 0, 0, { zone: 'grave' }),
    ...Array.from({ length: 4 }, (_, i) => ({ uid: 'back' + i, zone: 'hand', side: 1, hidden: true })),
  ]
  const players = [
    { name: 'Liora', life: 18, deck: 43, grave: 2, rfg: 0 },
    { name: 'Veyr', life: 15, deck: 42, grave: 3, rfg: 0 },
  ]
  const at = (uid) => cards.find((c) => c.uid === uid)
  let arrows = [{ from: 'd', to: 'a', color: '#ff7045' }]
  if (step >= 1) arrows.push({ from: 'c', to: 'e', color: '#58efff' })
  if (step >= 2) {
    at('e').tapped = true
    at('d').attacking = true
    at('c').attacking = true
  }
  if (step >= 3) {
    at('d').attacking = false
    at('c').attacking = false
    at('e').zone = 'grave'
    arrows = []
    players[0].life -= 2
    players[1].grave++
    cards.splice(cards.indexOf(at('graveR')), 1)
  }
  if (step >= 4) at('land0').tapped = false
  if (step >= 5) {
    cards.push(card('new', 3, 0, 0, 0, { zone: 'hand' }))
    players[0].deck--
  }
  if (step >= 6) {
    Object.assign(at('hand0'), { zone: 'table', gx: 15, gy: 2 })
    at('a').counters[1]++
  }
  if (step >= 7) {
    Object.assign(at('hand2'), { zone: 'table', gx: 12, gy: 0 })
    at('land2').tapped = true
    at('land3').tapped = true
  }
  if (step >= 8) {
    at('a').tapped = true
    at('b').tapped = true
    at('a').attacking = true
    at('b').attacking = true
    arrows = [
      { from: 'a', to: 'd', color: '#6affdf' },
      { from: 'b', to: 'player1', color: '#6affdf' },
    ]
  }
  if (step >= 10) {
    arrows = []
    players[1].life -= 6
    at('a').attacking = false
    at('b').attacking = false
  }
  return {
    cards,
    arrows,
    players,
    active: step >= 4 ? 0 : 1,
    phase: [5, 6, 7, 8, 0, 2, 3, 3, 5, 5, 7, 10][step],
    turn: step >= 4 ? 7 : 6,
  }
}
