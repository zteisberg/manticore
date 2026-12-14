// Context menus, library viewer, prompt helper, and token picker for 3Dtrice.

function adjustPt(current, dp, dt) {
  const m = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(String(current || '').trim())
  if (!m) {
    const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`)
    return `${fmt(dp)}/${fmt(dt)}`
  }
  const p = Number(m[1]) + dp
  const t = Number(m[2]) + dt
  const signed = m[1].startsWith('+') || m[1].startsWith('-') || m[2].startsWith('+') || m[2].startsWith('-')
  if (signed) {
    const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`)
    return `${fmt(p)}/${fmt(t)}`
  }
  return `${p}/${t}`
}

function tokenColorCode(raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^wubrg]/g, '')
  if (!clean) return ''
  return clean.length === 1 ? clean : 'm'
}

export function formatRelatedLabel(rel, { own = false, zone = '' } = {}) {
  if (!rel?.name) return ''
  if (rel.attach === 'transform') return `Transform into ${rel.name}`
  const ptPart = rel.pt ? `${rel.pt} ` : ''
  const countPart = rel.variableCount ? 'X× ' : rel.count > 1 ? `${rel.count}× ` : ''
  const attachPart = rel.attach === 'attach' && own && zone === 'table' ? ' (attach)' : ''
  const isEmblem = /emblem/i.test(rel.type || rel.name)
  const prefix = isEmblem ? 'Emblem: ' : rel.isToken !== false ? 'Token: ' : 'Related: '
  return `${prefix}${countPart}${ptPart}${rel.name}${attachPart}`
}

export function createMenus({
  el,
  toast,
  getGame,
  canPlay,
  runGameCmd,
  getTable,
  draw,
  tap,
  move,
  moveMany,
  browse,
  inspect,
  spawnLocalToken,
  handSort,
}) {
  const menuEl = el('contextMenu')
  let menuOpen = false
  let menuSeq = 0
  let pendingMenuSeq = 0
  let pendingAttach = null // card being attached to another battlefield card
  let activeDeckView = null // { numberCards, isReversed, cards, total, meta, colorFilter, shuffled }
  let selectedTokenProviderId = ''
  let promptResolve = null
  const relatedCache = new Map() // lowerCardName -> Array<RelatedCard>
  const relatedInFlight = new Map() // lowerCardName -> Promise<Array<RelatedCard>>

  function closeContextMenu() {
    pendingMenuSeq++
    if (!menuOpen) return
    menuOpen = false
    menuSeq++
    try {
      if (menuEl.matches(':popover-open')) menuEl.hidePopover()
    } catch {
      menuEl.hidden = true
    }
    menuEl.replaceChildren()
    if (menuEl.parentElement !== document.body) document.body.append(menuEl)
  }

  function renderMenuFragment(items) {
    const frag = document.createDocumentFragment()
    for (const item of items) {
      if (item === 'sep') {
        const sep = document.createElement('div')
        sep.className = 'ctx-sep'
        frag.append(sep)
      } else if (item.header) {
        const h = document.createElement('div')
        h.className = 'ctx-head'
        h.textContent = item.header
        frag.append(h)
      } else {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'ctx-item' + (item.danger ? ' danger' : '')
        b.disabled = Boolean(item.disabled)
        b.append(document.createTextNode(item.label))
        if (item.shortcut) {
          const k = document.createElement('kbd')
          k.textContent = item.shortcut
          b.append(k)
        }
        b.onclick = () => {
          closeContextMenu()
          item.onClick?.()
        }
        frag.append(b)
      }
    }
    return frag
  }

  function positionContextMenu(x, y) {
    const rect = menuEl.getBoundingClientRect()
    const pad = 10
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad))
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad))
    menuEl.style.left = left + 'px'
    menuEl.style.top = top + 'px'
  }

  function showContextMenu(x, y, items) {
    closeContextMenu()
    if (!items.length) return 0
    // Reparent inside the topmost open modal <dialog> so modal inertness never blocks menu clicks.
    const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body
    if (menuEl.parentElement !== host) host.append(menuEl)
    menuEl.replaceChildren(renderMenuFragment(items))
    menuOpen = true
    const seq = ++menuSeq
    try {
      menuEl.showPopover()
    } catch {
      menuEl.hidden = false
    }
    positionContextMenu(x, y)
    return seq
  }

  function appendContextMenuItems(seq, extraItems, x, y) {
    if (!menuOpen || seq !== menuSeq || !extraItems.length) return
    menuEl.append(renderMenuFragment(extraItems))
    positionContextMenu(x, y)
  }
  el('library')?.addEventListener('close', closeContextMenu)
  el('openingHand')?.addEventListener('close', closeContextMenu)

  window.addEventListener(
    'pointerdown',
    (e) => {
      if (menuOpen && !menuEl.contains(e.target)) closeContextMenu()
    },
    true,
  )
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (menuOpen) {
        e.preventDefault()
        closeContextMenu()
      } else if (pendingAttach) {
        pendingAttach = null
        toast('Attachment cancelled')
      }
    }
  })

  // --- Compact Value Prompt Dialog ---
  function askValue({ meta = 'Action', title, label, value = '', type = 'text', min, max, quick = [] }) {
    return new Promise((resolve) => {
      promptResolve = resolve
      el('promptMeta').textContent = meta
      el('promptTitle').textContent = title
      el('promptLabel').textContent = label
      const input = el('promptInput')
      input.type = type
      input.value = String(value)
      if (min != null) input.min = String(min)
      else input.removeAttribute('min')
      if (max != null) input.max = String(max)
      else input.removeAttribute('max')

      const quickEl = el('promptQuick')
      quickEl.hidden = !quick.length
      quickEl.replaceChildren(
        ...quick.map((q) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'action'
          b.textContent = q.label
          b.onclick = () => {
            if (typeof q.apply === 'function') input.value = q.apply(input.value)
            else input.value = String(q.value)
            input.focus()
          }
          return b
        }),
      )

      el('promptDialog').showModal()
      input.focus()
      input.select()
    })
  }

  el('promptForm').onsubmit = (e) => {
    e.preventDefault()
    const val = el('promptInput').value
    const resolve = promptResolve
    promptResolve = null
    el('promptDialog').close()
    resolve?.(val)
  }
  el('promptDialog').onclose = () => {
    if (promptResolve) {
      const resolve = promptResolve
      promptResolve = null
      resolve(null)
    }
  }

  // --- Helpers for live game commands ---
  function otherPlayers(sourceSide = 0) {
    const game = getGame()
    return (game.players || [])
      .map((player, side) => ({ player, side }))
      .filter(({ side }) => side !== sourceSide)
  }

  function zoneToastLabel(zone, game) {
    if (zone === 'table') return 'battlefield'
    if (zone === 'hand') return 'hand'
    if (zone === 'grave') return 'graveyard'
    if (zone === 'rfg') return 'exile'
    if (zone === 'stack') return game.commander ? 'Command Zone' : 'stack'
    if (zone === 'deck') return 'library'
    return zone
  }

  function openPlayerZonesMenu(x, y, target, { title, onSelect, allowTapped = true, allowFaceDown = true }) {
    const game = getGame()
    const { player, side } = target
    const stackLabel = game.commander ? 'Command Zone' : 'Stack'
    const pick = (zone, extra = {}) => {
      const posNote = zone === 'deck' ? (extra.x === -1 ? 'bottom of ' : 'top of ') : ''
      const note = `Moved to ${posNote}${player.name}’s ${zoneToastLabel(zone, game)}`
      onSelect(player, side, zone, { ...extra, toast: note })
    }
    const items = [
      { header: `${title} → ${player.name}` },
      { label: 'Battlefield', onClick: () => pick('table') },
      ...(allowFaceDown
        ? [{ label: 'Battlefield (Face down)', onClick: () => pick('table', { faceDown: true }) }]
        : []),
      ...(allowTapped
        ? [{ label: 'Battlefield (Tapped)', onClick: () => pick('table', { tapped: true }) }]
        : []),
      'sep',
      { label: 'Hand', onClick: () => pick('hand') },
      { label: stackLabel, onClick: () => pick('stack') },
      { label: 'Graveyard', onClick: () => pick('grave') },
      { label: 'Exile', onClick: () => pick('rfg') },
      { label: 'Top of Library', onClick: () => pick('deck', { x: 0 }) },
      { label: 'Bottom of Library', onClick: () => pick('deck', { x: -1 }) },
    ]
    showContextMenu(x, y, items)
  }

  function openMoveToPlayerMenu(
    x,
    y,
    { title, sourceSide = 0, onSelect, allowTapped = true, allowFaceDown = true },
  ) {
    const others = otherPlayers(sourceSide)
    if (!others.length) return
    if (others.length === 1) {
      openPlayerZonesMenu(x, y, others[0], { title, onSelect, allowTapped, allowFaceDown })
      return
    }
    const items = [{ header: `Move ${title} to…` }]
    for (const { player, side } of others) {
      items.push({
        label: `${player.name}’s battlefield`,
        onClick: () =>
          onSelect(player, side, 'table', {
            toast: `Moved to ${player.name}’s battlefield`,
          }),
      })
    }
    items.push('sep')
    for (const target of others) {
      items.push({
        label: `${target.player.name}’s other zones ▸`,
        onClick: () => openPlayerZonesMenu(x, y, target, { title, onSelect, allowTapped, allowFaceDown }),
      })
    }
    showContextMenu(x, y, items)
  }

  function moveToPlayerMenuItems(
    x,
    y,
    {
      label = 'Give / Move to player ▸',
      title,
      sourceSide = 0,
      onSelect,
      allowTapped = true,
      allowFaceDown = true,
    },
  ) {
    const others = otherPlayers(sourceSide)
    if (!others.length) return []
    if (others.length === 1) {
      const target = others[0]
      return [
        {
          label: `Move to ${target.player.name}’s battlefield`,
          onClick: () =>
            onSelect(target.player, target.side, 'table', {
              toast: `Moved to ${target.player.name}’s battlefield`,
            }),
        },
        {
          label: `Move to ${target.player.name}’s zone ▸`,
          onClick: () => openPlayerZonesMenu(x, y, target, { title, onSelect, allowTapped, allowFaceDown }),
        },
      ]
    }
    return [
      {
        label,
        onClick: () =>
          openMoveToPlayerMenu(x, y, { title, sourceSide, onSelect, allowTapped, allowFaceDown }),
      },
    ]
  }

  function moveCardCmd(card, targetZone, extra = {}) {
    const game = getGame()
    if (!canPlay()) return
    return runGameCmd(
      window.trice.game.moveCard(game.gameId, {
        startPlayerId: game.meId,
        startZone: card.zone,
        cardId: card.cardId,
        targetPlayerId: extra.targetPlayerId ?? game.meId,
        targetZone,
        x: extra.x ?? (targetZone === 'table' ? -1 : 0),
        y: extra.y ?? 0,
        faceDown: extra.faceDown,
        tapped: extra.tapped,
      }),
      extra.toast || '',
    )
  }

  function moveTopOfDeck(targetZone, extra = {}) {
    const game = getGame()
    if (!canPlay()) return
    return runGameCmd(
      window.trice.game.moveCard(game.gameId, {
        startPlayerId: game.meId,
        startZone: 'deck',
        cardId: 0,
        targetPlayerId: extra.targetPlayerId ?? game.meId,
        targetZone,
        x: extra.x ?? (targetZone === 'table' ? -1 : 0),
        y: extra.y ?? 0,
        faceDown: extra.faceDown,
        tapped: extra.tapped,
      }),
      extra.toast || '',
    )
  }

  async function millCards(count) {
    const game = getGame()
    const n = Math.max(1, Math.min(99, Number(count) || 1))
    for (let i = 0; i < n; i++) {
      const res = await window.trice.game.moveCard(game.gameId, {
        startPlayerId: game.meId,
        startZone: 'deck',
        cardId: 0,
        targetPlayerId: game.meId,
        targetZone: 'grave',
        x: 0,
        y: 0,
      })
      if (!res?.ok) {
        toast(res?.error || 'Could not mill card')
        break
      }
    }
  }

  async function promptEditPt(card) {
    const game = getGame()
    const val = await askValue({
      meta: card.name || 'Card',
      title: 'Set Power / Toughness',
      label: 'Power / Toughness',
      value: card.pt || '',
      quick: [
        { label: '+1/+1', apply: (v) => adjustPt(v, 1, 1) },
        { label: '−1/−1', apply: (v) => adjustPt(v, -1, -1) },
        { label: '+1/+0', apply: (v) => adjustPt(v, 1, 0) },
        { label: '+0/+1', apply: (v) => adjustPt(v, 0, 1) },
        { label: 'Clear', value: '' },
      ],
    })
    if (val === null) return
    await runGameCmd(
      window.trice.game.setCardAttr(game.gameId, {
        zone: 'table',
        cardId: card.cardId,
        attribute: 'AttrPT',
        value: val.trim(),
      }),
    )
  }

  async function promptEditAnnotation(card) {
    const game = getGame()
    const val = await askValue({
      meta: card.name || 'Card',
      title: 'Set Annotation',
      label: 'Label text',
      value: card.note || '',
      quick: [{ label: 'Clear', value: '' }],
    })
    if (val === null) return
    await runGameCmd(
      window.trice.game.setCardAttr(game.gameId, {
        zone: 'table',
        cardId: card.cardId,
        attribute: 'AttrAnnotation',
        value: val.trim(),
      }),
    )
  }

  async function promptSetCounter(card) {
    const game = getGame()
    const current = card.counters?.[0] ?? 0
    const val = await askValue({
      meta: card.name || 'Card',
      title: 'Set Card Counters',
      label: 'Counter value',
      value: current,
      type: 'number',
      min: 0,
      max: 999,
      quick: [
        { label: '0', value: 0 },
        { label: '1', value: 1 },
        { label: '3', value: 3 },
        { label: '5', value: 5 },
      ],
    })
    if (val === null) return
    await runGameCmd(
      window.trice.game.setCardCounter(game.gameId, {
        zone: 'table',
        cardId: card.cardId,
        counterId: 0,
        value: Math.max(0, Number(val) || 0),
      }),
    )
  }

  function cloneCardAsToken(card) {
    const game = getGame()
    if (!card) return
    if (canPlay()) {
      runGameCmd(
        window.trice.game.createToken(game.gameId, {
          name: card.name || 'Token',
          pt: card.pt || '',
          annotation: card.note || 'Copy',
          providerId: card.print || '',
        }),
        `Cloned ${card.name || 'card'}`,
      )
      return
    }
    if (!game.interactive && spawnLocalToken) {
      spawnLocalToken({
        name: card.name || 'Token',
        pt: card.pt || '',
        note: card.note || 'Copy',
        providerId: card.print || '',
      })
      toast(`Cloned ${card.name || 'card'}`)
    }
  }

  function fetchRelatedCards(name) {
    const clean = String(name || '').trim()
    if (!clean || !window.trice?.relatedCards) return Promise.resolve([])
    const key = clean.toLowerCase()
    if (relatedCache.has(key)) return Promise.resolve(relatedCache.get(key))
    if (relatedInFlight.has(key)) return relatedInFlight.get(key)
    const req = Promise.resolve()
      .then(() => window.trice.relatedCards(clean))
      .then((res) => {
        const list = Array.isArray(res) ? res : []
        if (relatedCache.size >= 500) {
          const oldest = relatedCache.keys().next().value
          if (oldest !== undefined) relatedCache.delete(oldest)
        }
        relatedCache.set(key, list)
        return list
      })
      .catch(() => [])
      .finally(() => {
        relatedInFlight.delete(key)
      })
    relatedInFlight.set(key, req)
    return req
  }

  async function triggerRelatedAction(card, rel, { own }) {
    const game = getGame()
    if (!rel?.name) return

    if (rel.attach === 'transform') {
      if (!own || card.zone !== 'table') return
      if (canPlay()) {
        await runGameCmd(
          window.trice.game.createToken(game.gameId, {
            name: rel.name,
            pt: rel.pt || '',
            color: tokenColorCode(rel.colors),
            providerId: rel.providerId || '',
            destroyOnZoneChange: false,
            targetZone: 'table',
            targetCardId: card.cardId,
            targetMode: 1,
          }),
          `Transformed into ${rel.name}`,
        )
        return
      }
      if (!game.interactive && spawnLocalToken) {
        spawnLocalToken({
          transformCard: card,
          name: rel.name,
          pt: rel.pt || '',
          providerId: rel.providerId || '',
        })
        toast(`Transformed into ${rel.name}`)
      }
      return
    }

    let count = Math.max(1, Math.min(20, Number(rel.count) || 1))
    if (rel.variableCount) {
      const val = await askValue({
        meta: card.name || 'Token',
        title: `Create ${rel.name}`,
        label: 'How many tokens?',
        value: count,
        type: 'number',
        min: 1,
        max: 50,
        quick: [
          { label: '1', value: 1 },
          { label: '2', value: 2 },
          { label: '3', value: 3 },
          { label: '5', value: 5 },
          { label: '10', value: 10 },
        ],
      })
      if (val === null) return
      count = Math.max(1, Math.min(50, Number(val) || 1))
    }

    const shouldAttach = rel.attach === 'attach' && own && card.zone === 'table'
    if (canPlay()) {
      for (let i = 0; i < count; i++) {
        const res = await window.trice.game.createToken(game.gameId, {
          name: rel.name,
          wireName: rel.wireName || '',
          pt: rel.pt || '',
          color: tokenColorCode(rel.colors),
          providerId: rel.providerId || '',
          destroyOnZoneChange: !rel.persistent,
          ...(shouldAttach && i === 0
            ? { targetZone: 'table', targetCardId: card.cardId, targetMode: 0 }
            : {}),
        })
        if (!res?.ok) {
          toast(res?.error || 'Could not create token')
          break
        }
      }
      return
    }
    if (!game.interactive && spawnLocalToken) {
      for (let i = 0; i < count; i++) {
        spawnLocalToken({
          name: rel.name,
          pt: rel.pt || '',
          providerId: rel.providerId || '',
        })
      }
    }
  }

  function buildRelatedMenuItems(card, relatedList, { own }) {
    if (!Array.isArray(relatedList) || !relatedList.length) return []
    const out = []
    for (const rel of relatedList) {
      if (!rel?.name) continue
      if (rel.attach === 'transform' && (!own || card.zone !== 'table')) continue
      const label = formatRelatedLabel(rel, { own, zone: card.zone })
      if (!label) continue
      out.push({
        label,
        onClick: () => triggerRelatedAction(card, rel, { own }),
      })
    }
    return out.length ? ['sep', ...out] : []
  }

  function showCardMenuWithRelated(card, x, y, items, { own, allowRelated }) {
    if (!allowRelated || card.hidden || card.faceDown || !card.name || !window.trice?.relatedCards) {
      showContextMenu(x, y, items)
      return
    }
    const key = card.name.trim().toLowerCase()
    if (relatedCache.has(key)) {
      const extra = buildRelatedMenuItems(card, relatedCache.get(key), { own })
      showContextMenu(x, y, [...items, ...extra])
      return
    }

    const openId = ++pendingMenuSeq
    const req = fetchRelatedCards(card.name)
    Promise.race([
      req.then((list) => ({ ready: true, list })),
      new Promise((resolve) => setTimeout(() => resolve({ ready: false }), 35)),
    ]).then((res) => {
      if (openId !== pendingMenuSeq) return
      if (res.ready) {
        const extra = buildRelatedMenuItems(card, res.list, { own })
        showContextMenu(x, y, [...items, ...extra])
        return
      }
      const seq = showContextMenu(x, y, items)
      req.then((list) => {
        const extra = buildRelatedMenuItems(card, list, { own })
        appendContextMenuItems(seq, extra, x, y)
      })
    })
  }

  // --- Attach targeting ---
  function startAttach(card) {
    pendingAttach = card
    toast(`Click a card on the battlefield to attach ${card.name || 'card'} (Esc to cancel)`)
  }

  function tryCompleteAttach(targetCard) {
    if (!pendingAttach) return false
    const src = pendingAttach
    pendingAttach = null
    const game = getGame()
    if (!canPlay() || targetCard.zone !== 'table' || targetCard.uid === src.uid) {
      toast('Attachment cancelled')
      return true
    }
    runGameCmd(
      window.trice.game.attachCard(game.gameId, {
        startZone: src.zone,
        cardId: src.cardId,
        targetPlayerId: targetCard.ownerId,
        targetZone: 'table',
        targetCardId: targetCard.cardId,
      }),
      `Attached to ${targetCard.name || 'card'}`,
    )
    return true
  }

  // --- Library Viewer (`Command_DumpZone`) ---
  const TYPE_ORDER = [
    'Creature',
    'Planeswalker',
    'Instant',
    'Sorcery',
    'Artifact',
    'Enchantment',
    'Battle',
    'Land',
  ]
  const COLOR_LABELS = {
    w: 'White',
    u: 'Blue',
    b: 'Black',
    r: 'Red',
    g: 'Green',
    m: 'Multicolor',
    c: 'Colorless',
  }
  const COLOR_ORDER = ['w', 'u', 'b', 'r', 'g', 'm', 'c']

  function cardColorBucket(colors) {
    const clean = String(colors || '')
      .toLowerCase()
      .replace(/[^wubrg]/g, '')
    if (!clean) return 'c'
    if (clean.length > 1) return 'm'
    return clean
  }

  function cardMetaFor(card) {
    return activeDeckView?.meta?.[card.name] || { maintype: '', type: '', colors: '', cmc: 0 }
  }

  function cardGroupKey(card, sortBy) {
    const m = cardMetaFor(card)
    if (sortBy === 'type') return m.maintype || 'Other'
    if (sortBy === 'cmc') return `Mana value ${m.cmc ?? 0}`
    if (sortBy === 'color') return COLOR_LABELS[cardColorBucket(m.colors)] || 'Colorless'
    return ''
  }

  function renderDeckView() {
    const grid = el('deckViewCards')
    const table = getTable()
    if (!activeDeckView) return
    const query = el('deckViewFilter').value.trim().toLowerCase()
    const typeFilter = el('deckViewType').value
    const colorFilter = activeDeckView.colorFilter || ''
    const sortBy = el('deckViewSort').value
    const grouped = el('deckViewGroup').checked && ['type', 'cmc', 'color'].includes(sortBy)

    const filtered = activeDeckView.cards.filter((c) => {
      const m = cardMetaFor(c)
      if (query) {
        const hay = `${c.name} ${m.type} ${m.maintype}`.toLowerCase()
        if (!hay.includes(query)) return false
      }
      if (typeFilter) {
        if (m.maintype !== typeFilter && !m.type.toLowerCase().includes(typeFilter.toLowerCase()))
          return false
      }
      if (colorFilter) {
        const bucket = cardColorBucket(m.colors)
        if (colorFilter === 'm' || colorFilter === 'c') {
          if (bucket !== colorFilter) return false
        } else if (
          !String(m.colors || '')
            .toLowerCase()
            .includes(colorFilter)
        ) {
          return false
        }
      }
      return true
    })

    const sorted = filtered.slice()
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
    } else if (sortBy === 'type') {
      sorted.sort((a, b) => {
        const ta = cardMetaFor(a).maintype || 'Other'
        const tb = cardMetaFor(b).maintype || 'Other'
        const ia = TYPE_ORDER.indexOf(ta)
        const ib = TYPE_ORDER.indexOf(tb)
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || ta.localeCompare(tb) || a.name.localeCompare(b.name)
      })
    } else if (sortBy === 'cmc') {
      sorted.sort(
        (a, b) => (cardMetaFor(a).cmc ?? 0) - (cardMetaFor(b).cmc ?? 0) || a.name.localeCompare(b.name),
      )
    } else if (sortBy === 'color') {
      sorted.sort((a, b) => {
        const ca = COLOR_ORDER.indexOf(cardColorBucket(cardMetaFor(a).colors))
        const cb = COLOR_ORDER.indexOf(cardColorBucket(cardMetaFor(b).colors))
        return ca - cb || a.name.localeCompare(b.name)
      })
    }

    el('deckViewMeta').textContent =
      filtered.length === activeDeckView.cards.length
        ? `Library · ${activeDeckView.total} total`
        : `Showing ${filtered.length} of ${activeDeckView.cards.length} · ${activeDeckView.total} total`

    grid.replaceChildren()
    if (!sorted.length) {
      const p = document.createElement('p')
      p.textContent = activeDeckView.cards.length ? 'No cards match your filter.' : 'Library is empty.'
      grid.append(p)
      return
    }

    const shown = sorted.slice(0, 240)
    const groupCounts = new Map()
    if (grouped) {
      for (const c of shown) {
        const g = cardGroupKey(c, sortBy)
        groupCounts.set(g, (groupCounts.get(g) || 0) + 1)
      }
    }

    let lastGroup = null
    for (const c of shown) {
      if (grouped) {
        const g = cardGroupKey(c, sortBy)
        if (g !== lastGroup) {
          lastGroup = g
          const head = document.createElement('div')
          head.className = 'card-group-head'
          head.textContent = `${g} · ${groupCounts.get(g)}`
          grid.append(head)
        }
      }
      const b = document.createElement('button')
      b.type = 'button'
      b.title = 'Click or right-click to move card out of library'
      const pic = new Image()
      const label = document.createElement('span')
      label.textContent = c.name || 'Unknown card'
      pic.alt = label.textContent
      pic.dataset.name = c.name
      pic.dataset.print = c.print
      const img = table.picture({ name: c.name, print: c.print, pt: c.pt })
      pic.src = img.src || img.toDataURL()
      b.append(pic, label)
      const openMenu = (e) => {
        e.preventDefault()
        openDeckCardMenu(c, e.clientX, e.clientY)
      }
      b.onclick = openMenu
      b.oncontextmenu = openMenu
      grid.append(b)
    }
  }

  async function openDeckView({ numberCards = -1, isReversed = false, preserveControls = false } = {}) {
    const game = getGame()
    if (!canPlay()) return
    const res = await runGameCmd(
      window.trice.game.dumpZone(game.gameId, {
        playerId: game.meId,
        zoneName: 'deck',
        numberCards,
        isReversed,
      }),
    )
    if (!res?.ok || !res.zone) return
    const cards = res.zone.cards || []
    const meta = window.trice?.cardMeta ? await window.trice.cardMeta(cards.map((c) => c.name)) : {}
    const prevColor = preserveControls ? activeDeckView?.colorFilter || '' : ''
    activeDeckView = {
      numberCards,
      isReversed,
      cards,
      total: res.zone.cardCount ?? cards.length,
      meta,
      colorFilter: prevColor,
      shuffled: false,
    }
    el('deckViewTitle').textContent =
      numberCards < 0
        ? 'Viewing library'
        : isReversed
          ? `Bottom ${cards.length} cards`
          : `Top ${cards.length} cards`
    if (!preserveControls) {
      el('deckViewFilter').value = ''
      el('deckViewType').value = ''
      el('deckViewSort').value = numberCards < 0 ? 'name' : 'order'
      el('deckViewGroup').checked = false
      el('deckViewShuffleOnClose').checked = numberCards < 0
      for (const btn of el('deckViewColors').querySelectorAll('button')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.color === ''))
      }
    }
    renderDeckView()
    if (!el('deckViewDialog').open) el('deckViewDialog').showModal()
  }

  async function moveFromDeckView(c, targetZone, extra = {}) {
    const game = getGame()
    if (!canPlay()) return
    const res = await runGameCmd(
      window.trice.game.moveCard(game.gameId, {
        startPlayerId: game.meId,
        startZone: 'deck',
        cardId: c.id,
        targetPlayerId: extra.targetPlayerId ?? game.meId,
        targetZone,
        x: extra.x ?? (targetZone === 'table' ? -1 : 0),
        y: extra.y ?? 0,
        faceDown: extra.faceDown,
        tapped: extra.tapped,
      }),
      extra.toast || '',
    )
    if (res?.ok && el('deckViewDialog').open && activeDeckView) {
      const nextCount =
        activeDeckView.numberCards > 0
          ? Math.max(0, activeDeckView.numberCards - 1)
          : activeDeckView.numberCards
      if (nextCount === 0) el('deckViewDialog').close()
      else
        await openDeckView({
          numberCards: nextCount,
          isReversed: activeDeckView.isReversed,
          preserveControls: true,
        })
    }
  }

  function openDeckCardMenu(c, x, y) {
    const stackLabel = getGame().commander ? 'Command Zone' : 'Stack'
    const playerItems = moveToPlayerMenuItems(x, y, {
      title: c.name || 'card',
      onSelect: (player, _side, zone, extra) =>
        moveFromDeckView(c, zone, { ...extra, targetPlayerId: player.id }),
    })
    showContextMenu(x, y, [
      { header: c.name || 'Library card' },
      { label: 'Play to Battlefield', onClick: () => moveFromDeckView(c, 'table') },
      { label: 'Play Face Down', onClick: () => moveFromDeckView(c, 'table', { faceDown: true }) },
      { label: 'Put into Hand', onClick: () => moveFromDeckView(c, 'hand') },
      { label: `Move to ${stackLabel}`, onClick: () => moveFromDeckView(c, 'stack') },
      'sep',
      { label: 'Move to Graveyard', onClick: () => moveFromDeckView(c, 'grave') },
      { label: 'Move to Exile', onClick: () => moveFromDeckView(c, 'rfg') },
      { label: 'Move to commander reserve', onClick: () => moveFromDeckView(c, 'sb') },
      { label: 'Move to Top of Library', onClick: () => moveFromDeckView(c, 'deck', { x: 0 }) },
      { label: 'Move to Bottom of Library', onClick: () => moveFromDeckView(c, 'deck', { x: -1 }) },
      ...(playerItems.length ? ['sep', ...playerItems] : []),
    ])
  }

  el('deckViewFilter').oninput = () => renderDeckView()
  el('deckViewSort').onchange = () => renderDeckView()
  el('deckViewType').onchange = () => renderDeckView()
  el('deckViewGroup').onchange = () => renderDeckView()
  el('deckViewColors').onclick = (e) => {
    const btn = e.target.closest('button[data-color]')
    if (!btn || !activeDeckView) return
    activeDeckView.colorFilter = btn.dataset.color
    for (const other of el('deckViewColors').querySelectorAll('button')) {
      other.setAttribute('aria-pressed', String(other === btn))
    }
    renderDeckView()
  }
  el('deckViewShuffle').onclick = async () => {
    const game = getGame()
    if (!canPlay()) return
    if (activeDeckView) activeDeckView.shuffled = true
    el('deckViewDialog').close()
    await runGameCmd(window.trice.game.shuffle(game.gameId))
  }
  el('deckViewDialog').onclose = () => {
    closeContextMenu()
    const shouldShuffle = activeDeckView && !activeDeckView.shuffled && el('deckViewShuffleOnClose').checked
    activeDeckView = null
    if (shouldShuffle && canPlay()) {
      runGameCmd(window.trice.game.shuffle(getGame().gameId))
    }
  }

  // --- Right-click Context Menus ---
  function openDeckMenu(x, y) {
    const game = getGame()
    if (!canPlay()) {
      showContextMenu(x, y, [{ header: 'Library' }, { label: 'Draw card', onClick: () => draw(0) }])
      return
    }
    showContextMenu(x, y, [
      { header: `Library (${game.players[0]?.deck ?? 0})` },
      { label: 'Draw card', shortcut: 'Ctrl+D', onClick: () => el('drawBtn').click() },
      {
        label: 'Draw multiple cards…',
        shortcut: 'Ctrl+E',
        onClick: async () => {
          const val = await askValue({
            meta: 'Library',
            title: 'Draw cards',
            label: 'Number of cards',
            value: 3,
            type: 'number',
            min: 1,
            max: 99,
          })
          if (val != null) runGameCmd(window.trice.game.drawCards(game.gameId, Number(val) || 1))
        },
      },
      {
        label: 'Undo last draw',
        shortcut: 'Ctrl+Shift+D',
        onClick: () => runGameCmd(window.trice.game.undoDraw(game.gameId)),
      },
      'sep',
      { label: 'Shuffle library', shortcut: 'Ctrl+S', onClick: () => el('shuffleBtn').click() },
      {
        label: 'Mulligan…',
        shortcut: 'Ctrl+M',
        onClick: async () => {
          const val = await askValue({
            meta: 'Library',
            title: 'Take a mulligan',
            label: 'Draw how many cards?',
            value: 7,
            type: 'number',
            min: 0,
            max: 99,
            quick: [
              { label: '7', value: 7 },
              { label: '6', value: 6 },
              { label: '5', value: 5 },
              { label: '4', value: 4 },
            ],
          })
          if (val != null) runGameCmd(window.trice.game.mulligan(game.gameId, Number(val)))
        },
      },
      'sep',
      { label: 'View library', shortcut: 'F3', onClick: () => openDeckView({ numberCards: -1 }) },
      { label: 'View commanders', shortcut: 'Ctrl+F3', onClick: () => browse(0, 'stack') },
      {
        label: 'View top cards…',
        shortcut: 'Ctrl+W',
        onClick: async () => {
          const val = await askValue({
            meta: 'Scry / Look',
            title: 'View top cards',
            label: 'How many cards from top?',
            value: 3,
            type: 'number',
            min: 1,
            max: 99,
            quick: [
              { label: '1', value: 1 },
              { label: '2', value: 2 },
              { label: '3', value: 3 },
              { label: '5', value: 5 },
              { label: '7', value: 7 },
            ],
          })
          if (val != null) openDeckView({ numberCards: Math.max(1, Number(val) || 1), isReversed: false })
        },
      },
      {
        label: 'View bottom cards…',
        shortcut: 'Ctrl+Shift+W',
        onClick: async () => {
          const val = await askValue({
            meta: 'Library',
            title: 'View bottom cards',
            label: 'How many cards from bottom?',
            value: 3,
            type: 'number',
            min: 1,
            max: 99,
          })
          if (val != null) openDeckView({ numberCards: Math.max(1, Number(val) || 1), isReversed: true })
        },
      },
      'sep',
      { label: 'Top card → Battlefield', onClick: () => moveTopOfDeck('table') },
      {
        label: 'Top card → Battlefield (Face down)',
        onClick: () => moveTopOfDeck('table', { faceDown: true }),
      },
      { label: 'Top card → Graveyard', shortcut: 'Alt+Y', onClick: () => moveTopOfDeck('grave') },
      { label: 'Top card → Exile', onClick: () => moveTopOfDeck('rfg') },
      ...moveToPlayerMenuItems(x, y, {
        label: 'Top card → Player’s board ▸',
        title: 'top card',
        onSelect: (player, _side, zone, extra) =>
          moveTopOfDeck(zone, { ...extra, targetPlayerId: player.id }),
      }),
      {
        label: 'Mill cards to Graveyard…',
        onClick: async () => {
          const val = await askValue({
            meta: 'Library',
            title: 'Mill to Graveyard',
            label: 'How many cards?',
            value: 3,
            type: 'number',
            min: 1,
            max: 99,
          })
          if (val != null) millCards(Number(val) || 1)
        },
      },
    ])
  }

  function openPileMenu(card, x, y) {
    const game = getGame()
    const isGrave = card.zone === 'grave'
    const zoneLabel = isGrave ? 'Graveyard' : 'Exile'
    const own = canPlay() && card.side === 0
    const pileCards = game.cards.filter((c) => c.side === card.side && c.zone === card.zone)
    const top = pileCards[0]

    const items = [
      { header: `${zoneLabel} (${pileCards.length})` },
      {
        label: `Browse ${zoneLabel}`,
        shortcut: isGrave && card.side === 0 ? 'F4' : undefined,
        onClick: () => browse(card.side, card.zone),
      },
    ]
    if (own && top) {
      items.push(
        'sep',
        { header: `Top: ${top.name || 'Card'}` },
        { label: 'Play top card to Battlefield', onClick: () => moveCardCmd(top, 'table') },
        { label: 'Return top card to Hand', onClick: () => moveCardCmd(top, 'hand') },
        {
          label: isGrave ? 'Move top card to Exile' : 'Move top card to Graveyard',
          onClick: () => moveCardCmd(top, isGrave ? 'rfg' : 'grave'),
        },
        { label: 'Move top card to Top of Library', onClick: () => moveCardCmd(top, 'deck', { x: 0 }) },
        { label: 'Move top card to Bottom of Library', onClick: () => moveCardCmd(top, 'deck', { x: -1 }) },
        ...moveToPlayerMenuItems(x, y, {
          label: 'Move top card to player ▸',
          title: top.name || 'card',
          onSelect: (player, _side, zone, extra) =>
            moveCardCmd(top, zone, { ...extra, targetPlayerId: player.id }),
        }),
      )
    }
    showCardMenuWithRelated(card, x, y, items, { own: true, allowRelated: true })
  }

  function handSortMenuItems() {
    if (!handSort) return []
    const state = handSort.getState?.() || { auto: false, by: 'type' }
    return [
      'sep',
      { label: 'Sort hand by card type', onClick: () => handSort.sortBy('type') },
      { label: 'Sort hand by color', onClick: () => handSort.sortBy('color') },
      {
        label: state.auto
          ? `✓ Auto-sort hand (${state.by === 'color' ? 'Color' : 'Type'})`
          : 'Auto-sort hand',
        onClick: () => handSort.toggleAuto(),
      },
    ]
  }

  function openOpeningHandMenu(x, y, { canSort = true } = {}) {
    if (!handSort) return
    const state = handSort.getState?.() || { auto: false, by: 'type' }
    showContextMenu(x, y, [
      { header: 'Hand sorting' },
      { label: 'Sort hand by card type', disabled: !canSort, onClick: () => handSort.sortBy('type') },
      { label: 'Sort hand by color', disabled: !canSort, onClick: () => handSort.sortBy('color') },
      {
        label: state.auto
          ? `✓ Auto-sort hand (${state.by === 'color' ? 'Color' : 'Type'})`
          : 'Auto-sort hand',
        onClick: () => handSort.toggleAuto(),
      },
    ])
  }

  function openCardMenu(card, x, y) {
    const game = getGame()
    const table = getTable()

    if (card.zone === 'deck') {
      if (card.side === 0) openDeckMenu(x, y)
      return
    }

    // Offline Demo/Practice fallback context menu
    if (!game.interactive) {
      const items = [{ header: card.hidden ? 'Face down card' : card.name || 'Card' }]
      if (card.zone === 'table') {
        items.push({ label: card.tapped ? 'Untap' : 'Tap', onClick: () => tap(card) })
      } else if (!card.hidden) {
        items.push({
          label: 'Play to Battlefield',
          onClick: () => move(card, { x: 0, z: 2 }, null, { side: card.side, zone: 'table', autoPos: true }),
        })
      }
      if (card.side === 0 && card.leader != null && card.zone !== 'stack')
        items.push({
          label: 'Return to command zone',
          onClick: () => move(card, { x: 0, z: 0 }, null, { side: 0, zone: 'stack' }),
        })
      if (!card.hidden) {
        const offlineMoveItems = moveToPlayerMenuItems(x, y, {
          title: card.name || 'card',
          sourceSide: card.side,
          allowTapped: false,
          allowFaceDown: false,
          onSelect: (_player, side, zone) => move(card, { x: 0, z: 0 }, null, { side, zone, autoPos: true }),
        })
        if (offlineMoveItems.length) items.push('sep', ...offlineMoveItems)
      }
      if (!card.hidden && card.zone === 'table' && spawnLocalToken) {
        items.push({ label: 'Clone as token', onClick: () => cloneCardAsToken(card) })
      }
      if (!card.hidden) items.push({ label: 'Inspect card', onClick: () => table.inspect(card) })
      if (card.side === 0 && card.zone === 'hand' && !card.hidden) items.push(...handSortMenuItems())
      showCardMenuWithRelated(card, x, y, items, {
        own: card.side === 0,
        allowRelated: Boolean(spawnLocalToken),
      })
      return
    }

    const own = canPlay() && card.ownerId === game.meId
    if (!own) {
      const items = [{ header: card.hidden ? 'Face down card' : card.name || 'Card' }]
      if (!card.hidden && !card.faceDown && canPlay() && card.zone === 'table') {
        items.push({ label: 'Clone as token', shortcut: 'Ctrl+J', onClick: () => cloneCardAsToken(card) })
      }
      if (!card.hidden) items.push({ label: 'Inspect card', onClick: () => table.inspect(card) })
      items.push({ label: 'Browse player zones', onClick: () => browse(card.side, card.zone) })
      showCardMenuWithRelated(card, x, y, items, { own: false, allowRelated: canPlay() })
      return
    }

    const title = card.faceDown ? 'Face down permanent' : card.name || 'Card'
    const stackLabel = game.commander ? 'Command Zone' : 'Stack'
    const items = [{ header: title }]
    const toPlayerItems = moveToPlayerMenuItems(x, y, {
      title,
      onSelect: (player, _side, zone, extra) =>
        moveCardCmd(card, zone, { ...extra, targetPlayerId: player.id }),
    })

    if (card.zone === 'table') {
      items.push(
        { label: card.tapped ? 'Untap' : 'Tap', shortcut: 'Dbl-click', onClick: () => tap(card) },
        {
          label: card.attacking ? 'Stop attacking' : 'Toggle attacking',
          onClick: () =>
            runGameCmd(
              window.trice.game.setCardAttr(game.gameId, {
                zone: 'table',
                cardId: card.cardId,
                attribute: 'AttrAttacking',
                value: card.attacking ? '0' : '1',
              }),
            ),
        },
        {
          label: card.locked ? 'Allow untap' : 'Doesn’t untap',
          onClick: () =>
            runGameCmd(
              window.trice.game.setCardAttr(game.gameId, {
                zone: 'table',
                cardId: card.cardId,
                attribute: 'AttrDoesntUntap',
                value: card.locked ? '0' : '1',
              }),
            ),
        },
        {
          label: card.faceDown ? 'Flip face up' : 'Flip face down',
          onClick: () =>
            runGameCmd(
              window.trice.game.flipCard(game.gameId, {
                zone: 'table',
                cardId: card.cardId,
                faceDown: !card.faceDown,
              }),
            ),
        },
        'sep',
        {
          label: 'Add counter (+1)',
          shortcut: 'Ctrl+.',
          onClick: () =>
            runGameCmd(
              window.trice.game.incCardCounter(game.gameId, {
                zone: 'table',
                cardId: card.cardId,
                counterId: 0,
                delta: 1,
              }),
            ),
        },
        {
          label: 'Remove counter (−1)',
          shortcut: 'Ctrl+,',
          onClick: () =>
            runGameCmd(
              window.trice.game.incCardCounter(game.gameId, {
                zone: 'table',
                cardId: card.cardId,
                counterId: 0,
                delta: -1,
              }),
            ),
        },
        { label: 'Set counters…', onClick: () => promptSetCounter(card) },
        { label: 'Set P/T…', shortcut: 'Ctrl+P', onClick: () => promptEditPt(card) },
        { label: 'Set annotation…', shortcut: 'Alt+N', onClick: () => promptEditAnnotation(card) },
        'sep',
        { label: 'Attach to card…', onClick: () => startAttach(card) },
        ...(card.parent
          ? [
              {
                label: 'Unattach',
                onClick: () =>
                  runGameCmd(
                    window.trice.game.attachCard(game.gameId, {
                      startZone: 'table',
                      cardId: card.cardId,
                    }),
                  ),
              },
            ]
          : []),
        { label: 'Clone as token', shortcut: 'Ctrl+J', onClick: () => cloneCardAsToken(card) },
        'sep',
        { label: 'Return to Hand', onClick: () => moveCardCmd(card, 'hand') },
        { label: `Move to ${stackLabel}`, onClick: () => moveCardCmd(card, 'stack') },
        { label: 'Move to Graveyard', shortcut: 'Ctrl+Del', onClick: () => moveCardCmd(card, 'grave') },
        { label: 'Move to Exile', onClick: () => moveCardCmd(card, 'rfg') },
        { label: 'Move to commander reserve', onClick: () => moveCardCmd(card, 'sb') },
        { label: 'Move to Top of Library', onClick: () => moveCardCmd(card, 'deck', { x: 0 }) },
        {
          label: 'Move to Bottom of Library',
          shortcut: 'Ctrl+B',
          onClick: () => moveCardCmd(card, 'deck', { x: -1 }),
        },
        ...(toPlayerItems.length ? ['sep', ...toPlayerItems] : []),
        'sep',
        { label: 'Inspect card', onClick: () => table.inspect(card) },
      )
    } else if (card.zone === 'hand') {
      items.push(
        { label: 'Play to Battlefield', shortcut: 'Dbl-click', onClick: () => moveCardCmd(card, 'table') },
        { label: 'Play Face Down', onClick: () => moveCardCmd(card, 'table', { faceDown: true }) },
        { label: 'Play Tapped', onClick: () => moveCardCmd(card, 'table', { tapped: true }) },
        'sep',
        { label: `Move to ${stackLabel}`, onClick: () => moveCardCmd(card, 'stack') },
        { label: 'Move to Graveyard', shortcut: 'Ctrl+Del', onClick: () => moveCardCmd(card, 'grave') },
        { label: 'Move to Exile', onClick: () => moveCardCmd(card, 'rfg') },
        { label: 'Move to commander reserve', onClick: () => moveCardCmd(card, 'sb') },
        { label: 'Move to Top of Library', onClick: () => moveCardCmd(card, 'deck', { x: 0 }) },
        {
          label: 'Move to Bottom of Library',
          shortcut: 'Ctrl+B',
          onClick: () => moveCardCmd(card, 'deck', { x: -1 }),
        },
        ...(toPlayerItems.length ? ['sep', ...toPlayerItems] : []),
        'sep',
        { label: 'Inspect card', onClick: () => table.inspect(card) },
        ...handSortMenuItems(),
      )
    } else {
      // Graveyard, Exile, Stack/Command Zone, or Sideboard card
      items.push(
        { label: 'Play to Battlefield', onClick: () => moveCardCmd(card, 'table') },
        { label: 'Play Face Down', onClick: () => moveCardCmd(card, 'table', { faceDown: true }) },
        { label: 'Move to Hand', onClick: () => moveCardCmd(card, 'hand') },
        'sep',
        ...(card.zone !== 'stack'
          ? [{ label: `Move to ${stackLabel}`, onClick: () => moveCardCmd(card, 'stack') }]
          : []),
        ...(card.zone !== 'grave'
          ? [{ label: 'Move to Graveyard', onClick: () => moveCardCmd(card, 'grave') }]
          : []),
        ...(card.zone !== 'rfg' ? [{ label: 'Move to Exile', onClick: () => moveCardCmd(card, 'rfg') }] : []),
        ...(card.zone !== 'sb'
          ? [{ label: 'Move to commander reserve', onClick: () => moveCardCmd(card, 'sb') }]
          : []),
        { label: 'Move to Top of Library', onClick: () => moveCardCmd(card, 'deck', { x: 0 }) },
        { label: 'Move to Bottom of Library', onClick: () => moveCardCmd(card, 'deck', { x: -1 }) },
        ...(toPlayerItems.length ? ['sep', ...toPlayerItems] : []),
        'sep',
        { label: 'Inspect card', onClick: () => table.inspect(card) },
      )
    }

    showCardMenuWithRelated(card, x, y, items, { own: true, allowRelated: true })
  }

  function openMultiCardMenu(cards, x, y) {
    const game = getGame()
    const table = getTable()
    const list = (cards || []).filter((c) => c && c.side === 0)
    if (!list.length) return
    if (list.length === 1) {
      handleTableContext(list[0], x, y)
      return
    }
    const tableCards = list.filter((c) => c.zone === 'table')
    const nonTable = list.filter((c) => c.zone !== 'table')
    const stackLabel = game.commander ? 'Command Zone' : 'Stack'
    const items = [{ header: `${list.length} cards selected` }]

    if (!game.interactive) {
      if (tableCards.length) {
        const shouldTap = tableCards.some((c) => !c.tapped)
        items.push({
          label: shouldTap ? `Tap all (${tableCards.length})` : `Untap all (${tableCards.length})`,
          onClick: () => {
            for (const c of tableCards) {
              if (Boolean(c.tapped) !== shouldTap) tap(c)
            }
          },
        })
      }
      if (nonTable.length) {
        items.push({
          label: `Play all to Battlefield (${nonTable.length})`,
          onClick: () => {
            if (moveMany) moveMany(nonTable, { x: 0, z: 2 }, null, { side: 0, zone: 'table', autoPos: true })
            else
              nonTable.forEach((c) =>
                move(c, { x: 0, z: 2 }, null, { side: 0, zone: 'table', autoPos: true }),
              )
            table.clearSelection?.()
          },
        })
      }
      const offlineMultiMove = moveToPlayerMenuItems(x, y, {
        label: 'Move all to player ▸',
        title: `${list.length} cards`,
        allowTapped: false,
        allowFaceDown: false,
        onSelect: (_player, side, zone) => {
          if (moveMany) moveMany(list, { x: 0, z: 0 }, null, { side, zone, autoPos: true })
          else list.forEach((c) => move(c, { x: 0, z: 0 }, null, { side, zone, autoPos: true }))
          table.clearSelection?.()
        },
      })
      if (offlineMultiMove.length) items.push('sep', ...offlineMultiMove)
      items.push('sep', {
        label: 'Clear selection',
        shortcut: 'Esc',
        onClick: () => table.clearSelection?.(),
      })
      showContextMenu(x, y, items)
      return
    }

    const owned = list.filter((c) => c.ownerId === game.meId)
    if (!canPlay() || !owned.length) {
      items.push({ label: 'Clear selection', shortcut: 'Esc', onClick: () => table.clearSelection?.() })
      showContextMenu(x, y, items)
      return
    }

    const ownedTable = owned.filter((c) => c.zone === 'table')
    const ownedNonTable = owned.filter((c) => c.zone !== 'table')

    if (ownedTable.length) {
      const shouldTap = ownedTable.some((c) => !c.tapped)
      const shouldAttack = ownedTable.some((c) => !c.attacking)
      const shouldFlipDown = ownedTable.some((c) => !c.faceDown)
      items.push(
        {
          label: shouldTap ? `Tap all (${ownedTable.length})` : `Untap all (${ownedTable.length})`,
          shortcut: 'Dbl-click',
          onClick: () => {
            for (const c of ownedTable) {
              runGameCmd(
                window.trice.game.setCardAttr(game.gameId, {
                  zone: 'table',
                  cardId: c.cardId,
                  attribute: 'AttrTapped',
                  value: shouldTap ? '1' : '0',
                }),
              )
            }
          },
        },
        {
          label: shouldAttack ? 'Toggle attacking (all)' : 'Stop attacking (all)',
          onClick: () => {
            for (const c of ownedTable) {
              runGameCmd(
                window.trice.game.setCardAttr(game.gameId, {
                  zone: 'table',
                  cardId: c.cardId,
                  attribute: 'AttrAttacking',
                  value: shouldAttack ? '1' : '0',
                }),
              )
            }
          },
        },
        {
          label: shouldFlipDown ? 'Flip all face down' : 'Flip all face up',
          onClick: () => {
            for (const c of ownedTable) {
              runGameCmd(
                window.trice.game.flipCard(game.gameId, {
                  zone: 'table',
                  cardId: c.cardId,
                  faceDown: shouldFlipDown,
                }),
              )
            }
          },
        },
        'sep',
        {
          label: 'Add counter (+1) to all',
          shortcut: 'Ctrl+.',
          onClick: () => {
            for (const c of ownedTable) {
              runGameCmd(
                window.trice.game.incCardCounter(game.gameId, {
                  zone: 'table',
                  cardId: c.cardId,
                  counterId: 0,
                  delta: 1,
                }),
              )
            }
          },
        },
        {
          label: 'Remove counter (−1) from all',
          shortcut: 'Ctrl+,',
          onClick: () => {
            for (const c of ownedTable) {
              runGameCmd(
                window.trice.game.incCardCounter(game.gameId, {
                  zone: 'table',
                  cardId: c.cardId,
                  counterId: 0,
                  delta: -1,
                }),
              )
            }
          },
        },
        'sep',
      )
    }

    if (ownedNonTable.length) {
      items.push(
        {
          label: `Play all to Battlefield (${ownedNonTable.length})`,
          shortcut: ownedTable.length ? undefined : 'Dbl-click',
          onClick: () => {
            for (const c of ownedNonTable) moveCardCmd(c, 'table')
            table.clearSelection?.()
          },
        },
        {
          label: `Play all Face Down (${ownedNonTable.length})`,
          onClick: () => {
            for (const c of ownedNonTable) moveCardCmd(c, 'table', { faceDown: true })
            table.clearSelection?.()
          },
        },
        'sep',
      )
    }

    const moveAll = (zone, extra = {}) => {
      const crossPlayer = extra.targetPlayerId != null && extra.targetPlayerId !== game.meId
      for (const c of owned) {
        if (!crossPlayer && c.zone === zone && zone !== 'deck') continue
        moveCardCmd(c, zone, { ...extra, toast: '' })
      }
      if (extra.toast) toast(extra.toast.replace(/^Moved to /, `Moved ${owned.length} cards to `))
      table.clearSelection?.()
    }

    const multiToPlayer = moveToPlayerMenuItems(x, y, {
      label: 'Move all to player ▸',
      title: `${owned.length} cards`,
      onSelect: (player, _side, zone, extra) => moveAll(zone, { ...extra, targetPlayerId: player.id }),
    })

    if (owned.some((c) => c.zone !== 'hand')) {
      items.push({ label: 'Return all to Hand', onClick: () => moveAll('hand') })
    }
    if (owned.some((c) => c.zone !== 'stack')) {
      items.push({ label: `Move all to ${stackLabel}`, onClick: () => moveAll('stack') })
    }
    items.push(
      { label: 'Move all to Graveyard', shortcut: 'Ctrl+Del', onClick: () => moveAll('grave') },
      { label: 'Move all to Exile', onClick: () => moveAll('rfg') },
      { label: 'Move all to commander reserve', onClick: () => moveAll('sb') },
      { label: 'Move all to Top of Library', onClick: () => moveAll('deck', { x: 0 }) },
      {
        label: 'Move all to Bottom of Library',
        shortcut: 'Ctrl+B',
        onClick: () => moveAll('deck', { x: -1 }),
      },
      ...(multiToPlayer.length ? ['sep', ...multiToPlayer] : []),
      'sep',
      { label: 'Clear selection', shortcut: 'Esc', onClick: () => table.clearSelection?.() },
    )

    showContextMenu(x, y, items)
  }

  function handleTableContext(card, x, y) {
    if (card.zone === 'deck') {
      if (card.side === 0) openDeckMenu(x, y)
      return
    }
    if (card.zone === 'grave' || card.zone === 'rfg') {
      openPileMenu(card, x, y)
      return
    }
    openCardMenu(card, x, y)
  }

  // --- Token Autocomplete Dialog ---
  async function refreshTokenList(query = '') {
    const listEl = el('tkSuggestions')
    if (!window.trice?.tokens) {
      listEl.hidden = true
      return
    }
    const items = await window.trice.tokens(query, 35)
    listEl.replaceChildren()
    listEl.hidden = !items.length
    for (const t of items) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'token-item'
      b.setAttribute(
        'aria-selected',
        String(selectedTokenProviderId && t.providerId === selectedTokenProviderId),
      )
      const rawColors = t.colors ?? t.color ?? ''
      const meta = [t.pt, rawColors ? String(rawColors).toUpperCase() : '', t.type]
        .filter(Boolean)
        .join(' · ')
      const title = document.createElement('strong')
      title.textContent = t.name
      const sub = document.createElement('span')
      sub.textContent = meta
      b.append(title, sub)
      b.onclick = () => {
        el('tkName').value = t.name
        el('tkPt').value = t.pt || ''
        el('tkColor').value = tokenColorCode(rawColors)
        selectedTokenProviderId = t.providerId || ''
        for (const other of listEl.querySelectorAll('.token-item'))
          other.setAttribute('aria-selected', String(other === b))
      }
      listEl.append(b)
    }
  }

  function openTokenDialog() {
    if (!canPlay()) return
    selectedTokenProviderId = ''
    el('tkName').value = ''
    el('tkPt').value = ''
    el('tkColor').value = ''
    el('tkNote').value = ''
    refreshTokenList('')
    el('tokenDialog').showModal()
    el('tkName').focus()
  }

  el('tkName').oninput = () => {
    selectedTokenProviderId = ''
    refreshTokenList(el('tkName').value)
  }

  el('tokenForm').onsubmit = async (e) => {
    e.preventDefault()
    const game = getGame()
    if (!canPlay()) return
    const name = el('tkName').value.trim()
    let providerId = selectedTokenProviderId
    if (!providerId && window.trice?.tokens) {
      const exact = (await window.trice.tokens(name, 5)).find(
        (t) =>
          t.name.toLowerCase() === name.toLowerCase() ||
          t.name.toLowerCase() === (name + ' token').toLowerCase(),
      )
      if (exact?.providerId) providerId = exact.providerId
    }
    el('tokenDialog').close()
    await runGameCmd(
      window.trice.game.createToken(game.gameId, {
        name,
        pt: el('tkPt').value.trim(),
        color: el('tkColor').value,
        annotation: el('tkNote').value.trim(),
        providerId,
      }),
    )
    selectedTokenProviderId = ''
  }

  return {
    handleTableContext,
    openCardMenu,
    openMultiCardMenu,
    openOpeningHandMenu,
    openDeckView,
    openTokenDialog,
    cloneCardAsToken,
    moveTopOfDeck,
    tryCompleteAttach,
    closeContextMenu,
    refreshDeckArt: (card, img) => {
      if (!el('deckViewDialog').open) return
      for (const pic of el('deckViewCards').querySelectorAll('img')) {
        if (pic.dataset.name === card.name && pic.dataset.print === card.print) {
          pic.src = img.src || img.toDataURL()
        }
      }
    },
  }
}
