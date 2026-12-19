import { installWebBridge } from './bridge.js'

// TV sign-in must never reuse or replace the player's saved connection.
const query = new URLSearchParams(location.search)
installWebBridge({
  autoJoinRooms: !query.has('watch'),
  storage: query.has('watch')
    ? {
        getItem: (key) => localStorage.getItem('tv:' + key),
        setItem: (key, value) => localStorage.setItem('tv:' + key, value),
      }
    : query.has('display')
      ? null
      : undefined,
})
