import { showcase, library } from './showcase.js'

export function pod(step, size) {
  const g = showcase(step)
  g.commander = true
  for (const p of g.players) {
    p.life += 19
    p.deck += 34
  }
  if (size === 2) return g
  const names = ['Liora', 'Veyr', 'Kael', 'Selene', 'Orin', 'Corvus', 'Rhea', 'Nyx']
  const rows = [
    [2, 0, 9, 9, 3, 9],
    [1, 5, 6, 6, 3, 7],
    [4, 0, 3, 8, 7, 3],
    [1, 2, 8, 8, 9, 8],
    [5, 4, 7, 7, 7, 6],
    [0, 2, 3, 3, 9, 8],
  ]
  for (let side = 2; side < size; side++) {
    const turn = (step === 6 && side === 2) || (step === 10 && side === 3)
    g.players.push({ name: names[side], life: 40 - side - (turn ? 2 : 0), deck: 83 - side, grave: 1, rfg: 0 })
    const row = rows[side - 2]
    for (const [i, a] of [...row, row[0]].entries()) {
      const [name, type, pt, tint, note] = library[a]
      g.cards.push({
        uid: 'p' + side + 'c' + i,
        art: a,
        name,
        type,
        pt,
        tint,
        note,
        side,
        zone: i === 6 ? 'grave' : 'table',
        x: i < 2 ? (i - 0.5) * 2.84 : (i - 3.5) * 2.43,
        z: i < 2 ? 1.48 : 4.24,
        tapped: i === 2 || (i === 0 && step >= 4),
        counters: i === 1 ? { [side % 3]: side } : undefined,
      })
    }
    for (let i = 0; i < side + 1; i++)
      g.cards.push({ uid: 'p' + side + 'h' + i, side, zone: 'hand', hidden: true })
  }
  if (step <= 2) g.arrows.push({ from: 'p2c0', to: size > 3 ? 'p3c1' : 'c', color: '#89bafa' })
  if (step === 6 || step === 7) g.active = 2
  if (step === 10 && size >= 4) g.active = 3
  return g
}
