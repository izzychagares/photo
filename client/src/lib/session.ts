const USER_KEY = 'myphoto.userId'
let memory: string | null = null

export const getStoredUserId = () => {
  try { return localStorage.getItem(USER_KEY) } catch { return memory }
}
export const setStoredUserId = (id: string | null) => {
  memory = id
  try { id ? localStorage.setItem(USER_KEY, id) : localStorage.removeItem(USER_KEY) } catch { /* storage blocked */ }
}
