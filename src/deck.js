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

export function createDeckEditor({ el, toast, getGame, onPracticeDeck, onSubmitServerDeck }) {
  let current = createEmptyDeck('Untitled Deck')
  let metaMap = new Map()
  let searchResults = []
  let searchTimer = null
  let searchSeq = 0
  let previewTarget = null
  let previewContext = null // { zoneKey, entry } when previewing a card in the deck
  let activePrintPicker = null // { zoneKey, entry, prints }
  let groupByType = true

  let zone = 'main'
  let gallery = true
  const collapsed = new Set()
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

  async function hydrateMeta(names) {
    const unique = [...new Set(names.filter((n) => n && !metaMap.has(n.toLowerCase())))]
    if (!unique.length || !window.trice?.cardMeta) return
    try {
      const res = await window.trice.cardMeta(unique)
      let changed = false
      for (const [k, v] of Object.entries(res || {})) {
        if (v) {
          metaMap.set(k.toLowerCase(), v)
          changed = true
        }
      }
      if (changed && el('deckEditorDialog').open) {
        renderDeckList()
        renderCurve()
        if (previewTarget) showPreview(previewTarget, previewContext)
      }
    } catch {}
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
        const col = document.createElement('div')
        col.className = 'curve-col'
        col.title = `Mana value ${labels[i]}: ${n}`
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
    renderDeckList()
    renderCurve()
  }

  function swapCardZone(fromZone, entry) {
    const toZone = fromZone === 'main' ? 'side' : 'main'
    adjustCard(fromZone, entry, -1)
    mergeCardEntry(current[toZone], {
      name: entry.name,
      count: 1,
      print: entry.print || '',
      set: entry.set || '',
      collectorNumber: entry.collectorNumber || '',
    })
    renderDeckList()
    renderCurve()
  }

  function addCardTo(zoneKey, card) {
    if (!card?.name) return
    if (card.type || card.manacost || card.text) {
      metaMap.set(card.name.toLowerCase(), {
        maintype: card.maintype || 'Other',
        type: card.type || '',
        manacost: card.manacost || '',
        text: card.text || '',
        colors: card.colors || '',
        cmc: card.cmc ?? 0,
        pt: card.pt || '',
      })
    }
    zone = zoneKey
    mergeCardEntry(current[zoneKey], {
      name: card.name,
      count: 1,
      print: card.print || '',
      set: card.set || '',
      collectorNumber: card.collectorNumber || '',
    })
    const added = current[zoneKey].find(
      (c) =>
        c.name.toLowerCase() === card.name.toLowerCase() &&
        (c.print || '') === (card.print || '') &&
        (c.set || '') === String(card.set || '').toUpperCase() &&
        (c.collectorNumber || '') === String(card.collectorNumber || ''),
    )
    renderDeckList()
    renderCurve()
    showPreview(added || card, added ? { zoneKey, entry: added } : null)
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
    renderDeckList()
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
    titleBtn.title = entry.name
    titleBtn.onclick = () => showPreview(entry, { zoneKey, entry })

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
    swap.textContent = zoneKey === 'main' ? '→ SB' : '→ Main'
    swap.title = zoneKey === 'main' ? 'Move 1 to Sideboard / Commander' : 'Move 1 to Mainboard'
    swap.onclick = () => swapCardZone(zoneKey, entry)

    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'de-mini de-del'
    del.textContent = '×'
    del.title = 'Remove all copies'
    del.onclick = () => adjustCard(zoneKey, entry, -entry.count)

    row.append(qty, thumbnail(entry), titleBtn, cost, setBtn, minus, plus, swap, del)
    return row
  }

  function renderDeckList() {
    const counts = deckCounts(current)
    el('deMainCount').textContent = counts.main
    el('deSideCount').textContent = counts.side
    el('deCounts').textContent = `${counts.total} total`
    el('dePracticeBtn').disabled = counts.main === 0
    const game = getGame?.()
    const canSubmitServer = Boolean(
      game?.interactive && game?.gameId != null && !game?.started && !game?.spectating,
    )
    el('deSubmitServerBtn').hidden = !canSubmitServer
    el('deSubmitServerBtn').disabled = counts.main === 0

    const container = el('deList')
    clearRows(container)
    el('deMainTab').setAttribute('aria-pressed', String(zone === 'main'))
    el('deSideTab').setAttribute('aria-pressed', String(zone === 'side'))
    el('deGroupToggle').disabled = zone !== 'main'
    if (el('deSearch').value.trim().length < 2) renderSearchResults()
    const items = current[zone]
    if (!items.length) {
      const empty = document.createElement('div')
      empty.className = 'empty-state de-start'
      const title = document.createElement('h2')
      title.textContent = zone === 'main' ? 'Build your deck' : 'Sideboard & commander'
      const hint = document.createElement('p')
      hint.textContent =
        zone === 'main'
          ? 'Search for a card, open a .cod file or import a decklist.'
          : 'Use +S in search results or move a card from your mainboard.'
      empty.append(title, hint)
      container.append(empty)
      return
    }
    const byName = (a, b) => a.name.localeCompare(b.name)
    if (zone !== 'main' || !groupByType) {
      for (const entry of items.slice().sort(byName)) container.append(buildCardRow(zone, entry))
      return
    }
    for (const groupName of TYPE_ORDER) {
      const cards = items.filter((entry) => primaryGroup(entry.name) === groupName).sort(byName)
      if (!cards.length) continue
      const section = document.createElement('details')
      section.open = !collapsed.has(groupName)
      section.ontoggle = () => {
        if (!section.isConnected) return
        if (section.open) collapsed.delete(groupName)
        else collapsed.add(groupName)
      }
      const heading = document.createElement('summary')
      heading.className = 'de-group-head'
      const count = document.createElement('span')
      count.textContent = cards.reduce((sum, c) => sum + c.count, 0)
      heading.append(groupName, count)
      section.append(heading)
      for (const entry of cards) section.append(buildCardRow(zone, entry))
      container.append(section)
    }
  }

  function renderSearchResults(loading = false) {
    const box = el('deSearchResults')
    clearRows(box)
    const searching = el('deSearch').value.trim().length >= 2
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
      infoBtn.title = searching ? `Add ${card.name} to mainboard` : `Preview ${card.name}`
      infoBtn.onclick = searching ? () => addCardTo('main', card) : preview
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
      for (const dest of ['main', 'side']) {
        const add = document.createElement('button')
        add.type = 'button'
        add.className = 'de-mini'
        add.textContent = dest === 'main' ? '+M' : '+S'
        add.title = `Add ${card.name} to ${dest === 'main' ? 'mainboard' : 'sideboard / commander'}`
        add.setAttribute('aria-label', add.title)
        add.onclick = () => addCardTo(dest, card)
        row.append(add)
      }
      box.append(row)
    }
  }

  for (const [id, key] of [
    ['deMainTab', 'main'],
    ['deSideTab', 'side'],
  ]) {
    el(id).onclick = () => {
      zone = key
      renderDeckList()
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
    const q = el('deSearch').value.trim()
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
    el('deComments').value = current.comments || ''
    renderDeckList()
    renderCurve()
    const allNames = [...current.main, ...current.side].map((c) => c.name)
    hydrateMeta(allNames)
    const first = current[zone][0]
    if (first) showPreview(first, { zoneKey: zone, entry: first })
    else clearPreview()
    resolveMissingPrintUuids(current)
  }

  async function resolveMissingPrintUuids(deckObj) {
    if (!window.trice?.resolvePrints) return
    const all = [...(deckObj.main || []), ...(deckObj.side || [])]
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
          if (hit.meta) metaMap.set(c.name.toLowerCase(), hit.meta)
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
  }
  el('deComments').oninput = () => {
    current.comments = el('deComments').value
  }
  el('deGroupToggle').onchange = () => {
    groupByType = el('deGroupToggle').checked
    renderDeckList()
  }
  el('deSearch').oninput = () => {
    clearTimeout(searchTimer)
    searchSeq++
    searchResults = []
    searchTimer = setTimeout(runSearch, 240)
  }
  el('deSearchForm').onsubmit = (e) => {
    e.preventDefault()
    clearTimeout(searchTimer)
    if (searchResults.length) {
      const q = el('deSearch').value.trim().toLowerCase()
      const exact = searchResults.find((c) => c.name.toLowerCase() === q)
      if (exact) {
        addCardTo('main', exact)
        return
      }
    }
    runSearch()
  }

  el('deNewBtn').onclick = () => {
    loadDeckObject(createEmptyDeck('Untitled Deck'))
    toast('Started a new deck')
  }
  el('deOpenBtn').onclick = async () => {
    try {
      const raw = await window.trice.deck()
      if (!raw) return
      const parsed = /<cockatrice_deck\b/i.test(raw) ? parseCod(raw) : parseDeckText(raw, 'Imported Deck')
      loadDeckObject(parsed)
      const c = deckCounts(parsed)
      toast(`Loaded ${parsed.name} (${c.main} main, ${c.side} side)`)
    } catch (err) {
      toast(err?.message || 'Could not read that deck file')
    }
  }
  el('deSaveBtn').onclick = async () => {
    current.name = el('deName').value.trim() || 'Untitled Deck'
    current.comments = el('deComments').value
    const xml = serializeCod(current)
    const res = await window.trice.saveDeck(xml, current.name)
    if (res?.ok) toast(`Saved ${current.name}.cod`)
    else if (!res?.canceled) toast(res?.error || 'Could not save deck')
  }
  el('deImportTextBtn').onclick = () => {
    el('deTextArea').value = serializeDeckText(current)
    el('deckTextDialog').showModal()
    el('deTextArea').focus()
  }
  el('deTextForm').onsubmit = (e) => {
    e.preventDefault()
    const raw = el('deTextArea').value
    const parsed = /<cockatrice_deck\b/i.test(raw)
      ? parseCod(raw)
      : parseDeckText(raw, el('deName').value.trim() || 'Imported Deck')
    if (el('deName').value.trim() && parsed.name === 'Imported Deck') parsed.name = el('deName').value.trim()
    parsed.comments = el('deComments').value
    el('deckTextDialog').close()
    loadDeckObject(parsed)
    const c = deckCounts(parsed)
    toast(`Imported ${c.main} main, ${c.side} side`)
  }
  el('deCopyTextBtn').onclick = async () => {
    const text = serializeDeckText(current)
    try {
      await navigator.clipboard?.writeText(text)
      toast('Decklist copied to clipboard')
    } catch {
      el('deTextArea').select()
      toast('Select and copy the decklist text')
    }
  }
  el('dePracticeBtn').onclick = () => {
    const c = deckCounts(current)
    if (!c.main) return toast('Add at least one card to Mainboard first')
    el('deckEditorDialog').close()
    onPracticeDeck?.(current)
  }
  el('deSubmitServerBtn').onclick = async () => {
    const c = deckCounts(current)
    if (!c.main) return toast('Add at least one card to Mainboard first')
    const xml = serializeCod(current)
    const ok = await onSubmitServerDeck?.(xml)
    if (ok) el('deckEditorDialog').close()
  }

  return {
    open(initialDeck = null) {
      if (initialDeck) loadDeckObject(initialDeck)
      else {
        el('deName').value = current.name
        el('deComments').value = current.comments
        el('deGroupToggle').checked = groupByType
        renderDeckList()
        renderCurve()
        if (el('deSearch').value.trim().length >= 2) renderSearchResults()
      }
      el('deckEditorDialog').showModal()
      el('deSearch').focus()
    },
    getDeck: () => current,
  }
}
