// Deck Editor controller for Manticore (.cod open/save, text import/export, live card search, curve & preview).
import { showCost } from './mana.js'
import {
  createEmptyDeck,
  parseCod,
  serializeCod,
  parseDeckText,
  serializeDeckText,
  mergeCardEntry,
  deckCounts,
} from './cod.js'

import { createLibrary } from './deck-library.js'
import { createBrew, node, button } from './brew.js'
import { sections, key, quickSearch, allCards, eligible, checkDeck, count, identity } from './commander.js'
const TYPE_ORDER = [
  'Creature',
  'Planeswalker',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Battle',
  'Land',
  'Other',
]

export function createDeckEditor({
  el,
  toast,
  getGame,
  onPracticeDeck,
  onSubmitServerDeck,
  lib: sharedLib,
  ready: sharedReady,
  onOpenLibrary,
}) {
  let current = createEmptyDeck('Untitled Deck')
  const metaMap = new Map()
  let searchResults = []
  let searchTimer = null
  let searchSeq = 0
  let previewTarget = null
  let previewContext = null // { zoneKey, entry } when previewing a card in the deck
  let activePrintPicker = null // { zoneKey, entry, prints }
  const lib = sharedLib || createLibrary((s) => (el('deSaved').textContent = s))
  const ready = (sharedReady || lib.init()).then((d) => {
    current = d || (lib.active ? structuredClone(lib.active.deck) : createEmptyDeck())
  })
  const brew = createBrew({
    el,
    lib,
    current: () => current,
    load: loadDeckObject,
    save,
    meta: metaMap,
    hydrate: hydrateMeta,
    thumb: thumbnail,
    launch,
    move: swapCardZone,
    adjust: adjustCard,
    printing: openPrintingPicker,
    onOpenLibrary,
  })
  function launch(decks) {
    if (!current.main.length) return toast('Add cards to the main deck first')
    el('deckEditorDialog').close()
    onPracticeDeck(decks, lib.active?.id || null)
  }
  function save(label) {
    lib.save(current, label)
    renderDeckList()
    renderCurve()
    hydrateMeta(allCards(current).map((c) => c.name))
  }

  let zone = 'main'
  let gallery = true
  const collapsed = new Set()
  const panes = el('dePanes').querySelectorAll('button')
  for (const pane of panes)
    pane.onclick = () => {
      el('deBody').dataset.pane = pane.id
      for (const other of panes) other.setAttribute('aria-pressed', other === pane)
      if (pane === el('deFindPane')) el('deSearch').focus()
    }
  const rows = new WeakMap()

  // Reuse art across the search, list and inspector. Only request visible rows,
  // especially when viewing a whole deck or a land with hundreds of printings.
  const images = new Map()
  function picture(name, print = '') {
    const key = JSON.stringify([name, print])
    if (images.has(key)) return images.get(key)
    if (images.size >= 100) images.delete(images.keys().next().value)
    const request = window.trice
      .picture(name, print)
      .catch(() => null)
      .then((url) => {
        if (!url) images.delete(key)
        return url
      })
    images.set(key, request)
    return request
  }
  const visibleArt = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.isConnected) continue
      visibleArt.unobserve(target)
      const { name, print } = target.dataset
      picture(name, print).then((url) => {
        if (url && target.isConnected) target.src = url
      })
    }
  })
  function thumbnail(card, print = card.print || '') {
    const img = new Image()
    img.alt = ''
    img.dataset.name = card.name
    img.dataset.print = print
    visibleArt.observe(img)
    return img
  }
  function clearRows(container) {
    for (const img of container.querySelectorAll('img')) visibleArt.unobserve(img)
    container.replaceChildren()
  }

  function primaryGroup(name) {
    const info = metaMap.get(String(name || '').toLowerCase())
    const mt = info?.maintype || ''
    if (TYPE_ORDER.includes(mt)) return mt
    return 'Other'
  }

  const lookingUp = new Map()
  async function hydrateMeta(names) {
    const wanted = [...new Set(names.filter((n) => n && !metaMap.has(n.toLowerCase())))]
    if (!wanted.length || !window.trice?.cardMeta) return
    const fresh = wanted.filter((n) => !lookingUp.has(n))
    for (let i = 0; i < fresh.length; i += 500) {
      const batch = fresh.slice(i, i + 500)
      const request = (window.trice.deckMeta || window.trice.cardMeta)(batch)
        .then((res) => {
          for (const [name, info] of Object.entries(res || {}))
            if (info) metaMap.set(name.toLowerCase(), info)
          if (el('deckEditorDialog').open) {
            renderDeckList()
            renderCurve()
            if (previewTarget && metaMap.has(key(previewTarget))) showPreview(previewTarget, previewContext)
          }
        })
        .catch(() => {})
        .finally(() => batch.forEach((n) => lookingUp.delete(n)))
      for (const name of batch) lookingUp.set(name, request)
    }
    await Promise.all(wanted.map((n) => lookingUp.get(n)))
  }

  async function showPreview(card, ctx = null) {
    if (!card?.name) return
    previewTarget = card
    previewContext = ctx
    el('deList').querySelector('.previewing')?.classList.remove('previewing')
    if (ctx) rows.get(ctx.entry)?.classList.add('previewing')
    el('dePreviewEmpty').hidden = true
    el('dePreviewBody').hidden = false
    el('dePreviewName').textContent = card.name
    const info = metaMap.get(card.name.toLowerCase()) || card
    showCost(el('dePreviewCost'), info.manacost || '')
    el('dePreviewType').textContent = info.type || info.maintype || ''
    el('dePreviewPt').textContent = info.pt || ''
    el('dePreviewText').textContent = info.text || ''
    const printTag = card.set
      ? `${card.set}${card.collectorNumber ? ` #${card.collectorNumber}` : ''}`
      : card.print
        ? `UUID ${card.print.slice(0, 8)}…`
        : 'Default printing'
    el('dePreviewPrint').textContent = printTag
    el('deChangePrintBtn').hidden = !ctx
    const imgEl = el('dePreviewArt')
    imgEl.alt = card.name
    imgEl.removeAttribute('src')
    imgEl.classList.add('loading')

    if (!metaMap.has(card.name.toLowerCase()) && !card.type) {
      hydrateMeta([card.name])
    }
    if (window.trice?.picture) {
      try {
        const print = card.print || ''
        const url = await picture(card.name, print)
        if (previewTarget === card && print === (card.print || '') && url) {
          imgEl.src = url
          imgEl.classList.remove('loading')
        }
      } catch {}
    }
  }

  function renderCurve() {
    const bins = [0, 0, 0, 0, 0, 0, 0] // 0, 1, 2, 3, 4, 5, 6+
    for (const c of current.main) {
      const info = metaMap.get(c.name.toLowerCase())
      if (!info || info.maintype === 'Land') continue
      const cmc = Math.max(0, Math.min(6, Math.round(Number(info.cmc) || 0)))
      bins[cmc] += c.count
    }
    const max = Math.max(1, ...bins)
    const labels = ['0', '1', '2', '3', '4', '5', '6+']
    el('deCurve').replaceChildren(
      ...bins.map((n, i) => {
        const col = document.createElement('button')
        col.onclick = () => {
          zone = 'main'
          el('deFind').value = 'mv:' + i + (i === 6 ? '+' : '')
          el('deHide').checked = true
          renderDeckList()
        }
        col.className = 'curve-col'
        col.title = `Mana value ${labels[i]}: ${n} · Click to filter`
        const count = document.createElement('span')
        count.className = 'curve-n'
        count.textContent = n ? String(n) : ''
        const barWrap = document.createElement('div')
        barWrap.className = 'curve-track'
        const bar = document.createElement('i')
        bar.style.height = n ? `${Math.max(10, Math.round((n / max) * 100))}%` : '0%'
        barWrap.append(bar)
        const lbl = document.createElement('em')
        lbl.textContent = labels[i]
        col.append(count, barWrap, lbl)
        return col
      }),
    )
  }

  function adjustCard(zoneKey, entry, delta) {
    const list = current[zoneKey]
    const idx = list.indexOf(entry)
    if (idx < 0) return
    const next = entry.count + delta
    if (next <= 0) {
      list.splice(idx, 1)
      if (previewTarget === entry) showPreview(entry)
    } else entry.count = Math.min(999, next)
    save('Change quantity · ' + entry.name)
  }
  function swapCardZone(from, entry, to = from === 'main' ? 'side' : 'main', all = false) {
    if (from === to || !current[from].includes(entry)) return
    const n = all ? entry.count : 1
    mergeCardEntry(current[to], { ...entry, count: n })
    entry.count -= n
    if (!entry.count) current[from].splice(current[from].indexOf(entry), 1)
    clearPreview()
    save('Move ' + entry.name + ' to ' + sections[to])
  }
  function addCardTo(dest, card, n = 1) {
    if (!card?.name) return
    zone = dest
    mergeCardEntry(current[dest], { ...card, count: n })
    save('Add ' + card.name)
    if (query().query) renderSearchResults()
    const added = current[dest].find((c) => key(c) === key(card) && c.print === (card.print || ''))
    if (added) showPreview(added, { zoneKey: dest, entry: added })
  }
  function applyPrintingChoice(zoneKey, entry, chosen, splitOne = false) {
    const list = current[zoneKey]
    const idx = list.indexOf(entry)
    if (idx < 0) return
    const nextPrint = chosen.id || ''
    const nextSet = String(chosen.set || '').toUpperCase()
    const nextNum = String(chosen.collectorNumber || '')
    if (splitOne && entry.count > 1) {
      entry.count -= 1
      mergeCardEntry(list, {
        name: entry.name,
        count: 1,
        tags: entry.tags,
        print: nextPrint,
        set: nextSet,
        collectorNumber: nextNum,
      })
    } else {
      const qty = entry.count
      list.splice(idx, 1)
      mergeCardEntry(list, {
        name: entry.name,
        count: qty,
        tags: entry.tags,
        print: nextPrint,
        set: nextSet,
        collectorNumber: nextNum,
      })
    }
    const updated = list.find(
      (c) =>
        c.name.toLowerCase() === entry.name.toLowerCase() &&
        (c.print || '') === nextPrint &&
        (c.set || '') === nextSet &&
        (c.collectorNumber || '') === nextNum,
    )
    save('Printing · ' + entry.name)
    if (updated) showPreview(updated, { zoneKey, entry: updated })
    toast(`Set printing: ${nextSet || 'Custom'}${nextNum ? ` #${nextNum}` : ''}`)
  }

  function renderPrintingGrid() {
    const grid = el('printGrid')
    clearRows(grid)
    if (!activePrintPicker) return
    const q = el('printFilter').value.trim().toLowerCase()
    const { zoneKey, entry, prints } = activePrintPicker
    const filtered = prints.filter(
      (p) =>
        !q ||
        (p.set || '').toLowerCase().includes(q) ||
        (p.setName || '').toLowerCase().includes(q) ||
        (p.collectorNumber || '').toLowerCase().includes(q) ||
        (p.releasedAt || '').includes(q),
    )
    el('printMeta').textContent = `${filtered.length} of ${prints.length} printings`
    if (!filtered.length) {
      const p = document.createElement('p')
      p.textContent = 'No printings match your filter.'
      grid.append(p)
      return
    }
    for (const p of filtered) {
      const b = document.createElement('button')
      b.type = 'button'
      const selected = entry.print
        ? entry.print === p.id
        : entry.set &&
          entry.set === p.set?.toUpperCase() &&
          entry.collectorNumber &&
          entry.collectorNumber === p.collectorNumber
      b.className = 'print-tile' + (selected ? ' current' : '')
      const img = p.thumbUrl ? new Image() : thumbnail(p, p.id)
      img.alt = p.name
      if (p.thumbUrl) {
        img.loading = 'lazy'
        img.src = p.thumbUrl
      }
      const cap = document.createElement('span')
      cap.textContent = `${p.set || 'SET'}${p.collectorNumber ? ` #${p.collectorNumber}` : ''}`
      const sub = document.createElement('small')
      sub.textContent = p.setName
        ? `${p.setName}${p.releasedAt ? ` (${p.releasedAt.slice(0, 4)})` : ''}`
        : p.id.slice(0, 8)
      b.append(img, cap, sub)
      b.onclick = () => {
        const splitOne = entry.count > 1 && el('printSplitOne').checked
        el('printingDialog').close()
        applyPrintingChoice(zoneKey, entry, p, splitOne)
      }
      grid.append(b)
    }
  }

  async function openPrintingPicker(zoneKey, entry) {
    if (!entry?.name || !window.trice?.cardPrints) return
    activePrintPicker = { zoneKey, entry, prints: [] }
    el('printTitle').textContent = entry.name
    el('printMeta').textContent = 'Loading printings…'
    el('printFilter').value = ''
    el('printSplitWrap').hidden = entry.count <= 1
    el('printSplitOne').checked = false
    clearRows(el('printGrid'))
    const loadingMsg = document.createElement('p')
    loadingMsg.textContent = 'Fetching printings…'
    el('printGrid').append(loadingMsg)
    el('printingDialog').showModal()
    el('printFilter').focus()

    try {
      const prints = (await window.trice.cardPrints(entry.name)) || []
      if (!activePrintPicker || activePrintPicker.entry !== entry) return
      activePrintPicker.prints = prints
      renderPrintingGrid()
    } catch {
      if (activePrintPicker?.entry === entry) {
        el('printMeta').textContent = 'Could not load printings'
      }
    }
  }

  function buildCardRow(zoneKey, entry) {
    const row = document.createElement('div')
    row.className = 'de-card-row'
    rows.set(entry, row)
    row.classList.toggle('previewing', previewContext?.entry === entry)
    row.onmouseenter = () => showPreview(entry, { zoneKey, entry })
    row.onfocusin = row.onmouseenter
    const manage = () => brew.card(zoneKey, entry)
    row.oncontextmenu = (e) => {
      e.preventDefault()
      manage()
    }
    row.addEventListener(
      'click',
      (e) => {
        if (e.shiftKey || ['Stacks', 'Grid'].includes(el('deView').value)) {
          e.stopPropagation()
          manage()
        }
      },
      true,
    )
    if (['Stacks', 'Grid'].includes(el('deView').value)) {
      row.append(
        thumbnail(entry),
        button(entry.count + ' ' + entry.name, manage, 'Click to edit tags, copies, printing, or section'),
      )
      return row
    }

    const minus = document.createElement('button')
    minus.type = 'button'
    minus.className = 'de-mini'
    minus.textContent = '−'
    minus.title = 'Remove 1'
    minus.onclick = () => adjustCard(zoneKey, entry, -1)

    const qty = document.createElement('span')
    qty.className = 'de-qty'
    qty.textContent = String(entry.count)

    const plus = document.createElement('button')
    plus.type = 'button'
    plus.className = 'de-mini'
    plus.textContent = '+'
    plus.title = 'Add 1'
    plus.onclick = () => adjustCard(zoneKey, entry, 1)

    const titleBtn = document.createElement('button')
    titleBtn.type = 'button'
    titleBtn.className = 'de-name'
    titleBtn.textContent = entry.name
    titleBtn.title = entry.name + ' · Click to edit tags, copies or section'
    titleBtn.onclick = manage

    const setBtn = document.createElement('button')
    setBtn.type = 'button'
    setBtn.className = 'de-set-badge' + (entry.set || entry.print ? ' has-print' : '')
    setBtn.textContent = entry.set ? [entry.set, entry.collectorNumber].filter(Boolean).join(' ') : 'Art'
    setBtn.title = entry.set
      ? `Printing: ${entry.set}${entry.collectorNumber ? ` #${entry.collectorNumber}` : ''} · Click to change`
      : 'Choose specific printing / art'
    setBtn.onclick = () => openPrintingPicker(zoneKey, entry)

    const info = metaMap.get(entry.name.toLowerCase())
    const cost = document.createElement('span')
    cost.className = 'de-cost'
    showCost(cost, info?.manacost || '')

    const swap = document.createElement('button')
    swap.type = 'button'
    swap.className = 'de-swap'
    swap.textContent = zoneKey === 'main' ? '→ Cmd' : '→ Main'
    swap.title = zoneKey === 'main' ? 'Move 1 to Commander' : 'Move 1 to Mainboard'
    swap.onclick = () => swapCardZone(zoneKey, entry)

    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'de-mini de-del'
    del.textContent = '×'
    del.title = 'Remove all copies'
    del.onclick = () => adjustCard(zoneKey, entry, -entry.count)
    for (const control of [minus, plus, del])
      control.setAttribute('aria-label', control.title + ' · ' + entry.name)

    row.append(qty, thumbnail(entry), titleBtn, cost, setBtn, minus, plus, swap, del)
    return row
  }

  function renderDeckList() {
    const counts = deckCounts(current)
    for (const [k, id] of [
      ['main', 'Main'],
      ['side', 'Side'],
      ['considering', 'Maybe'],
    ]) {
      el('de' + id + 'Count').textContent = count(current[k])
      el('de' + id + 'Tab').setAttribute('aria-pressed', zone === k)
    }
    el('deCounts').textContent = counts.total + ' / 100'
    el('deCardsPane').textContent = sections[zone] + ' · ' + count(current[zone])
    el('deSearch').placeholder =
      zone === 'side'
        ? 'Search for a commander…'
        : zone === 'considering'
          ? 'Search candidates…'
          : 'Search or add 4 Forest…'
    const leaders = el('deLeaders')
    clearRows(leaders)
    const id = identity(current, metaMap)
    if (!current.side.length)
      leaders.append(
        button(
          'Choose commander',
          () => {
            el('deSideTab').click()
            el('deFindPane').click()
          },
          'Switch to Commander tab and search for a commander',
        ),
      )
    else {
      for (const c of current.side.slice(0, 2)) {
        const b = button(
          c.name,
          () => brew.card('side', c),
          'Edit commander card, printing, tags, or cover art',
        )
        b.prepend(thumbnail(c))
        leaders.append(b)
      }
      if (id != null) {
        const cost = node('span', '', 'de-cost')
        showCost(cost, id || 'C')
        leaders.append(cost)
      }
    }
    const issues = checkDeck(current, metaMap)
    el('deCheck').textContent = 'Deck check · ' + (issues.length || '✓')
    el('deCheck').title = issues.join('\n') || 'Commander legality check · No issues found'
    el('deUndo').disabled = !lib.active?.history.length
    el('deRedo').disabled = !lib.active?.redo.length
    el('deUndo').title = el('deUndo').disabled ? 'Nothing to undo (Ctrl+Z)' : 'Undo last deck edit (Ctrl+Z)'
    el('deRedo').title = el('deRedo').disabled ? 'Nothing to redo (Ctrl+Y)' : 'Redo deck edit (Ctrl+Y)'
    el('dePracticeBtn').disabled = !counts.main
    el('dePracticeBtn').title = counts.main
      ? 'Test this deck on the 3D practice table'
      : 'Add cards to the main deck to practice'
    const game = getGame?.()
    const canSubmitServer = Boolean(
      game?.interactive && game?.gameId != null && !game?.started && !game?.spectating,
    )
    el('deSubmitServerBtn').hidden = !canSubmitServer
    el('deSubmitServerBtn').disabled = counts.main === 0
    el('deSubmitServerBtn').title = counts.main
      ? 'Submit this deck to your active pre-game server table'
      : 'Add cards to the main deck first'

    const container = el('deList')
    clearRows(container)
    if (!query().query) renderSearchResults()
    const items = current[zone],
      view = el('deView').value,
      group = el('deGroup').value,
      sort = el('deSort').value
    const find = el('deFind').value.trim().toLowerCase()
    el('deSize').hidden = !['Grid', 'Stacks'].includes(view)
    container.dataset.view = view
    container.style.setProperty('--card-size', el('deSize').value + 'px')
    if (!items.length) {
      const empty = node('div', '', 'empty-state de-start')
      empty.append(
        node('h2', zone === 'main' ? 'Build your deck' : sections[zone]),
        node(
          'p',
          zone === 'side'
            ? 'Choose a commander or a pair. Search a name or move a card from your main deck.'
            : zone === 'main'
              ? 'Search for a card, open a .cod file or import a list.'
              : 'Try cards here without adding them to your 100.',
        ),
      )
      container.append(empty)
      return
    }
    function value(c, by) {
      const m = metaMap.get(key(c)) || {}
      return (
        {
          Name: c.name,
          Type: primaryGroup(c.name),
          Color: m.colors?.toUpperCase() || 'Colorless',
          Identity: m.identity || 'Colorless',
          'Mana value': m.cmc ?? 'Unknown',
          Rarity: m.rarity,
          Set: c.set,
          Quantity: c.count,
          None: 'Cards',
        }[by] ?? 'Unknown'
      )
    }
    const groups = new Map()
    for (const c of items
      .slice()
      .sort(
        (a, b) =>
          String(value(a, sort)).localeCompare(String(value(b, sort)), undefined, { numeric: true }) ||
          a.name.localeCompare(b.name),
      )) {
      const m = metaMap.get(key(c)) || {}
      const match = find.startsWith('mv:')
        ? m.maintype !== 'Land' && (find === 'mv:6+' ? m.cmc >= 6 : m.cmc === Number(find.slice(3)))
        : [c.name, c.set, m.type, m.text, ...(c.tags || []).map((t) => '#' + t)]
            .join(' ')
            .toLowerCase()
            .includes(find)
      if (!match && el('deHide').checked) continue
      for (const name of group === 'Tag' ? (c.tags?.length ? c.tags : ['Untagged']) : [value(c, group)]) {
        if (!groups.has(name)) groups.set(name, [])
        groups.get(name).push({ c, match })
      }
    }
    if (!groups.size) container.append(node('p', 'No matching cards. Clear the highlight to show all.'))
    for (const [name, list] of [...groups].sort(([a], [b]) =>
      group === 'Type'
        ? TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b)
        : String(a).localeCompare(String(b), undefined, { numeric: true }),
    )) {
      const section = node('details'),
        heading = node('summary', String(name), 'de-group-head'),
        cards = node('div', '', 'brew-cards')
      section.open = !collapsed.has(name)
      section.ontoggle = () => {
        if (section.isConnected) {
          if (section.open) collapsed.delete(name)
          else collapsed.add(name)
        }
      }
      heading.append(node('span', String(count(list.map((x) => x.c)))))
      for (const { c, match } of list) {
        const row = buildCardRow(zone, c)
        const problem = zone !== 'considering' && issues.find((s) => s.startsWith(c.name + ' · '))
        if (problem) {
          row.title = problem
          row.classList.add('invalid')
          const title = row.querySelector('.de-name')
          if (title) title.title = problem
        }
        row.classList.toggle('highlight', !!find && match)
        cards.append(row)
      }
      section.append(heading, cards)
      container.append(section)
    }
  }

  function query() {
    const q = quickSearch(el('deSearch').value, zone)
    const parts = [q.query]
    for (const [id, token] of [
      ['deType', 't'],
      ['deOracle', 'o'],
      ['deColors', 'c'],
      ['deIdentity', 'id'],
      ['deMana', 'mv'],
    ]) {
      const value = el(id).value.trim().replaceAll('"', '')
      if (value) parts.push(token + ':' + (value.includes(' ') ? '"' + value + '"' : value))
    }
    if (el('deLegal').checked) parts.push('legal:commander')
    const colors = identity(current, metaMap)
    if (el('deFit').checked && colors != null) parts.push('id<=' + (colors || 'c'))
    return { ...q, query: parts.join(' ').trim() }
  }
  function renderSearchResults(loading = false) {
    const box = el('deSearchResults')
    clearRows(box)
    const searching = query().query.length >= 2
    const results = searching ? searchResults : current[zone]
    el('deResultsTitle').textContent = searching
      ? 'Search results'
      : results.length
        ? 'Deck cards'
        : 'Card search'
    el('deGridBtn').setAttribute('aria-pressed', String(gallery))
    el('deListBtn').setAttribute('aria-pressed', String(!gallery))
    box.classList.toggle('gallery', gallery)
    if (loading || !results.length) {
      const p = document.createElement('div')
      p.className = 'empty-state'
      p.textContent = loading
        ? 'Searching cards…'
        : searching
          ? 'No matching cards found.'
          : window.trice.isWeb
            ? 'Enter a name or Scryfall query such as t:dragon c:r.'
            : 'Enter at least two letters of a card name or type.'
      box.append(p)
      return
    }
    const target = query()
    for (const card of results) {
      const row = document.createElement('div')
      row.className = 'de-search-row'
      const info = metaMap.get(card.name.toLowerCase()) || card
      const preview = () => showPreview(card, searching ? null : { zoneKey: zone, entry: card })
      row.onmouseenter = preview
      row.onfocusin = preview
      const infoBtn = document.createElement('button')
      infoBtn.type = 'button'
      infoBtn.className = 'de-search-main'
      infoBtn.title = searching ? `Add ${card.name} to ${sections[target.zone]}` : `Preview ${card.name}`
      infoBtn.onclick = searching ? () => addCardTo(target.zone, card, target.quantity) : preview
      const name = document.createElement('strong')
      name.textContent = card.name
      if (gallery) {
        infoBtn.append(thumbnail(card), name)
      } else {
        const sub = document.createElement('small')
        sub.textContent = [info.manacost, info.type || info.maintype].filter(Boolean).join(' · ')
        infoBtn.append(name, sub)
      }
      row.append(infoBtn)
      for (const dest of Object.keys(sections)) {
        const add = document.createElement('button')
        add.type = 'button'
        add.className = 'de-mini'
        add.textContent = { main: '+M', side: '+C', considering: '+?' }[dest]
        add.title = `Add ${card.name} to ${sections[dest]}`
        add.setAttribute('aria-label', add.title)
        add.onclick = () => addCardTo(dest, card, target.quantity)
        row.append(add)
      }
      box.append(row)
    }
  }

  for (const [id, key] of [
    ['deMainTab', 'main'],
    ['deSideTab', 'side'],
    ['deMaybeTab', 'considering'],
  ]) {
    el(id).onclick = () => {
      zone = key
      renderDeckList()
      renderSearchResults()
      if (previewContext) {
        const first = current[zone][0]
        if (first) showPreview(first, { zoneKey: zone, entry: first })
        else clearPreview()
      }
      el('deList').scrollTop = 0
    }
  }
  for (const [id, grid] of [
    ['deGridBtn', true],
    ['deListBtn', false],
  ]) {
    el(id).onclick = () => {
      gallery = grid
      renderSearchResults()
    }
  }

  async function runSearch() {
    const seq = ++searchSeq
    const q = query().query
    if (q.length < 2) {
      searchResults = []
      renderSearchResults(false)
      return
    }
    renderSearchResults(true)
    try {
      const res = (await window.trice?.searchCards?.(q, 35)) || []
      if (seq !== searchSeq) return
      searchResults = res
      renderSearchResults(false)
      if (res[0]) showPreview(res[0])
    } catch {
      if (seq === searchSeq) {
        searchResults = []
        renderSearchResults(false)
      }
    }
  }

  function clearPreview() {
    previewTarget = null
    previewContext = null
    el('dePreviewEmpty').hidden = false
    el('dePreviewBody').hidden = true
  }

  function loadDeckObject(deckObj) {
    current = deckObj
    zone = current.main.length || !current.side.length ? 'main' : 'side'
    collapsed.clear()
    el('deName').value = current.name || 'Untitled Deck'
    el('deFind').value = ''
    el('deSearch').value = ''
    el('deClear').click()
    clearPreview()
    renderDeckList()
    renderCurve()
    const allNames = allCards(current).map((c) => c.name)
    hydrateMeta(allNames)
    const first = current[zone][0]
    if (first) showPreview(first, { zoneKey: zone, entry: first })
    else clearPreview()
    resolveMissingPrintUuids(current)
  }

  async function resolveMissingPrintUuids(deckObj) {
    if (!window.trice?.resolvePrints) return
    const all = allCards(deckObj)
    const need = all.filter((c) => c.set && !c.print)
    if (!need.length) return
    try {
      const map = await window.trice.resolvePrints(need)
      let updated = false
      for (const c of need) {
        const hit =
          (c.collectorNumber && map[`${c.set}|${c.collectorNumber.toLowerCase()}`]) ||
          map[`${c.name.toLowerCase()}|${c.set}`] ||
          map[`${c.name.split(' // ')[0].trim().toLowerCase()}|${c.set}`]
        if (hit?.id) {
          c.print = hit.id
          if (hit.collectorNumber && !c.collectorNumber) c.collectorNumber = hit.collectorNumber
          if (hit.meta && !metaMap.has(c.name.toLowerCase())) metaMap.set(c.name.toLowerCase(), hit.meta)
          updated = true
        }
      }
      if (updated && current === deckObj && el('deckEditorDialog').open) {
        renderDeckList()
        renderCurve()
        if (previewTarget && previewContext) showPreview(previewTarget, previewContext)
      }
    } catch {}
  }

  el('deChangePrintBtn').onclick = () => {
    if (previewContext) openPrintingPicker(previewContext.zoneKey, previewContext.entry)
  }
  el('printFilter').oninput = renderPrintingGrid
  el('printingDialog').onclose = () => {
    activePrintPicker = null
    clearRows(el('printGrid'))
  }

  el('deName').oninput = () => {
    current.name = el('deName').value
    lib.save(current, 'Notes and title')
    el('deUndo').disabled = false
    el('deRedo').disabled = true
  }
  function undo(redo) {
    const d = lib.undo(redo)
    if (d) loadDeckObject(d)
  }
  el('deUndo').onclick = () => undo(false)
  el('deRedo').onclick = () => undo(true)
  for (const id of ['deFind', 'deHide', 'deView', 'deGroup', 'deSort', 'deSize'])
    el(id).oninput = renderDeckList
  el('deFilters').oninput = el('deSearch').oninput = () => {
    clearTimeout(searchTimer)
    searchSeq++
    searchResults = []
    searchTimer = setTimeout(runSearch, 260)
  }
  el('deClear').onclick = () => {
    for (const input of el('deFilters').querySelectorAll('input')) {
      if (input.type === 'checkbox') input.checked = false
      else input.value = ''
    }
    clearTimeout(searchTimer)
    runSearch()
  }
  el('deSearchForm').onsubmit = async (e) => {
    e.preventDefault()
    clearTimeout(searchTimer)
    const q = query()
    if (!searchResults.length) await runSearch()
    if (q.query !== query().query) return
    const exact = searchResults.find(
      (c) => key(c) === quickSearch(el('deSearch').value, zone).query.toLowerCase(),
    )
    if (exact) addCardTo(q.zone, exact, q.quantity)
    else el('deSearchResults').querySelector('button')?.focus()
  }
  // Rebuilding the list after a touch edit can leave focus on the document.
  window.addEventListener('keydown', (e) => {
    if (!el('deckEditorDialog').open || document.querySelector('dialog[open]:not(#deckEditorDialog)')) return
    if (e.isComposing || e.defaultPrevented) return
    const editing = e.target.isContentEditable || e.target.matches('input,textarea,select')
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase()
      if (!editing && !e.altKey && (key === 'z' || (!e.metaKey && key === 'y'))) {
        e.preventDefault()
        undo(e.shiftKey || key === 'y')
      }
      return
    }
    if (e.key === '/' && !editing) {
      e.preventDefault()
      el('deSearch').focus()
      return
    }
    if (e.target === el('deSearch') && e.shiftKey && e.key === 'Enter') {
      e.preventDefault()
      if (searchResults[0]) addCardTo(query().zone, searchResults[0], query().quantity)
    }
    if (
      ['ArrowDown', 'ArrowUp'].includes(e.key) &&
      (e.target === el('deSearch') || el('deSearchResults').contains(e.target))
    ) {
      e.preventDefault()
      const inputs = [el('deSearch'), ...el('deSearchResults').querySelectorAll('.de-search-main')]
      inputs[inputs.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
    }
    if (!editing && e.altKey && previewContext && /^[1234]$/.test(e.key)) {
      const { zoneKey, entry } = previewContext
      if (!current[zoneKey].includes(entry)) return
      e.preventDefault()
      if (e.key === '1' || e.key === '2') adjustCard(zoneKey, entry, e.key === '1' ? 1 : -1)
      else swapCardZone(zoneKey, entry, e.key === '3' ? 'side' : 'considering')
    }
  })
  el('deNewBtn').onclick = () => {
    loadDeckObject(lib.start(createEmptyDeck()))
    el('deName').select()
  }
  el('deOpenBtn').onclick = async () => {
    try {
      const raw = await window.trice.deck()
      if (!raw) return
      if (!/<cockatrice_deck\b/i.test(raw)) return openImport(raw)
      loadDeckObject(lib.start(parseCod(raw)))
    } catch (e) {
      toast(e.message)
    }
  }
  el('deSaveBtn').onclick = async () => {
    const res = await window.trice.saveDeck(serializeCod(current), current.name)
    if (res?.ok) toast('Saved ' + current.name + '.cod')
    else if (!res?.canceled) toast(res?.error || 'Could not save deck')
  }
  let pending = null,
    importSeq = 0
  const area = el('deTextArea'),
    report = el('deReport')
  function resetImport() {
    importSeq++
    pending = null
    report.replaceChildren()
    el('deReplace').hidden = el('deAsNew').hidden = true
  }
  function openImport(raw) {
    resetImport()
    area.value = raw
    el('deckTextDialog').showModal()
    area.select()
  }
  area.oninput = resetImport
  el('deImportTextBtn').onclick = () => openImport(serializeDeckText(current))
  el('deTextForm').onsubmit = async (e) => {
    e.preventDefault()
    resetImport()
    const seq = importSeq
    report.textContent = 'Checking cards…'
    try {
      let raw = area.value.trim()
      if (/^https?:\/\//i.test(raw)) {
        try {
          raw = await window.trice.importDeckUrl(raw)
        } catch {
          throw new Error(
            'Could not fetch this deck. Paste an exported list from Moxfield or Archidekt, or use a public raw GitHub link.',
          )
        }
      }
      const xml = /<cockatrice_deck\b/i.test(raw),
        lines = new Map()
      const d = xml ? parseCod(raw) : parseDeckText(raw, current.name, lines)
      const cards = allCards(d)
      if (!cards.length) throw new Error('Add cards to preview this list.')
      if (cards.length > 500) throw new Error('Preview supports up to 500 distinct entries.')
      if (seq !== importSeq) return
      report.replaceChildren(
        node(
          'strong',
          count(d.main) +
            ' main · ' +
            count(d.side) +
            ' commander · ' +
            count(d.considering) +
            ' considering',
        ),
      )
      const checking = node('p', 'Checking card names in the background…')
      report.append(checking)
      const pick = node('select')
      if (!d.side.length && d.main.length) {
        pick.setAttribute('aria-label', 'Choose commander from list')
        pick.add(new Option('Keep list without a commander', ''))
        d.main.forEach((c, i) => pick.add(new Option(c.name, String(i))))
        report.append(node('p', 'No commander heading. Confirm your commander before importing.'), pick)
      }
      let touched = false
      pick.onchange = () => {
        touched = true
      }
      hydrateMeta(cards.map((c) => c.name)).then(() => {
        if (seq !== importSeq) return
        const unknown = cards.filter((c) => !metaMap.has(key(c)))
        checking.textContent = unknown.length
          ? 'Unverified cards (check spelling or connection)\n' +
            unknown
              .map((c) => (lines.has(key(c)) ? 'Line ' + lines.get(key(c)) + ' · ' : '') + c.name)
              .join('\n')
          : 'Card names checked'
        if (pick.isConnected && !touched && !xml && !/^deck\s*$/im.test(raw)) {
          const suggestion = [d.main[0], d.main.at(-1)].find(
            (c) => eligible(metaMap.get(key(c))) && c.count === 1,
          )
          if (suggestion) pick.value = String(d.main.indexOf(suggestion))
        }
      })
      pending = { d, xml }
      el('deAsNew').hidden = el('deReplace').hidden = false
    } catch (err) {
      if (seq === importSeq) report.textContent = err.message
    }
  }
  function applyImport(fresh) {
    if (!pending) return
    importSeq++
    const { d, xml } = pending
    const choice = report.querySelector('select')?.value
    if (choice) {
      const c = d.main[Number(choice)]
      mergeCardEntry(d.side, { ...c, count: 1 })
      if (!--c.count) d.main.splice(Number(choice), 1)
    }
    if (!xml && !fresh) {
      for (const c of allCards(d)) {
        const original = allCards(current).find(
          (x) => key(x) === key(c) && c.set === x.set && c.collectorNumber === x.collectorNumber,
        )
        if (original) c.print = original.print
      }
      Object.assign(d, {
        comments: current.comments,
        tags: current.tags,
        bannerCard: current.bannerCard,
        bannerProviderId: current.bannerProviderId,
        folder: current.folder,
        favorite: current.favorite,
      })
    }
    if (fresh) lib.start(d)
    else lib.save(d, 'Bulk edit')
    el('deckTextDialog').close()
    loadDeckObject(d)
  }
  el('deReplace').onclick = () => applyImport(false)
  el('deAsNew').onclick = () => applyImport(true)
  el('deCopyTextBtn').onclick = async () => {
    try {
      await navigator.clipboard.writeText(area.value)
      toast('Copied list')
    } catch {
      area.select()
      toast('Select and copy the decklist text')
    }
  }
  el('dePracticeBtn').onclick = () => launch([current])
  el('deSubmitServerBtn').onclick = async () => {
    const c = deckCounts(current)
    if (!c.main) return toast('Add at least one card to Mainboard first')
    const xml = serializeCod(current)
    const ok = await onSubmitServerDeck?.(xml)
    if (ok) el('deckEditorDialog').close()
  }

  return {
    async open(initial = null) {
      await ready
      el('deCardsPane').click()
      if (!el('deckEditorDialog').open) el('deckEditorDialog').showModal()
      if (initial && typeof initial === 'object' && ('record' in initial || 'recordId' in initial)) {
        const target = initial.record || lib.records.get(initial.recordId)
        const selected = target ? lib.select(target) : null
        loadDeckObject(selected || (lib.active ? structuredClone(lib.active.deck) : current))
      } else if (initial) {
        loadDeckObject(lib.start(initial))
      } else {
        loadDeckObject(lib.active ? structuredClone(lib.active.deck) : current)
      }
      el('deSearch').focus()
    },
    syncActive() {
      if (lib.active) {
        const next = structuredClone(lib.active.deck)
        if (el('deckEditorDialog').open) loadDeckObject(next)
        else current = next
      }
    },
    async openPod() {
      await ready
      if (lib.active) current = structuredClone(lib.active.deck)
      if (!current.main.length) {
        const firstPlayable = lib.playableRecords()[0]
        if (firstPlayable) current = lib.select(firstPlayable)
      }
      brew.pod()
    },
    getDeck: () => current,
  }
}
