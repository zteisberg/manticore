import { Airplay, AppWindow, QrCode, Share2, createElement } from 'lucide'
import { renderSVG } from 'uqr'
import { publicTable, sharingOptions, watchLink } from './sharing-state.js'

export function createSharing(el, current, server) {
  const api = window.trice
  const dialog = el('sharingDialog')
  const mirror = el('mirrorDialog')
  const status = el('sharingStatus')
  const options = sharingOptions(navigator, api.isWeb)
  el('popoutOption').hidden = !options.popout
  el('airplayOption').hidden = !options.airplay
  el('sharingBtn').prepend(createElement(Share2))
  el('airplayBtn').prepend(createElement(Airplay))
  el('pairBtn').prepend(createElement(QrCode))
  let session
  function refresh() {
    el('popoutBtn').replaceChildren(createElement(AppWindow), session ? 'Stop sharing' : 'Pop out table')
    el('sharingBtn').classList.toggle('sharing', Boolean(session))
  }
  function stop() {
    if (!session) return
    const { channel, popup, embedded, timer } = session
    session = null
    clearInterval(timer)
    channel.postMessage('end')
    channel.close()
    popup?.close()
    api.closeDisplay?.()
    // Stay behind the privacy screen if the game ends while AirPlay is active.
    if (embedded) {
      el('mirrorWarning').hidden = false
      el('keepMirror').hidden = true
    }
    refresh()
  }
  function update() {
    if (!session) return
    if (current().key !== session.key || session.popup?.closed) return stop()
    session.channel.postMessage(publicTable(current()))
  }
  api.onDisplayClosed?.((id) => {
    if (session?.id === id) stop()
  })
  window.addEventListener('pagehide', stop)

  async function start(embedded) {
    stop()
    status.textContent = ''
    try {
      const id = crypto.randomUUID()
      const channel = new BroadcastChannel(id)
      const active = { id, channel, key: current().key, embedded }
      session = active
      channel.onmessage = ({ data }) => {
        if (session === active && data === 'ready') update()
      }
      const url = '?display=' + id
      if (embedded) {
        const frame = document.createElement('iframe')
        frame.title = 'Public table'
        frame.src = url
        el('mirrorFrame').replaceChildren(frame)
        el('mirrorWarning').hidden = true
        el('keepMirror').hidden = false
        mirror.showModal()
      } else if (api.openDisplay) {
        if (!(await api.openDisplay(id))) throw new Error('Could not open the display.')
      } else {
        const popup = window.open(url, '_blank', 'popup,width=1280,height=720')
        if (!popup) throw new Error('Allow pop-ups for this site and try again.')
        popup.opener = null
        active.popup = popup
        active.timer = setInterval(() => {
          if (popup.closed) stop()
        }, 1000)
      }
      refresh()
      dialog.close()
    } catch (err) {
      stop()
      status.textContent = err.message
    }
  }
  el('endMirror').onclick = () => (el('mirrorWarning').hidden = false)
  el('keepMirror').onclick = () => (el('mirrorWarning').hidden = true)
  el('returnPrivate').onclick = () => {
    stop()
    el('mirrorFrame').replaceChildren()
    mirror.close()
  }
  el('popoutBtn').onclick = () => (session ? stop() : start(false))
  el('airplayBtn').onclick = () => start(true)
  el('pairBtn').onclick = () => {
    const details = el('pairDetails')
    details.hidden = !details.hidden
    el('pairBtn').setAttribute('aria-expanded', String(!details.hidden))
    if (details.hidden) return
    const link = watchLink(current(), server())
    el('pairHint').textContent = link
      ? 'Scan on an iPhone or iPad and sign in with a separate spectator account. Keep “Spectators see all hands” off. Once the table appears, choose Control Center → Screen Mirroring → Apple TV.'
      : 'A spectator link needs a live Rooster Ranges or Tetrarch match with spectators allowed.'
    el('pairQr').hidden = el('pairLink').hidden = !link
    if (!link) return
    el('pairLink').value = link
    el('pairQr').src = 'data:image/svg+xml,' + encodeURIComponent(renderSVG(link, { border: 4 }))
  }
  el('pairLink').onclick = (event) => event.target.select()
  el('sharingBtn').onclick = () => {
    status.textContent = ''
    el('pairDetails').hidden = true
    el('pairBtn').setAttribute('aria-expanded', 'false')
    refresh()
    dialog.showModal()
  }
  return { update, stop }
}
