// Per-device preferences. In the real app the login itself is an httpOnly cookie;
// only the preview (no server) keeps its "logged in" user id here.
const SPACE_KEY = 'myphoto.spaceId'
const PREVIEW_USER_KEY = 'myphoto.previewUserId'
const memory = new Map<string, string>()

function get(key: string) {
  try { return localStorage.getItem(key) } catch { return memory.get(key) ?? null }
}
function set(key: string, value: string | null) {
  value === null ? memory.delete(key) : memory.set(key, value)
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch { /* storage blocked */ }
}

export const getStoredSpaceId = () => get(SPACE_KEY)
export const setStoredSpaceId = (id: string | null) => set(SPACE_KEY, id)
export const getPreviewUserId = () => get(PREVIEW_USER_KEY)
export const setPreviewUserId = (id: string | null) => set(PREVIEW_USER_KEY, id)
