// A shared display never initializes the player UI, lobby, or automatic player login.
const query = new URLSearchParams(location.search)
if (query.has('display') || query.has('watch')) {
  import('./display.js')
    .then(({ startDisplay }) => startDisplay(query))
    .catch((err) => {
      document.getElementById('loading').textContent = 'Unable to open TV view · ' + err.message
    })
} else import('./ui.js')
