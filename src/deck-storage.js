// Unified Deck Storage & Picker modal controller (works from Main Menu, Pre-game, Practice, and Deck Editor).
import { createEmptyDeck, deckCounts, serializeCod } from './cod.js'
import { allCards } from './commander.js'
import { formatImportSummary, normalizeFolder, parseDeckBatch, readDroppedDeckItems } from './deck-import.js'
import { isUntouchedBlank } from './deck-library.js'
import { button, node } from './brew.js'

const FOLDER_ALL = '__all__'
const FOLDER_FAVORITES = '__favorites__'
const FOLDER_UNFILED = '__unfiled__'

export function createDeckStorage({
  el,
  lib,
  ready,
  toast,
  getGame,
  onEditRecord,
  onPracticeRecord,
  onSubmitServerRecord,
  onOpenEditor,
  onOpenPod,
}) {
  let mode = 'manage' // 'manage' | 'server' | 'practice'
  let activeFolder = FOLDER_ALL
  let confirmDeleteId = null
  let confirmFolderDelete = false
  let importing = false
  let dragDepth = 0
  let lastReport = null

  const images = new Map()
  function picture(name, print = '') {
    const k = JSON.stringify([name, print])
    if (images.has(k)) return images.get(k)
    if (images.size >= 140) images.delete(images.keys().next().value)
    const req = window.trice
      ?.picture?.(name, print)
      .catch(() => null)
      .then((url) => {
        if (!url) images.delete(k)
        return url
      })
    if (!req) return Promise.resolve(null)
    images.set(k, req)
    return req
  }

  const visibleArt =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          for (const { target, isIntersecting } of entries) {
            if (!isIntersecting || !target.isConnected) continue
            visibleArt.unobserve(target)
            const { name, print } = target.dataset
            picture(name, print).then((url) => {
              if (url && target.isConnected) {
                target.src = url
                target.classList.add('loaded')
              }
            })
          }
        })
      : null

  function clearImages(container) {
    if (visibleArt) {
      for (const img of container.querySelectorAll('img')) visibleArt.unobserve(img)
    }
    container.replaceChildren()
  }

  function coverImage(card, print = card.print || '') {
    const img = new Image()
    img.alt = ''
    img.dataset.name = card.name
    img.dataset.print = print
    if (visibleArt) visibleArt.observe(img)
    else {
      picture(card.name, print).then((url) => {
        if (url && img.isConnected) {
          img.src = url
          img.classList.add('loaded')
        }
      })
    }
    return img
  }

  function canSubmitServer() {
    const game = getGame?.()
    return Boolean(game?.interactive && game?.gameId != null && !game?.started && !game?.spectating)
  }

  function visibleRecords() {
    const all = [...lib.records.values()]
    if (all.length === 1 && isUntouchedBlank(all[0])) return []
    return all
  }

  function updateHeaderCopy() {
    const total = visibleRecords().length
    const meta = el('dlMeta')
    const title = el('dlTitle')
    const sub = el('dlSub')
    const newBtn = el('dlNewBtn')
    const podBtn = el('dlPodBtn')
    const editorBtn = el('dlEditorBtn')
    const playableCount = lib.playableRecords().length

    const countLabel = total === 1 ? '1 stored deck' : `${total} stored decks`
    meta.textContent = `Deck storage · ${countLabel}`
    if (mode === 'server') {
      title.textContent = 'Choose deck for match'
      sub.textContent =
        'Pick a stored deck to submit immediately, or import files or an entire folder into storage.'
      newBtn.hidden = true
      editorBtn.hidden = false
      podBtn.hidden = true
    } else if (mode === 'practice') {
      title.textContent = 'Choose deck to practice'
      sub.textContent =
        'Pick a stored deck to play on the 3D table, or import files or an entire folder into storage.'
      newBtn.hidden = true
      editorBtn.hidden = false
      podBtn.hidden = playableCount < 2
    } else {
      title.textContent = 'My decks'
      sub.textContent =
        'Stored locally on this device for instant use in live games, practice, and the deck editor. Drag files or a folder here to import.'
      newBtn.hidden = false
      editorBtn.hidden = true
      podBtn.hidden = true
    }
  }

  function renderReport() {
    const box = el('dlReport')
    box.replaceChildren()
    if (!lastReport) {
      box.hidden = true
      return
    }
    box.hidden = false
    const top = node('div', '', 'dl-report-head')
    top.append(node('span', formatImportSummary(lastReport)))
    const dismiss = button(
      '×',
      () => {
        lastReport = null
        renderReport()
      },
      'Dismiss import summary',
    )
    dismiss.className = 'dl-report-close'
    dismiss.setAttribute('aria-label', 'Dismiss import summary')
    top.append(dismiss)
    box.append(top)

    if (lastReport.skipped?.length) {
      const details = node('details', '', 'dl-report-skipped')
      details.append(
        node(
          'summary',
          `Skipped ${lastReport.skipped.length} ${lastReport.skipped.length === 1 ? 'file' : 'files'}`,
        ),
      )
      const list = node('ul')
      for (const item of lastReport.skipped.slice(0, 30)) {
        list.append(node('li', `${item.name}: ${item.reason}`))
      }
      if (lastReport.skipped.length > 30) {
        list.append(node('li', `…and ${lastReport.skipped.length - 30} more`))
      }
      details.append(list)
      box.append(details)
    }
  }

  function renderFolderBar() {
    const bar = el('dlFolders')
    const datalist = el('dlFolderOptions')
    bar.replaceChildren()
    datalist.replaceChildren()

    const { folders, unfiledCount, favoriteCount, totalCount } = lib.listFolders()
    for (const f of folders) {
      const opt = document.createElement('option')
      opt.value = f.name
      datalist.append(opt)
    }

    if (
      activeFolder !== FOLDER_ALL &&
      activeFolder !== FOLDER_FAVORITES &&
      activeFolder !== FOLDER_UNFILED &&
      !folders.some((f) => f.name === activeFolder)
    ) {
      activeFolder = FOLDER_ALL
      confirmFolderDelete = false
    }
    if (activeFolder === FOLDER_FAVORITES && !favoriteCount) activeFolder = FOLDER_ALL
    if (activeFolder === FOLDER_UNFILED && !unfiledCount) activeFolder = FOLDER_ALL

    if (!totalCount) {
      bar.hidden = true
      return
    }
    bar.hidden = false

    const makeChip = (value, label, count) => {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = 'dl-folder-chip'
      chip.setAttribute('aria-pressed', String(activeFolder === value))
      chip.append(node('span', label), node('small', String(count)))
      chip.onclick = () => {
        activeFolder = value
        confirmDeleteId = null
        confirmFolderDelete = false
        render()
      }
      return chip
    }

    bar.append(makeChip(FOLDER_ALL, 'All decks', totalCount))
    if (favoriteCount) bar.append(makeChip(FOLDER_FAVORITES, '★ Favorites', favoriteCount))
    for (const f of folders) bar.append(makeChip(f.name, f.name, f.count))
    if (folders.length && unfiledCount) bar.append(makeChip(FOLDER_UNFILED, 'Unfiled', unfiledCount))

    if (
      mode === 'manage' &&
      activeFolder !== FOLDER_ALL &&
      activeFolder !== FOLDER_FAVORITES &&
      activeFolder !== FOLDER_UNFILED
    ) {
      const folderRecords = visibleRecords().filter((r) => normalizeFolder(r.deck.folder) === activeFolder)
      if (folderRecords.length) {
        const spacer = node('div', '', 'dl-folder-actions')
        if (confirmFolderDelete) {
          const confirmBtn = button(
            `Delete ${folderRecords.length} ${folderRecords.length === 1 ? 'deck' : 'decks'}`,
            () => {
              const removedCount = folderRecords.length
              const folderLabel = activeFolder
              const replacement = lib.removeMany(folderRecords.map((r) => r.id))
              confirmFolderDelete = false
              activeFolder = FOLDER_ALL
              if (replacement) onEditRecord?.(lib.active, { silent: true })
              toast(`Removed ${removedCount} decks from "${folderLabel}"`)
              render()
            },
            `Permanently remove all decks in folder ${activeFolder}`,
          )
          confirmBtn.classList.add('danger')
          spacer.append(
            confirmBtn,
            button(
              'Cancel',
              () => {
                confirmFolderDelete = false
                renderFolderBar()
              },
              'Keep folder decks',
            ),
          )
        } else {
          const delBtn = button(
            'Remove folder',
            () => {
              confirmFolderDelete = true
              renderFolderBar()
            },
            `Remove all ${folderRecords.length} decks in "${activeFolder}"`,
          )
          delBtn.classList.add('danger')
          spacer.append(delBtn)
        }
        bar.append(spacer)
      }
    }
  }

  function filteredAndSorted() {
    const q = el('dlSearch').value.trim().toLowerCase()
    const sortBy = el('dlSort').value || 'recent'
    const list = visibleRecords().filter((r) => {
      const d = r.deck
      const folder = normalizeFolder(d.folder)
      if (activeFolder === FOLDER_FAVORITES && !d.favorite) return false
      if (activeFolder === FOLDER_UNFILED && folder) return false
      if (
        activeFolder !== FOLDER_ALL &&
        activeFolder !== FOLDER_FAVORITES &&
        activeFolder !== FOLDER_UNFILED &&
        folder !== activeFolder
      ) {
        return false
      }
      if (!q) return true
      const haystack = [d.name, folder, ...(d.side || []).map((c) => c.name), ...(d.tags || [])]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })

    list.sort((a, b) => {
      const favDiff = Number(!!b.deck.favorite) - Number(!!a.deck.favorite)
      if (favDiff) return favDiff
      if (sortBy === 'name') {
        return String(a.deck.name || '').localeCompare(String(b.deck.name || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      }
      if (sortBy === 'cards') {
        const diff = deckCounts(b.deck).total - deckCounts(a.deck).total
        if (diff) return diff
      }
      return (b.updated || 0) - (a.updated || 0)
    })

    return list
  }

  async function choosePrimaryAction(record) {
    const counts = deckCounts(record.deck)
    if (mode === 'server') {
      if (!counts.main) return toast('Add cards to the main deck first')
      const ok = await onSubmitServerRecord?.(record)
      if (ok) el('deckLibraryDialog').close()
      return
    }
    if (mode === 'practice') {
      if (!counts.main) return toast('Add cards to the main deck first')
      el('deckLibraryDialog').close()
      onPracticeRecord?.(record)
      return
    }
    el('deckLibraryDialog').close()
    onEditRecord?.(record)
  }

  function renderGrid() {
    const grid = el('dlGrid')
    clearImages(grid)
    const all = visibleRecords()

    if (!all.length) {
      const empty = node('div', '', 'empty-state dl-empty')
      empty.append(
        node('h3', 'No decks stored yet'),
        node(
          'p',
          'Import an entire folder of Cockatrice (.cod) or text decklists, pick individual files, or build a new deck.',
        ),
      )
      const actions = node('div', '', 'dl-empty-actions')
      const folderBtn = button(
        'Import deck folder',
        () => importFolder(),
        'Scan a folder and its subfolders for .cod, .txt, and .dec decks',
      )
      folderBtn.classList.add('primary')
      const filesBtn = button(
        'Import deck files',
        () => importFiles(),
        'Select one or more .cod, .txt, or .dec deck files to store',
      )
      const buildBtn = button(
        'Create new deck',
        () => {
          el('deckLibraryDialog').close()
          onOpenEditor?.(createEmptyDeck())
        },
        'Open a blank deck in the deck editor',
      )
      actions.append(folderBtn, filesBtn, buildBtn)
      empty.append(actions)
      grid.append(empty)
      return
    }

    const list = filteredAndSorted()
    if (!list.length) {
      const empty = node('div', '', 'empty-state dl-empty')
      empty.append(
        node('h3', 'No matching decks'),
        node('p', 'Try a different search term or switch back to All decks.'),
      )
      grid.append(empty)
      return
    }

    const livePreGame = canSubmitServer()
    for (const r of list) {
      const d = r.deck
      const counts = deckCounts(d)
      const playable = counts.main > 0
      const tile = node('article', '', 'dl-card' + (r === lib.active ? ' active' : ''))

      const coverCard = allCards(d).find((c) => c.name === d.bannerCard) || d.side?.[0] || d.main?.[0]
      const hero = document.createElement('button')
      hero.type = 'button'
      hero.className = 'dl-card-hero'
      hero.disabled = mode !== 'manage' && !playable
      hero.title =
        mode === 'server'
          ? playable
            ? `Submit ${d.name} to the current match`
            : 'Deck has no mainboard cards'
          : mode === 'practice'
            ? playable
              ? `Launch solo practice with ${d.name}`
              : 'Deck has no mainboard cards'
            : `Open ${d.name} in the deck editor`
      hero.onclick = () => choosePrimaryAction(r)

      const artWrap = node('div', '', 'dl-card-art')
      if (coverCard) {
        const printId =
          coverCard.name === d.bannerCard && d.bannerProviderId ? d.bannerProviderId : coverCard.print || ''
        artWrap.append(coverImage(coverCard, printId))
      } else {
        artWrap.append(node('span', 'Empty deck', 'dl-card-art-placeholder'))
      }

      const badges = node('div', '', 'dl-card-badges')
      const countText = counts.side ? `${counts.main} + ${counts.side}` : `${counts.total} cards`
      badges.append(node('span', countText, 'pill muted'))
      if (r === lib.active && mode === 'manage') badges.append(node('span', 'Active', 'pill'))
      artWrap.append(badges)

      const info = node('div', '', 'dl-card-info')
      info.append(node('strong', d.name || 'Untitled Deck', 'dl-card-name'))
      const commanders = (d.side || []).slice(0, 2).map((c) => c.name)
      const metaText = commanders.length
        ? commanders.join(' // ')
        : (normalizeFolder(d.folder) || 'Unfiled') + ' · ' + new Date(r.updated).toLocaleDateString()
      info.append(node('small', metaText, 'dl-card-sub'))
      if (commanders.length) {
        info.append(
          node(
            'small',
            (normalizeFolder(d.folder) || 'Unfiled') + ' · ' + new Date(r.updated).toLocaleDateString(),
            'dl-card-meta',
          ),
        )
      }

      hero.append(artWrap, info)
      tile.append(hero)

      const actions = node('div', '', 'dl-card-actions')
      const favBtn = button(
        d.favorite ? '★' : '☆',
        () => {
          confirmDeleteId = null
          d.favorite = !d.favorite
          lib.persist(r)
          render()
        },
        d.favorite ? 'Remove from favorites' : 'Pin deck to top of storage',
      )
      favBtn.className = 'action dl-icon-btn' + (d.favorite ? ' fav' : '')
      favBtn.setAttribute('aria-label', favBtn.title + ' · ' + d.name)

      if (mode === 'server') {
        const useBtn = button(
          'Use in game',
          () => choosePrimaryAction(r),
          playable ? `Submit ${d.name} to this match` : 'Add cards to the main deck first',
        )
        useBtn.classList.add('primary')
        useBtn.disabled = !playable
        const editBtn = button(
          'Edit',
          () => {
            el('deckLibraryDialog').close()
            onEditRecord?.(r)
          },
          `Edit ${d.name} in the deck editor`,
        )
        actions.append(useBtn, editBtn, favBtn)
      } else if (mode === 'practice') {
        const playBtn = button(
          'Practice',
          () => choosePrimaryAction(r),
          playable ? `Practice ${d.name} on the 3D table` : 'Add cards to the main deck first',
        )
        playBtn.classList.add('primary')
        playBtn.disabled = !playable
        const editBtn = button(
          'Edit',
          () => {
            el('deckLibraryDialog').close()
            onEditRecord?.(r)
          },
          `Edit ${d.name} in the deck editor`,
        )
        actions.append(playBtn, editBtn, favBtn)
      } else {
        if (livePreGame) {
          const useBtn = button(
            'Use in game',
            async () => {
              if (!playable) return toast('Add cards to the main deck first')
              const ok = await onSubmitServerRecord?.(r)
              if (ok) el('deckLibraryDialog').close()
            },
            playable ? `Submit ${d.name} to your active pre-game table` : 'Add cards to main deck first',
          )
          useBtn.classList.add('primary')
          useBtn.disabled = !playable
          actions.append(useBtn)
        }
        const practiceBtn = button(
          'Practice',
          () => {
            if (!playable) return toast('Add cards to the main deck first')
            el('deckLibraryDialog').close()
            onPracticeRecord?.(r)
          },
          playable ? `Launch solo practice with ${d.name}` : 'Add cards to main deck first',
        )
        practiceBtn.disabled = !playable
        const editBtn = button(
          'Edit',
          () => {
            el('deckLibraryDialog').close()
            onEditRecord?.(r)
          },
          `Open ${d.name} in the deck editor`,
        )
        actions.append(practiceBtn, editBtn, favBtn)
      }
      tile.append(actions)

      if (mode === 'manage') {
        const footer = node('div', '', 'dl-card-footer')
        if (confirmDeleteId === r.id) {
          const confirmBtn = button(
            'Confirm delete',
            () => {
              const replacement = lib.remove(r)
              confirmDeleteId = null
              if (replacement) onEditRecord?.(lib.active, { silent: true })
              render()
            },
            'Permanently delete ' + d.name,
          )
          confirmBtn.classList.add('danger')
          footer.append(
            confirmBtn,
            button(
              'Cancel',
              () => {
                confirmDeleteId = null
                render()
              },
              'Keep ' + d.name,
            ),
          )
        } else {
          const folderInput = document.createElement('input')
          folderInput.type = 'text'
          folderInput.className = 'dl-folder-input'
          folderInput.value = normalizeFolder(d.folder)
          folderInput.placeholder = 'Folder…'
          folderInput.setAttribute('aria-label', `Folder for ${d.name}`)
          folderInput.setAttribute('list', 'dlFolderOptions')
          folderInput.onchange = () => {
            d.folder = normalizeFolder(folderInput.value)
            lib.persist(r)
            render()
          }
          const dupBtn = button(
            'Copy',
            () => {
              const clone = structuredClone(d)
              clone.name = (clone.name || 'Untitled Deck') + ' (copy)'
              clone.favorite = false
              lib.start(clone)
              toast(`Duplicated ${d.name}`)
              render()
            },
            `Make an editable copy of ${d.name}`,
          )
          const exportBtn = button(
            '.cod',
            async () => {
              const res = await window.trice?.saveDeck?.(serializeCod(d), d.name)
              if (res?.ok) toast(`Exported ${d.name}.cod`)
              else if (res && !res.canceled) toast(res.error || 'Could not export deck')
            },
            `Export ${d.name} as a Cockatrice .cod file`,
          )
          const delBtn = button(
            'Delete',
            () => {
              confirmDeleteId = r.id
              render()
            },
            `Delete ${d.name} from local storage`,
          )
          delBtn.classList.add('danger')
          footer.append(folderInput, dupBtn, exportBtn, delBtn)
        }
        tile.append(footer)
      }

      grid.append(tile)
    }
  }

  function render() {
    if (!el('deckLibraryDialog').open) return
    updateHeaderCopy()
    renderReport()
    renderFolderBar()
    renderGrid()
  }

  function setBusy(state) {
    importing = state
    el('dlImportFolderBtn').disabled = state
    el('dlImportFilesBtn').disabled = state
  }

  async function processImportedBatch(batch, { autoUseSingle = false } = {}) {
    if (!batch) return
    const parsed = parseDeckBatch(batch)
    const imported = lib.importMany(parsed.entries, {
      selectFirst: mode === 'manage' && parsed.entries.length === 1,
    })
    const summary = {
      rootName: parsed.rootName,
      added: imported.added,
      updated: imported.updated,
      unchanged: imported.unchanged,
      skipped: parsed.skipped,
      truncated: parsed.truncated,
    }
    lastReport = summary
    if (
      autoUseSingle &&
      (mode === 'server' || mode === 'practice') &&
      imported.records.length === 1 &&
      !parsed.skipped.length &&
      deckCounts(imported.firstRecord.deck).main > 0
    ) {
      const rec = imported.firstRecord
      if (mode === 'server') {
        const ok = await onSubmitServerRecord?.(rec)
        if (ok) {
          el('deckLibraryDialog').close()
          return
        }
      } else if (mode === 'practice') {
        el('deckLibraryDialog').close()
        onPracticeRecord?.(rec)
        toast(`Saved "${rec.deck.name}" to deck storage`)
        return
      }
    }
    if (imported.records.length === 1 && normalizeFolder(imported.firstRecord.deck.folder)) {
      // Keep All decks active unless user is already filtered into a different folder.
      if (activeFolder !== FOLDER_ALL && activeFolder !== normalizeFolder(imported.firstRecord.deck.folder)) {
        activeFolder = FOLDER_ALL
      }
    } else if (parsed.rootName && imported.records.length > 0) {
      activeFolder = FOLDER_ALL
    }
    toast(formatImportSummary(summary))
    render()
  }

  async function importFolder() {
    if (importing) return
    if (!window.trice?.deckFolder) return toast('Folder import is unavailable in this environment')
    setBusy(true)
    try {
      const batch = await window.trice.deckFolder()
      if (!batch) return
      await processImportedBatch(batch, { autoUseSingle: false })
    } catch (err) {
      toast(err?.message || 'Could not import deck folder')
    } finally {
      setBusy(false)
    }
  }

  async function importFiles() {
    if (importing) return
    setBusy(true)
    try {
      if (window.trice?.deckFiles) {
        const batch = await window.trice.deckFiles()
        if (!batch) return
        await processImportedBatch(batch, { autoUseSingle: true })
        return
      }
      const raw = await window.trice?.deck?.()
      if (!raw) return
      await processImportedBatch(
        { rootName: '', files: [{ name: 'deck.cod', relativePath: 'deck.cod', content: raw }], skipped: [] },
        { autoUseSingle: true },
      )
    } catch (err) {
      toast(err?.message || 'Could not import deck files')
    } finally {
      setBusy(false)
    }
  }

  // Wire dialog controls
  el('dlImportFolderBtn').onclick = importFolder
  el('dlImportFilesBtn').onclick = importFiles
  el('dlNewBtn').onclick = () => {
    el('deckLibraryDialog').close()
    onOpenEditor?.(createEmptyDeck())
  }
  el('dlEditorBtn').onclick = () => {
    el('deckLibraryDialog').close()
    onOpenEditor?.(null)
  }
  el('dlPodBtn').onclick = () => {
    el('deckLibraryDialog').close()
    onOpenPod?.()
  }
  el('dlSearch').oninput = () => {
    confirmDeleteId = null
    renderGrid()
  }
  el('dlSort').onchange = () => {
    confirmDeleteId = null
    renderGrid()
  }

  // Drag-and-drop files or folders directly onto the dialog.
  const dialog = el('deckLibraryDialog')
  const setDropActive = (on) => dialog.classList.toggle('drag-over', on)
  dialog.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    dragDepth++
    setDropActive(true)
  })
  dialog.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  })
  dialog.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1)
    if (!dragDepth) setDropActive(false)
  })
  dialog.addEventListener('drop', async (e) => {
    e.preventDefault()
    dragDepth = 0
    setDropActive(false)
    if (importing) return
    setBusy(true)
    try {
      const batch = await readDroppedDeckItems(e.dataTransfer)
      if (!batch.files.length && !batch.skipped.length) return
      await processImportedBatch(batch, { autoUseSingle: true })
    } catch (err) {
      toast(err?.message || 'Could not read dropped files')
    } finally {
      setBusy(false)
    }
  })
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    confirmDeleteId = null
    confirmFolderDelete = false
    dragDepth = 0
    setDropActive(false)
    clearImages(el('dlGrid'))
  })

  lib.onChange(() => {
    if (dialog.open) render()
  })

  return {
    async open(nextMode = 'manage') {
      await ready
      mode = nextMode
      confirmDeleteId = null
      confirmFolderDelete = false
      lastReport = null
      el('dlSearch').value = ''
      if (!dialog.open) dialog.showModal()
      render()
      if (visibleRecords().length) el('dlSearch').focus()
      else el('dlImportFolderBtn').focus()
    },
    importFolder,
    importFiles,
  }
}
