export type User = { id: string; name: string; color: string; avatar: string | null }
export const THEMES = ['butter', 'lilac', 'matcha', 'peach', 'ocean', 'cherry'] as const
export type Theme = (typeof THEMES)[number]
export type Account = User & {
  username: string; email: string | null; phone: string | null
  /** "MM-DD" (no year), or null */
  birthday: string | null; theme: Theme
}
export type ProfilePatch = { name?: string; birthday?: string | null; theme?: Theme }
export type Birthday = User & { birthday: string; wishers: User[]; wishedByMe: boolean }
export type Contact = { email?: string; phone?: string }
export type Role = 'owner' | 'member'
export type SpaceSummary = { id: string; name: string; emoji: string; role: Role; memberCount: number }
export type Member = User & { username: string; role: Role }
export type SpaceDetail = { id: string; name: string; emoji: string; role: Role; inviteCode: string | null; members: Member[] }
export type Me = { user: Account; spaces: SpaceSummary[] }
export type Person = { id: string; name: string; box: { x: number; y: number; w: number; h: number } | null }
export type Photo = {
  id: string; albumId: string; url: string; originalName: string; size: number; createdAt: number
  uploaderId: string | null; uploaderName: string | null; uploaderColor: string | null; uploaderAvatar: string | null; people: Person[]
}
export type FeedPhoto = Photo & {
  albumName: string; albumEmoji: string; likeCount: number; liked: boolean; saved: boolean
}
export type AlbumSummary = {
  id: string; name: string; emoji: string; createdAt: number
  photoCount: number; contributorCount: number; covers: string[]
}
export type Album = { id: string; name: string; emoji: string; createdAt: number; photos: Photo[] }
export type LeaderRow = User & { photoCount: number; thisWeek: number; albumCount: number }
export type PersonSummary = { id: string; name: string; photoCount: number; coverUrl: string | null }

import { getStoredSpaceId } from './session'
import { demoApi } from './demoApi'
import { ApiError } from './errors'
export { ApiError }

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const spaceId = getStoredSpaceId()
  if (spaceId) headers.set('x-space-id', spaceId)
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json')
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null))?.error ?? res.statusText)
  return res.status === 204 ? (undefined as T) : res.json()
}

const httpApi = {
  /** Resolves null when logged out. */
  me: () => req<Me>('/api/me').catch((e) => { if (e instanceof ApiError && e.status === 401) return null; throw e }),
  signup: (name: string, username: string, password: string, contact: Contact) =>
    req<Me>('/api/auth/signup', { method: 'POST', body: JSON.stringify({ name, username, password, ...contact }) }),
  /** `login` is a username, email or phone number. */
  login: (login: string, password: string) =>
    req<Me>('/api/auth/login', { method: 'POST', body: JSON.stringify({ login, password }) }),
  /** Replaces both linked contacts (send the one you keep too). Needs the current password. */
  updateContact: (password: string, contact: Contact) =>
    req<Me>('/api/me/contact', { method: 'PUT', body: JSON.stringify({ password, ...contact }) }),
  logout: () => req<void>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (patch: ProfilePatch) => req<Me>('/api/me', { method: 'PATCH', body: JSON.stringify(patch) }),
  /** Send an already-resized image (see lib/image.ts). */
  uploadAvatar: (image: Blob) => {
    const fd = new FormData()
    fd.append('avatar', image, 'avatar.jpg')
    return req<Me>('/api/me/avatar', { method: 'POST', body: fd })
  },
  removeAvatar: () => req<Me>('/api/me/avatar', { method: 'DELETE' }),
  /** Members of the current space who added a birthday, with this year's wishes. */
  birthdays: () => req<Birthday[]>('/api/birthdays'),
  wishBirthday: (userId: string) => req<void>(`/api/birthdays/${userId}/wish`, { method: 'POST' }),
  createSpace: (name: string, emoji: string) =>
    req<SpaceSummary>('/api/spaces', { method: 'POST', body: JSON.stringify({ name, emoji }) }),
  joinSpace: (code: string) => req<SpaceSummary>('/api/spaces/join', { method: 'POST', body: JSON.stringify({ code }) }),
  space: (id: string) => req<SpaceDetail>(`/api/spaces/${id}`),
  resetInviteCode: (id: string) => req<{ inviteCode: string }>(`/api/spaces/${id}/invite-code`, { method: 'POST' }),
  removeMember: (spaceId: string, userId: string) => req<void>(`/api/spaces/${spaceId}/members/${userId}`, { method: 'DELETE' }),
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
  feed: (savedOnly = false) => req<FeedPhoto[]>(`/api/feed${savedOnly ? '?saved=1' : ''}`),
  setLiked: (photoId: string, on: boolean) => req<void>(`/api/photos/${photoId}/like`, { method: on ? 'POST' : 'DELETE' }),
  setSaved: (photoId: string, on: boolean) => req<void>(`/api/photos/${photoId}/save`, { method: on ? 'POST' : 'DELETE' }),
  /** Saves the original file to the viewer's device. */
  download: async (photo: Photo) => {
    const a = document.createElement('a')
    a.href = `/api/photos/${photo.id}/download`
    a.download = photo.originalName
    a.click()
  },
}

export type Api = typeof httpApi

/** `npm run build:preview` swaps the server for in-browser storage (see demoApi.ts). */
export const isPreview = import.meta.env.VITE_PREVIEW === '1'
export const api: Api = isPreview ? demoApi : httpApi
