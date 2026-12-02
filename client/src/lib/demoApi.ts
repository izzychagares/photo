/**
 * Preview-mode backend: the same API surface as the Express server, kept in the
 * browser (IndexedDB, falling back to memory) so the app can run as a single
 * static page, e.g. a claude.ai artifact. Not used by the normal dev build.
 */
import type { Album, AlbumSummary, Api, FeedPhoto, LeaderRow, Person, Photo, PersonSummary, User } from './api'
import { getStoredUserId } from './session'

type PhotoRow = { id: string; albumId: string; uploadedBy: string; originalName: string; size: number; createdAt: number }
type State = {
  users: (User & { createdAt: number })[]
  albums: { id: string; name: string; emoji: string; createdAt: number }[]
  photos: PhotoRow[]
  people: { id: string; name: string }[]
  tags: { photoId: string; personId: string }[]
  likes: { userId: string; photoId: string }[]
  saves: { userId: string; photoId: string; at: number }[]
}

const COLORS = ['#ff5c8a', '#ff9447', '#9b6bff', '#22b8a0', '#3d8bff', '#e85ad8', '#f2b705', '#ff6b6b']
const id = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
const now = () => Math.floor(Date.now() / 1000)

// --- persistence: one IndexedDB store holding the state JSON + one Blob per photo
const DB_NAME = 'myphoto-preview'
let idb: Promise<IDBDatabase | null> | null = null
function openDb() {
  idb ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB_NAME, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('kv')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
  return idb
}
const memoryKv = new Map<string, unknown>()
async function kv<T>(op: 'get' | 'put' | 'delete', key: string, value?: unknown): Promise<T | undefined> {
  const db = await openDb()
  if (!db) {
    if (op === 'get') return memoryKv.get(key) as T
    op === 'put' ? memoryKv.set(key, value) : memoryKv.delete(key)
    return
  }
  return new Promise((resolve) => {
    const store = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite').objectStore('kv')
    const r = op === 'get' ? store.get(key) : op === 'put' ? store.put(value, key) : store.delete(key)
    r.onsuccess = () => resolve(op === 'get' ? (r.result as T) : undefined)
    r.onerror = () => resolve(undefined)
  })
}

// --- object URLs for photo blobs
const urls = new Map<string, string>()
const blobs = new Map<string, Blob>()
async function urlFor(photoId: string) {
  if (!urls.has(photoId)) {
    const blob = blobs.get(photoId) ?? (await kv<Blob>('get', `img:${photoId}`))
    if (!blob) return ''
    blobs.set(photoId, blob)
    urls.set(photoId, URL.createObjectURL(blob))
  }
  return urls.get(photoId)!
}

// --- demo seed: dreamy gradient "photos" drawn on a canvas
const palettes = [
  ['#ff9a8b', '#ff6a88', '#fff1c1'], ['#a1c4fd', '#c2e9fb', '#ffffff'], ['#fbc2eb', '#a6c1ee', '#fff5f8'],
  ['#84fab0', '#8fd3f4', '#f6fff9'], ['#f6d365', '#fda085', '#fffbe6'], ['#30cfd0', '#330867', '#c7f9ff'],
  ['#ff758c', '#ff7eb3', '#ffe0ec'], ['#43e97b', '#38f9d7', '#efffef'], ['#fa709a', '#fee140', '#ffffff'],
]
const sizes = [[400, 300], [300, 400], [400, 400], [450, 300]]
const pickOne = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
function gradientPhoto(): Promise<Blob> {
  const [w, h] = pickOne(sizes)
  const [a, b, sun] = pickOne(palettes)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  const lin = g.createLinearGradient(0, 0, w, h)
  lin.addColorStop(0, a); lin.addColorStop(1, b)
  g.fillStyle = lin; g.fillRect(0, 0, w, h)
  const sx = w * (0.25 + Math.random() * 0.5), sy = h * (0.25 + Math.random() * 0.4), r = Math.min(w, h) * 0.35
  const rad = g.createRadialGradient(sx, sy, 0, sx, sy, r)
  rad.addColorStop(0, sun + 'dd'); rad.addColorStop(1, sun + '00')
  g.fillStyle = rad; g.fillRect(0, 0, w, h)
  return new Promise((res) => c.toBlob((blob) => res(blob!), 'image/jpeg', 0.85))
}

async function seed(): Promise<State> {
  const s: State = { users: [], albums: [], photos: [], people: [], tags: [], likes: [], saves: [] }
  const t0 = now() - 20 * 86400
  ;['Maya', 'Leo', 'Priya', 'Sam', 'Jordan'].forEach((name, i) =>
    s.users.push({ id: id(), name, color: COLORS[i], createdAt: t0 + i }))
  s.people = ['Maya', 'Leo', 'Priya', 'Sam', 'Jordan', 'Grandma Rosa'].map((name) => ({ id: id(), name }))
  const weights = [6, 4, 3, 2, 1]
  const uploader = () => { let r = Math.random() * 16; for (let i = 0; i < 5; i++) if ((r -= weights[i]) < 0) return s.users[i]; return s.users[0] }
  let t = t0
  for (const a of [{ name: 'Lisbon Trip', emoji: '🌊', n: 14 }, { name: "Sam's Birthday", emoji: '🎂', n: 9 },
    { name: 'Sunday Hikes', emoji: '🥾', n: 7 }, { name: 'Friendsgiving', emoji: '🦃', n: 5 }]) {
    const albumId = id()
    s.albums.push({ id: albumId, name: a.name, emoji: a.emoji, createdAt: t })
    for (let i = 0; i < a.n; i++) {
      const blob = await gradientPhoto()
      const photoId = id(12)
      t += Math.floor(Math.random() * 40000)
      s.photos.push({ id: photoId, albumId, uploadedBy: uploader().id, originalName: `IMG_${1000 + i}.jpg`, size: blob.size, createdAt: t })
      blobs.set(photoId, blob)
      await kv('put', `img:${photoId}`, blob)
      for (const p of new Set(Array.from({ length: Math.floor(Math.random() * 3) }, () => pickOne(s.people))))
        s.tags.push({ photoId, personId: p.id })
      for (const u of s.users) if (Math.random() < 0.45) s.likes.push({ userId: u.id, photoId })
    }
  }
  return s
}

// --- state
let state: Promise<State> | null = null
const load = () => (state ??= kv<State>('get', 'state').then(async (s) => {
  if (s) return { ...s, likes: s.likes ?? [], saves: s.saves ?? [] }
  const fresh = await seed()
  await kv('put', 'state', fresh)
  return fresh
}))
async function save() { await kv('put', 'state', await load()) }
async function me(s: State) {
  const u = s.users.find((x) => x.id === getStoredUserId())
  if (!u) throw new Error('Pick a profile first')
  return u
}

async function toPhoto(s: State, p: PhotoRow): Promise<Photo> {
  const u = s.users.find((x) => x.id === p.uploadedBy)
  const people: Person[] = s.tags.filter((t) => t.photoId === p.id)
    .map((t) => s.people.find((x) => x.id === t.personId)!).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ ...x, box: null }))
  return {
    id: p.id, albumId: p.albumId, url: await urlFor(p.id), originalName: p.originalName, size: p.size, createdAt: p.createdAt,
    uploaderId: u?.id ?? null, uploaderName: u?.name ?? null, uploaderColor: u?.color ?? null, people,
  }
}
const newestFirst = (a: PhotoRow, b: PhotoRow) => b.createdAt - a.createdAt

async function removePhotos(s: State, ids: Set<string>) {
  s.photos = s.photos.filter((p) => !ids.has(p.id))
  s.tags = s.tags.filter((t) => !ids.has(t.photoId))
  s.likes = s.likes.filter((l) => !ids.has(l.photoId))
  s.saves = s.saves.filter((l) => !ids.has(l.photoId))
  for (const pid of ids) {
    if (urls.has(pid)) URL.revokeObjectURL(urls.get(pid)!)
    urls.delete(pid); blobs.delete(pid)
    await kv('delete', `img:${pid}`)
  }
}

let downloadsCap: Promise<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null> | null = null

export const demoApi: Api = {
  users: async () => (await load()).users.map(({ id, name, color }) => ({ id, name, color })),
  createUser: async (name) => {
    const s = await load()
    const user = { id: id(), name: name.trim().slice(0, 40), color: COLORS[s.users.length % COLORS.length], createdAt: now() }
    s.users.push(user); await save()
    return { id: user.id, name: user.name, color: user.color }
  },
  albums: async () => {
    const s = await load()
    return Promise.all([...s.albums].sort((a, b) => b.createdAt - a.createdAt).map(async (a): Promise<AlbumSummary> => {
      const photos = s.photos.filter((p) => p.albumId === a.id).sort(newestFirst)
      return {
        ...a, photoCount: photos.length, contributorCount: new Set(photos.map((p) => p.uploadedBy)).size,
        covers: await Promise.all(photos.slice(0, 4).map((p) => urlFor(p.id))),
      }
    }))
  },
  album: async (albumId) => {
    const s = await load()
    const a = s.albums.find((x) => x.id === albumId)
    if (!a) throw new Error('Album not found')
    const photos = await Promise.all(s.photos.filter((p) => p.albumId === albumId).sort(newestFirst).map((p) => toPhoto(s, p)))
    return { ...a, photos } satisfies Album
  },
  createAlbum: async (name, emoji) => {
    const s = await load(); await me(s)
    const album = { id: id(), name: name.trim().slice(0, 60), emoji, createdAt: now() }
    s.albums.push(album); await save()
    return { id: album.id }
  },
  deleteAlbum: async (albumId) => {
    const s = await load(); await me(s)
    await removePhotos(s, new Set(s.photos.filter((p) => p.albumId === albumId).map((p) => p.id)))
    s.albums = s.albums.filter((a) => a.id !== albumId); await save()
  },
  upload: async (albumId, files) => {
    const s = await load(); const u = await me(s)
    let t = now()
    for (const f of files) {
      const photoId = id(12)
      blobs.set(photoId, f)
      await kv('put', `img:${photoId}`, f)
      s.photos.push({ id: photoId, albumId, uploadedBy: u.id, originalName: f.name, size: f.size, createdAt: t++ })
    }
    await save()
    return { uploaded: files.length }
  },
  deletePhoto: async (photoId) => {
    const s = await load(); await me(s)
    await removePhotos(s, new Set([photoId])); await save()
  },
  tagPerson: async (photoId, name) => {
    const s = await load(); await me(s)
    name = name.trim().slice(0, 40)
    let person = s.people.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (!person) s.people.push((person = { id: id(), name }))
    if (!s.tags.some((t) => t.photoId === photoId && t.personId === person.id)) s.tags.push({ photoId, personId: person.id })
    await save()
    return person
  },
  untagPerson: async (photoId, personId) => {
    const s = await load(); await me(s)
    s.tags = s.tags.filter((t) => !(t.photoId === photoId && t.personId === personId)); await save()
  },
  people: async () => {
    const s = await load()
    const rows = await Promise.all(s.people.map(async (pe): Promise<PersonSummary> => {
      const photos = s.tags.filter((t) => t.personId === pe.id).map((t) => s.photos.find((p) => p.id === t.photoId)!).filter(Boolean).sort(newestFirst)
      return { ...pe, photoCount: photos.length, coverUrl: photos[0] ? await urlFor(photos[0].id) : null }
    }))
    return rows.filter((r) => r.photoCount > 0).sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name))
  },
  person: async (personId) => {
    const s = await load()
    const pe = s.people.find((p) => p.id === personId)
    if (!pe) throw new Error('Person not found')
    const rows = s.tags.filter((t) => t.personId === personId).map((t) => s.photos.find((p) => p.id === t.photoId)!).filter(Boolean).sort(newestFirst)
    return { ...pe, photos: await Promise.all(rows.map((p) => toPhoto(s, p))) }
  },
  leaderboard: async () => {
    const s = await load()
    const weekAgo = now() - 7 * 86400
    return s.users.map((u): LeaderRow => {
      const mine = s.photos.filter((p) => p.uploadedBy === u.id)
      return {
        id: u.id, name: u.name, color: u.color, photoCount: mine.length,
        thisWeek: mine.filter((p) => p.createdAt >= weekAgo).length, albumCount: new Set(mine.map((p) => p.albumId)).size,
      }
    }).sort((a, b) => b.photoCount - a.photoCount)
  },
  feed: async (savedOnly = false) => {
    const s = await load()
    const uid = getStoredUserId()
    const mySaves = new Map(s.saves.filter((x) => x.userId === uid).map((x) => [x.photoId, x.at]))
    const rows = savedOnly
      ? s.photos.filter((p) => mySaves.has(p.id)).sort((a, b) => mySaves.get(b.id)! - mySaves.get(a.id)!)
      : [...s.photos].sort(newestFirst)
    return Promise.all(rows.slice(0, 100).map(async (p): Promise<FeedPhoto> => {
      const a = s.albums.find((x) => x.id === p.albumId)!
      const likes = s.likes.filter((l) => l.photoId === p.id)
      return {
        ...(await toPhoto(s, p)), albumName: a?.name ?? '', albumEmoji: a?.emoji ?? '📷',
        likeCount: likes.length, liked: likes.some((l) => l.userId === uid), saved: mySaves.has(p.id),
      }
    }))
  },
  setLiked: async (photoId, on) => {
    const s = await load(); const u = await me(s)
    s.likes = s.likes.filter((l) => !(l.userId === u.id && l.photoId === photoId))
    if (on) s.likes.push({ userId: u.id, photoId })
    await save()
  },
  setSaved: async (photoId, on) => {
    const s = await load(); const u = await me(s)
    s.saves = s.saves.filter((l) => !(l.userId === u.id && l.photoId === photoId))
    if (on) s.saves.push({ userId: u.id, photoId, at: Date.now() })
    await save()
  },
  download: async (photo) => {
    // Inside a claude.ai artifact, files are saved through the `downloads` capability.
    const claude = (window as unknown as { claude?: { use: (n: string) => Promise<any> } }).claude
    downloadsCap ??= claude ? claude.use('downloads').catch(() => null) : Promise.resolve(null)
    const cap = await downloadsCap
    const blob = blobs.get(photo.id) ?? (await kv<Blob>('get', `img:${photo.id}`))
    if (!blob) throw new Error('Photo file missing')
    if (cap) {
      try { await cap.save({ filename: photo.originalName, data: blob }) }
      catch (e: any) {
        if (e?.code === 'declined') return
        if (e?.code === 'rejected_extension') throw new Error('This file type can’t be downloaded here')
        throw new Error('Downloads aren’t available here')
      }
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = photo.originalName; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  },
}
