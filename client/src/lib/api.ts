export type User = { id: string; name: string; color: string }
export type Person = { id: string; name: string; box: { x: number; y: number; w: number; h: number } | null }
export type Photo = {
  id: string; albumId: string; url: string; originalName: string; size: number; createdAt: number
  uploaderId: string | null; uploaderName: string | null; uploaderColor: string | null; people: Person[]
}
export type AlbumSummary = {
  id: string; name: string; emoji: string; createdAt: number
  photoCount: number; contributorCount: number; covers: string[]
}
export type Album = { id: string; name: string; emoji: string; createdAt: number; photos: Photo[] }
export type LeaderRow = User & { photoCount: number; thisWeek: number; albumCount: number }
export type PersonSummary = { id: string; name: string; photoCount: number; coverUrl: string | null }

const USER_KEY = 'flock.userId'
export const getStoredUserId = () => { try { return localStorage.getItem(USER_KEY) } catch { return null } }
export const setStoredUserId = (id: string | null) => {
  try { id ? localStorage.setItem(USER_KEY, id) : localStorage.removeItem(USER_KEY) } catch { /* ignore */ }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const uid = getStoredUserId()
  if (uid) headers.set('x-user-id', uid)
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json')
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? res.statusText)
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  users: () => req<User[]>('/api/users'),
  createUser: (name: string) => req<User>('/api/users', { method: 'POST', body: JSON.stringify({ name }) }),
  albums: () => req<AlbumSummary[]>('/api/albums'),
  album: (id: string) => req<Album>(`/api/albums/${id}`),
  createAlbum: (name: string, emoji: string) =>
    req<{ id: string }>('/api/albums', { method: 'POST', body: JSON.stringify({ name, emoji }) }),
  deleteAlbum: (id: string) => req<void>(`/api/albums/${id}`, { method: 'DELETE' }),
  upload: (albumId: string, files: File[]) => {
    const fd = new FormData()
    files.forEach((f) => fd.append('photos', f))
    return req<{ uploaded: number }>(`/api/albums/${albumId}/photos`, { method: 'POST', body: fd })
  },
  deletePhoto: (id: string) => req<void>(`/api/photos/${id}`, { method: 'DELETE' }),
  tagPerson: (photoId: string, name: string) =>
    req<{ id: string; name: string }>(`/api/photos/${photoId}/people`, { method: 'POST', body: JSON.stringify({ name }) }),
  untagPerson: (photoId: string, personId: string) =>
    req<void>(`/api/photos/${photoId}/people/${personId}`, { method: 'DELETE' }),
  people: () => req<PersonSummary[]>('/api/people'),
  person: (id: string) => req<{ id: string; name: string; photos: Photo[] }>(`/api/people/${id}`),
  leaderboard: () => req<LeaderRow[]>('/api/leaderboard'),
}

export const downloadUrl = (photoId: string) => `/api/photos/${photoId}/download`
