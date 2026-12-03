import { isPreview } from './api'

/** The shareable link for a code. The preview has no real URLs, so there it's just the code. */
export const joinUrl = (code: string) => (isPreview ? code : `${location.origin}/j/${code}`)

// A link opened while logged out is remembered until you've signed up or logged in.
const KEY = 'myphoto:pending-join'
let memory: string | null = null
export function getPendingJoin() {
  try { return sessionStorage.getItem(KEY) } catch { return memory }
}
export function setPendingJoin(code: string | null) {
  memory = code
  try { code ? sessionStorage.setItem(KEY, code) : sessionStorage.removeItem(KEY) } catch { /* private mode */ }
}

// Links (and QR codes) open the app at /j/CODE. Read it once on page load; App then finishes
// joining after login. Reading it on every render would re-add it while navigating away.
const fromUrl = /^\/j\/([A-Za-z0-9-]+)\/?$/.exec(location.pathname)?.[1]
if (fromUrl && !isPreview) setPendingJoin(fromUrl)
