// Shared by the Electron worker and the static web client.
function commanderFields(c) {
  return {
    identity: c.color_identity?.join(''),
    legality: c.legalities?.commander,
    produces: c.produced_mana?.join('') || '',
    rarity: c.rarity || '',
    artist: c.artist || '',
  }
}

async function importDeckUrl(input, request = fetch) {
  const url = new URL(input)
  const id = /^\/decks\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1]
  const archidekt = ['archidekt.com', 'www.archidekt.com'].includes(url.hostname) && id
  const raw = ['raw.githubusercontent.com', 'gist.githubusercontent.com'].includes(url.hostname)
  if ((!archidekt && !raw) || url.protocol !== 'https:' || url.port || url.username || url.password)
    throw new Error(
      'Use a public Archidekt deck or raw GitHub text link. For Moxfield, paste the exported deck list.',
    )
  const res = await request(archidekt ? 'https://archidekt.com/api/decks/' + id + '/' : url.href, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    referrerPolicy: 'no-referrer',
  })
  if (!res.ok) throw new Error('Deck unavailable. Try pasting the exported list.')
  const decoder = new TextDecoder()
  let text = '',
    bytes = 0
  for await (const part of res.body) {
    bytes += part.byteLength
    if (bytes > 3000000) throw new Error('Deck file too large.')
    text += decoder.decode(part, { stream: true })
  }
  text += decoder.decode()
  if (raw) return text
  const data = JSON.parse(text)
  const boards = { Commander: [], Deck: [], Considering: [] }
  for (const row of data.cards) {
    const c = row.card,
      tags = row.categories || []
    const groups = data.categories.filter((g) => tags.includes(g.name))
    const dest = groups.some((g) => g.isPremier || /^commander$/i.test(g.name))
      ? 'Commander'
      : groups.length && groups.every((g) => !g.includedInDeck)
        ? 'Considering'
        : 'Deck'
    const set = c.edition?.editioncode
    boards[dest].push(
      [
        row.quantity,
        c.oracleCard.name,
        set ? '(' + set + ')' : '',
        set ? c.collectorNumber : '',
        ...tags.map((t) => '#' + t.replace(/\s+/g, '-')),
      ]
        .filter(Boolean)
        .join(' '),
    )
  }
  return [
    'About',
    'Name ' + data.name,
    ...Object.entries(boards).flatMap(([label, list]) => [label, ...list]),
  ].join('\n')
}
module.exports = { commanderFields, importDeckUrl }
