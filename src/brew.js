import {
  count,
  copies,
  key,
  allCards,
  sections,
  shuffle,
  checkDeck,
  summarize,
  simulate,
  odds,
  differences,
  addPackage,
} from './commander.js'
import { parseDeckText, serializeDeckText } from './cod.js'

export function node(tag, text = '', cls = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
export function button(label, fn, title = '') {
  const b = node('button', label, 'action')
  b.type = 'button'
  if (title) b.title = title
  b.onclick = fn
  return b
}
function field(value, placeholder, tag = 'input') {
  const e = node(tag)
  e.placeholder = placeholder
  e.setAttribute('aria-label', placeholder)
  e.value = value || ''
  return e
}
function select(pairs, label) {
  const s = node('select')
  s.setAttribute('aria-label', label)
  for (const [v, n] of pairs) s.add(new Option(n, v))
  return s
}
export function panel(title) {
  const d = document.getElementById('brewDialog'),
    body = document.getElementById('brewBody')
  document.getElementById('brewTitle').textContent = title
  body.replaceChildren()
  if (!d.open) d.showModal()
  body.scrollTop = 0
  return {
    body,
    close: () => d.close(),
    line: (s) => body.append(node('p', s)),
    heading: (s) => body.append(node('h3', s)),
    row: (...children) => {
      const r = node('div', '', 'brew-flow')
      r.append(...children)
      body.append(r)
      return r
    },
  }
}

export function createBrew({
  el,
  lib,
  current,
  load,
  save,
  meta,
  hydrate,
  thumb,
  launch,
  move,
  adjust,
  printing,
  onOpenLibrary,
}) {
  const records = () => [...lib.records.values()].sort((a, b) => b.updated - a.updated)
  const deckOptions = () =>
    records()
      .filter((r) => r.deck.main.length)
      .map((r) => [r.id, r.deck.name])
  function library() {
    const { body, row, close, line } = panel('My decks')
    const filter = field('', 'Search decks or folders')
    row(
      filter,
      button(
        'Duplicate current',
        () => {
          const d = structuredClone(current())
          d.name += ' (copy)'
          d.favorite = false
          load(lib.start(d))
          close()
        },
        'Make an editable copy of the active deck',
      ),
    )
    line('Stored on this device. Export text to keep a portable list with card tags and Considering.')
    const grid = node('div', '', 'brew-covers')
    body.append(grid)
    let confirmId = null
    function display() {
      grid.replaceChildren()
      for (const r of records().sort((a, b) => Number(!!b.deck.favorite) - Number(!!a.deck.favorite))) {
        const d = r.deck
        if (
          ![d.name, d.folder, ...d.side.map((c) => c.name)]
            .join(' ')
            .toLowerCase()
            .includes(filter.value.toLowerCase())
        )
          continue
        const tile = node('div', '', 'brew-cover')
        const cover = allCards(d).find((c) => c.name === d.bannerCard) || d.side[0] || d.main[0]
        const open = button(
          d.name,
          () => {
            load(lib.select(r))
            close()
          },
          'Load in deck editor',
        )
        if (cover) open.prepend(thumb(cover))
        tile.append(
          open,
          node(
            'small',
            (d.folder || 'Unfiled') +
              ' · ' +
              new Date(r.updated).toLocaleDateString() +
              (r === lib.active ? ' · Current' : ''),
          ),
        )
        const folder = field(d.folder, 'Folder')
        const update = () => {
          if (r === lib.active) {
            current().folder = d.folder
            current().favorite = d.favorite
          }
          lib.persist(r)
        }
        folder.onchange = () => {
          d.folder = folder.value.trim()
          update()
        }
        const bar = node('div', '', 'brew-flow')
        if (confirmId === r.id) {
          const confirmBtn = button(
            'Confirm delete',
            () => {
              const replacement = lib.remove(r)
              confirmId = null
              if (replacement) load(replacement)
              display()
            },
            'Permanently delete ' + d.name,
          )
          confirmBtn.classList.add('danger')
          bar.append(
            confirmBtn,
            button(
              'Cancel',
              () => {
                confirmId = null
                display()
              },
              'Keep ' + d.name,
            ),
          )
        } else {
          const delBtn = button(
            'Delete',
            () => {
              confirmId = r.id
              display()
            },
            'Remove ' + d.name + ' from local library',
          )
          delBtn.classList.add('danger')
          const favBtn = button(
            d.favorite ? '★' : '☆',
            () => {
              confirmId = null
              d.favorite = !d.favorite
              update()
              display()
            },
            d.favorite ? 'Remove from favorites' : 'Pin deck to top of My decks',
          )
          favBtn.setAttribute('aria-label', favBtn.title + ' · ' + d.name)
          bar.append(folder, favBtn, delBtn)
        }
        tile.append(bar)
        grid.append(tile)
      }
    }
    filter.oninput = () => {
      confirmId = null
      display()
    }
    display()
  }
  function card(zone, c) {
    const { row, line, close, body } = panel(c.name)
    const m = meta.get(key(c))
    const img = thumb(c)
    img.className = 'brew-face'
    body.append(img)
    line([m?.type, m?.manacost, m?.text].filter(Boolean).join('\n'))
    const qty = field(c.count, 'Copies'),
      tags = field(c.tags?.join(' '), 'Tags e.g. Ramp Draw')
    qty.type = 'number'
    qty.min = 1
    qty.max = 999
    row(
      qty,
      tags,
      button('Apply', () => {
        if (!qty.value || !qty.reportValidity()) return
        c.count = Number(qty.value)
        c.tags = [...new Set(tags.value.split(/[\s,#]+/).filter(Boolean))]
        save('Edit ' + c.name)
        close()
      }),
    )
    row(
      ...Object.entries(sections)
        .filter(([k]) => k !== zone)
        .map(([k, n]) =>
          button(
            'Move to ' + n,
            () => {
              move(zone, c, k, true)
              close()
            },
            'Move all copies to ' + n,
          ),
        ),
    )
    row(
      button(
        'Printing',
        () => {
          close()
          printing(zone, c)
        },
        'Choose a specific set printing or artwork',
      ),
      button(
        'Set cover',
        () => {
          current().bannerCard = c.name
          current().bannerProviderId = c.print
          save('Set deck cover')
          close()
        },
        'Use this card art as the deck cover in My decks',
      ),
      button(
        'Remove all',
        () => {
          adjust(zone, c, -c.count)
          close()
        },
        'Remove all copies from this section',
      ),
    )
    line(
      'Alt+1 / 2 adjusts copies · Alt+3 moves to Commander · Alt+4 moves to Considering · Shift+click edits a card.',
    )
  }
  function check() {
    const { line, row, close } = panel('Commander deck check')
    const issues = checkDeck(current(), meta)
    line(
      'Checks include deck size, singleton, commander pairing, color identity and available legality data. House rules are welcome.',
    )
    if (!issues.length) line('No issues found.')
    for (const issue of issues) line(issue)
    row(
      button(
        'Refresh checks',
        async (e) => {
          const trigger = e.currentTarget
          trigger.disabled = true
          await hydrate(allCards(current()).map((c) => c.name))
          if (trigger.isConnected && el('brewDialog').open) check()
        },
        'Re-fetch card metadata and re-run legality checks',
      ),
      button('Back to deck', close),
    )
  }
  function history() {
    const { line, row, heading, body, close } = panel('History & compare')
    const steps = lib.active.history
    const pick = select(
      [
        ...records()
          .filter((r) => r !== lib.active)
          .map((r) => [r.id, r.deck.name]),
        ...steps.map((r, i) => [
          String(i),
          'Before ' + r.label + ' · ' + new Date(r.at).toLocaleTimeString(),
        ]),
      ],
      'Compare with',
    )
    const output = node('div')
    function compare() {
      output.replaceChildren()
      const old = lib.records.get(pick.value)?.deck || steps[Number(pick.value)]?.deck
      if (!old) return
      const changes = differences(old, current())
      output.append(node('p', changes.join('\n') || 'Same cards, printings and tags.'))
    }
    if (pick.length) {
      line('Changes from the selected list to the current deck')
      row(pick)
      body.append(output)
      pick.onchange = compare
      compare()
    }
    heading('Recent edits')
    if (!steps.length) line('Edits to this deck will appear here.')
    for (const [i, r] of steps.entries()) {
      row(
        node('span', new Date(r.at).toLocaleString() + ' · ' + r.label),
        button(
          'Compare',
          () => {
            pick.value = String(i)
            compare()
            body.scrollTop = 0
          },
          'Show card differences against the current deck',
        ),
        button(
          'Restore previous',
          () => {
            const d = structuredClone(r.deck)
            lib.save(d, 'Restore version')
            load(d)
            close()
          },
          'Revert the deck to this snapshot (saved as a new history step)',
        ),
      )
    }
  }
  function primer() {
    const { line, row, body } = panel('Deck primer')
    line('Use # for headings, **bold** for emphasis and [[Card Name]] to link cards.')
    const input = field(current().comments, 'Game plan, combos and mulligans', 'textarea')
    const preview = node('div')
    function render() {
      preview.replaceChildren()
      for (const line of input.value.split('\n')) {
        const p = node(line.startsWith('# ') ? 'h3' : 'p')
        for (const part of line.replace(/^# /, '').split(/(\[\[.+?\]\]|\*\*.+?\*\*)/g)) {
          if (part.startsWith('[[') && part.endsWith(']]')) {
            const name = part.slice(2, -2),
              c = allCards(current()).find((x) => key(x) === name.toLowerCase()) || { name }
            p.append(
              button(
                name,
                () => {
                  const pic = thumb(c)
                  pic.className = 'brew-face'
                  p.after(pic)
                  pic.onclick = () => pic.remove()
                },
                'Click to preview card art',
              ),
            )
          } else if (part.startsWith('**')) p.append(node('strong', part.slice(2, -2)))
          else p.append(part)
        }
        preview.append(p)
      }
    }
    input.oninput = () => {
      current().comments = input.value
      lib.save(current(), 'Notes and title')
      el('deUndo').disabled = false
      el('deRedo').disabled = true
      render()
    }
    body.append(input)
    row(node('small', 'Preview'))
    body.append(preview)
    render()
  }
  function organize() {
    const { heading, line, row, body } = panel('Packages & collection')
    const shelf = lib.shelf
    heading('Reusable packages')
    line(
      'Paste cards or start with your Considering list. Adding a package tops up quantities and skips known banned and off-color cards.',
    )
    const name = field('', 'Package name')
    const list = field(
      serializeDeckText({ main: current().considering }),
      '1 Sol Ring\n1 Arcane Signet',
      'textarea',
    )
    const report = node('p')
    const parse = (input) => {
      try {
        return allCards(parseDeckText(input.value))
      } catch (e) {
        report.textContent = e.message
        return null
      }
    }
    row(
      name,
      button(
        'Save package',
        () => {
          const cards = parse(list)
          if (!cards?.length || !name.value.trim()) {
            report.textContent ||= 'Enter a package name and cards.'
            return
          }
          shelf.packages.push({ name: name.value.trim(), cards })
          lib.persist()
          organize()
        },
        'Save these cards as a reusable package',
      ),
    )
    body.append(list, report)
    for (const pack of shelf.packages) {
      row(
        node('strong', pack.name + ' · ' + count(pack.cards)),
        button(
          'Add to deck',
          async (e) => {
            e.currentTarget.disabled = true
            const d = current()
            await hydrate([...pack.cards, ...d.side].map((c) => c.name))
            if (current() !== d || !report.isConnected || !el('brewDialog').open) return
            const before = count(d.main)
            addPackage(d, pack.cards, meta)
            save('Add ' + pack.name)
            report.textContent = 'Added ' + (count(d.main) - before) + ' cards.'
          },
          'Top up main deck with this package (skips banned and off-color cards)',
        ),
        button(
          'View',
          () => {
            list.value = serializeDeckText({ main: pack.cards })
            name.value = pack.name
          },
          'Load this package into the editor above',
        ),
        button(
          'Remove',
          () => {
            shelf.packages = shelf.packages.filter((p) => p !== pack)
            lib.persist()
            organize()
          },
          'Delete this saved package',
        ),
      )
    }
    heading('Owned cards')
    line('Enter your collection as quantities and names. Matching combines printings.')
    const owned = field(serializeDeckText({ main: shelf.collection }), '4 Forest\n1 Sol Ring', 'textarea')
    body.append(owned)
    const missing = node('p')
    function show() {
      const needed = new Map()
      for (const c of [...current().main, ...current().side])
        needed.set(key(c), { name: c.name, n: (needed.get(key(c))?.n || 0) + c.count })
      for (const c of shelf.collection) if (needed.has(key(c))) needed.get(key(c)).n -= c.count
      missing.textContent =
        'Missing from collection\n' +
        ([...needed.values()]
          .filter((c) => c.n > 0)
          .map((c) => c.n + ' ' + c.name)
          .join('\n') || 'None')
    }
    row(
      button(
        'Save collection',
        () => {
          const cards = parse(owned)
          if (!cards) {
            missing.textContent = report.textContent
            return
          }
          shelf.collection = cards
          lib.persist()
          show()
        },
        'Save owned cards and recalculate missing cards below',
      ),
    )
    body.append(missing)
    show()
  }

  function analysis() {
    const { line, heading, row, body } = panel('Deck analysis')
    const cards = current().main,
      s = summarize(cards, meta)
    line(
      s.cards +
        ' main · ' +
        s.lands +
        ' lands · ' +
        s.spells +
        ' spells · ' +
        (s.value / (s.spells || 1)).toFixed(2) +
        ' average mana value without lands',
    )
    if (s.unknown) {
      line(s.unknown + ' cards missing data. Statistics are partial.')
      row(
        button(
          'Refresh analysis',
          async (e) => {
            const b = e.currentTarget
            b.disabled = true
            await hydrate(allCards(current()).map((c) => c.name))
            if (b.isConnected && el('brewDialog').open) analysis()
          },
          'Fetch missing card data and recalculate statistics',
        ),
      )
    }
    function bars(label, values) {
      heading(label)
      const max = Math.max(1, ...Object.values(values))
      for (const [name, n] of Object.entries(values)) {
        const bar = node('meter')
        bar.max = max
        bar.value = n
        row(node('span', name, 'brew-label'), bar, node('strong', String(n)))
      }
    }
    bars('Card types', s.types)
    if (Object.keys(s.roles).length) bars('Roles', s.roles)
    heading('Mana requirements and production')
    line(
      'Colored symbols in costs compared with cards that can produce each color. Conditional sources count once per color.',
    )
    if (cards.some((c) => meta.get(key(c))?.produces == null)) line('Mana source data is incomplete.')
    for (const color of 'WUBRGC') {
      const p = s.pips[color] || 0,
        n = s.sources[color] || 0
      if (p || n) row(node('strong', color), node('span', p + ' symbols · ' + n + ' sources'))
    }
    heading('Draw probability')
    const groups = [
      ['Land', 'Lands'],
      ...Object.keys(s.roles).map((t) => ['#' + t, '#' + t]),
      ...new Set(cards.map((c) => c.name)),
    ].map((x) => (typeof x === 'string' ? ['=' + x, x] : x))
    const event = select(groups, 'Draw target'),
      draws = field(7, 'Cards seen'),
      result = node('strong')
    draws.type = 'number'
    draws.min = 0
    draws.max = s.cards
    function update() {
      const v = event.value
      const n = count(
        cards.filter((c) =>
          v === 'Land'
            ? meta.get(key(c))?.maintype === 'Land'
            : v.startsWith('#')
              ? c.tags?.includes(v.slice(1))
              : c.name === v.slice(1),
        ),
      )
      result.textContent =
        (odds(s.cards, n, Number(draws.value)) * 100).toFixed(1) + '% to see at least one (' + n + ' hits)'
    }
    event.onchange = draws.oninput = update
    row(event, node('span', 'Cards seen'), draws, result)
    update()
    const run = () => {
      const bins = simulate(cards, meta)
      graph.replaceChildren()
      for (const [i, n] of bins.entries()) {
        const bar = node('meter')
        bar.max = 500
        bar.value = n
        const r = node('div', '', 'brew-flow')
        r.append(node('span', i + ' lands'), bar, node('strong', (n / 5).toFixed(1) + '%'))
        graph.append(r)
      }
    }
    const graph = node('div')
    heading('Opening lands · 500 simulated hands')
    body.append(graph)
    row(button('Run again', run, 'Run another 500 simulated opening hands'))
    run()
    heading('Tokens & emblems')
    line(
      [...summarize([...cards, ...current().side], meta).tokens].sort().join(' · ') ||
        'None in available card data.',
    )
  }
  function hands() {
    const { line, body, row } = panel('Sample hands')
    const other = select([['', 'Single deck'], ...deckOptions()], 'Second deck')
    const area = node('div')
    let samples = []
    function deal() {
      samples = [current(), lib.records.get(other.value)?.deck].filter(Boolean).map((d) => {
        const stock = shuffle(copies(d.main))
        return { d, stock, hand: stock.splice(0, 7), mulls: 0, bottom: 0 }
      })
      render()
      const hands = samples
      hydrate(hands.flatMap((s) => s.d.main.map((c) => c.name))).then(() => {
        if (area.isConnected && samples === hands) render()
      })
    }
    function render() {
      area.replaceChildren()
      for (const s of samples) {
        const cards = node('div', '', 'brew-hand'),
          bar = node('div', '', 'brew-flow')
        const stats = summarize(s.hand, meta)
        bar.append(
          node(
            'strong',
            s.d.name + ' · ' + (stats.unknown ? 'Land data incomplete' : stats.lands + ' lands'),
          ),
          button(
            'Draw',
            () => {
              if (!s.bottom && s.stock.length) s.hand.push(s.stock.shift())
              render()
            },
            s.bottom ? 'Put bottom cards back before drawing' : 'Draw the next card from the library',
          ),
          button(
            'Mulligan',
            () => {
              s.stock = shuffle(copies(s.d.main))
              s.hand = s.stock.splice(0, 7)
              s.bottom = Math.min(s.hand.length, s.mulls++)
              render()
            },
            'Shuffle hand back and draw 7 (London mulligan; first is free)',
          ),
          node('span', s.bottom ? 'Click ' + s.bottom + ' to put on bottom' : s.mulls + ' mulligans'),
        )
        for (const c of s.hand) {
          const b = button(
            c.name,
            () => {
              if (!s.bottom) return
              s.stock.push(c)
              s.hand.splice(s.hand.indexOf(c), 1)
              s.bottom--
              render()
            },
            s.bottom ? 'Put on bottom of library' : '',
          )
          b.prepend(thumb(c))
          cards.append(b)
        }
        area.append(bar, cards)
      }
    }
    line('Compare two draws, or mulligan each hand independently. First mulligan is free.')
    row(other, button('Deal again', deal, 'Shuffle and deal fresh 7-card opening hands'))
    other.onchange = deal
    body.append(area)
    deal()
  }
  function pod() {
    const { row, line, close } = panel('Practice pod')
    line(
      'Seat one uses the current deck. Choose up to seven more decks and switch seats at the table to play each hand.',
    )
    const seats = Array.from({ length: 7 }, (_, i) => {
      const label = 'Seat ' + (i + 2)
      const pick = select([['', 'Empty'], ...deckOptions()], label)
      row(node('span', label), pick)
      return pick
    })
    row(
      button(
        'Start practice',
        () => {
          const others = seats.map((s) => lib.records.get(s.value)?.deck).filter(Boolean)
          if (!current().main.length || !others.length)
            return line('Choose at least two decks with main deck cards.')
          close()
          launch([current(), ...others])
        },
        'Launch the 3D table with the selected seats',
      ),
    )
  }
  for (const [id, fn] of Object.entries({
    deLibrary: onOpenLibrary || library,
    deCheck: check,
    deOrganize: organize,
    deStats: analysis,
    deHistory: history,
    deHands: hands,
    dePod: pod,
    dePrimer: primer,
  }))
    el(id).onclick = fn
  return { card, check, pod }
}
