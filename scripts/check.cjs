const fs = require('node:fs')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
module.exports = async (win, folder) => {
  const wc = win.webContents
  const run = (code) => wc.executeJavaScript(code)
  const snap = async (name) => {
    await wc.capturePage()
    await wait(1200)
    await wc.capturePage()
    await wait(230)
    fs.writeFileSync(folder + '/' + name + '.png', (await wc.capturePage()).toPNG())
  }
  const click = (id) => run("document.getElementById('" + id + "').click()")
  const until = async (expr, ms = 12000) => {
    const start = Date.now()
    while (!(await run(expr))) {
      if (Date.now() - start > ms)
        throw new Error(
          'Timed out on ' + expr + ' with ' + (await run('document.body.innerText.slice(-500)')),
        )
      await wait(250)
    }
  }
  await until("document.getElementById('loading').hidden")
  await click('menuDemo')
  await wait(2000)
  await snap('table')
  console.log('Seats on startup', await run("document.querySelectorAll('.portrait').length"))
  if (process.env.TRICE_CLIENT && process.env.TRICE_DECK) {
    await click('source')
    await snap('connect')
    await click('launch')
    await until("document.getElementById('status').textContent==='Live · 4 seats'", 22000)
    console.log('Four seats connected', await run("document.getElementById('players').innerText"))
    await snap('connected')
    await click('source')
    await wait(200)
    await click('importDeck')
    await until("document.getElementById('status').textContent==='Practice'")
    await until("window.trice.picture('Island','').then(url=>!!url)", 40000)
    await snap('practice')
    await click('zones')
    await run("document.querySelectorAll('#tabs button')[1].click()")
    await until("document.querySelectorAll('#collection img').length===7")
    await snap('deckzone')
    await run("document.getElementById('library').close()")
    await click('privacy')
    await snap('private')
    await click('back')
  }
  if (process.env.TRICE_QUICK) return win.close()
  await click('zones')
  await until("document.getElementById('library').open")
  await snap('zones')
  await run("document.querySelector('#collection button').click()")
  await until("document.getElementById('details').open")
  await snap('inspect')
  await run("document.querySelector('#actions button').click();document.getElementById('library').close()")
  await click('reset')
  await wait(600)
  const mouse = (type, x, y, button = 'left') => wc.sendInputEvent({ type, x, y, button, clickCount: 1 })
  const clickCard = (x, y, button = 'left') => {
    mouse('mouseMove', x, y)
    mouse('mouseDown', x, y, button)
    mouse('mouseUp', x, y, button)
  }
  // An opponent's card, a hand card and our Ancient Warden in the four-seat demo.
  for (const [x, y] of [
    [600, 333],
    [770, 710],
    [550, 490],
  ]) {
    clickCard(x, y)
    await wait(400)
    if (await run("document.querySelector('#details[open], #contextMenu:popover-open') !== null"))
      throw new Error(`Single click at ${x}, ${y} opened card actions`)
  }
  clickCard(550, 490)
  clickCard(550, 490)
  clickCard(550, 490, 'right')
  await until("document.querySelector('#contextMenu:popover-open')?.innerText.includes('Untap')")
  await run(
    "[...document.querySelectorAll('#contextMenu button')].find(b => b.textContent === 'Inspect card').click()",
  )
  await until("document.getElementById('details').open")
  await run("document.getElementById('details').close()")
  clickCard(600, 333, 'middle')
  await until("document.getElementById('details').open")
  await run("document.getElementById('details').close()")
  mouse('mouseDown', 550, 490)
  mouse('mouseMove', 475, 533)
  mouse('mouseMove', 531, 495)
  mouse('mouseUp', 531, 495)
  await snap('dragged')
  await run("document.querySelectorAll('.portrait')[2].click()")
  await snap('focus')
  await click('home')
  await run("document.querySelector('#next').click()")
  await snap('next')
  await run("document.querySelector('#camera').click()")
  await snap('overhead')
  win.setContentSize(960, 650)
  await snap('small')
  for (const n of [3, 6, 8]) {
    await run(
      "document.getElementById('count').value='" + n + "';document.getElementById('count').onchange()",
    )
    await snap('seats' + n)
  }
  win.close()
}
