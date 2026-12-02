/**
 * Preview-mode backend: the same API surface as the Express server, kept in the
 * browser (IndexedDB, falling back to memory) so the app can run as a single
 * static page, e.g. a claude.ai artifact. Not used by the normal dev build.
 * Logins and invite codes here only gate the UI: anyone with this browser can
 * read its storage. Real access control lives in the server.
 */
import type { Album, AlbumSummary, Api, Contact, FeedPhoto, LeaderRow, Person, Photo, PersonSummary, Role, SpaceSummary } from './api'
import { ApiError } from './errors'
import { normalizeEmail, normalizePhone } from './contact'
import { getPreviewUserId, getStoredSpaceId, setPreviewUserId } from './session'

type UserRow = { id: string; username: string; name: string; color: string; pass: string; createdAt: number; email?: string | null; phone?: string | null }
type PhotoRow = { id: string; albumId: string; uploadedBy: string; originalName: string; size: number; createdAt: number }
type State = {
  users: UserRow[]
  spaces: { id: string; name: string; emoji: string; inviteCode: string; createdAt: number }[]
  members: { spaceId: string; userId: string; role: Role; joinedAt: number }[]
  albums: { id: string; spaceId: string; name: string; emoji: string; createdAt: number }[]
  photos: PhotoRow[]
  people: { id: string; spaceId: string; name: string }[]
  tags: { photoId: string; personId: string }[]
  likes: { userId: string; photoId: string }[]
  saves: { userId: string; photoId: string; at: number }[]
}

const COLORS = ['#ff5c8a', '#ff9447', '#9b6bff', '#22b8a0', '#3d8bff', '#e85ad8', '#f2b705', '#ff6b6b']
const id = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
const inviteCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')
const now = () => Math.floor(Date.now() / 1000)
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg) }

async function hashPass(password: string, salt = id(8)) {
  const bytes = new TextEncoder().encode(salt + ':' + password)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return salt + ':' + Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}
const checkPass = async (password: string, stored: string) => (await hashPass(password, stored.split(':')[0])) === stored

// --- persistence: one IndexedDB store holding the state JSON + one Blob per photo
const DB_NAME = 'myphoto-preview-v2'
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
  const s: State = { users: [], spaces: [], members: [], albums: [], photos: [], people: [], tags: [], likes: [], saves: [] }
  const t0 = now() - 20 * 86400
  const pass = await hashPass('password123')
  ;['Maya', 'Leo', 'Priya', 'Sam', 'Jordan'].forEach((name, i) =>
    s.users.push({ id: id(), username: name.toLowerCase(), name, color: COLORS[i], pass, createdAt: t0 + i,
      email: i % 2 === 0 ? `${name.toLowerCase()}@example.com` : null, phone: i % 2 === 1 ? `+1555555010${i}` : null }))
  const plan = [
    { name: 'Sorority Sisters', emoji: '💗', code: 'SISTER', members: s.users, albums: [
      { name: 'Bid Day', emoji: '🎀', n: 12 }, { name: 'Spring Formal', emoji: '✨', n: 9 }, { name: 'Sisterhood Retreat', emoji: '🏕️', n: 7 }] },
    { name: 'Lisbon Crew', emoji: '🌊', code: 'LISBON', members: s.users.slice(0, 2), albums: [{ name: 'Lisbon Trip', emoji: '🌊', n: 8 }] },
  ]
  let t = t0
  for (const sp of plan) {
    const spaceId = id()
    s.spaces.push({ id: spaceId, name: sp.name, emoji: sp.emoji, inviteCode: sp.code, createdAt: t })
    sp.members.forEach((u, i) => s.members.push({ spaceId, userId: u.id, role: i === 0 ? 'owner' : 'member', joinedAt: t + i }))
    const people = [...sp.members.map((u) => u.name), ...(sp.members.length > 2 ? ['Grandma Rosa'] : [])]
      .map((name) => ({ id: id(), spaceId, name }))
    s.people.push(...people)
    const weighted = sp.members.flatMap((u, i) => Array(Math.max(1, Math.round(6 - i * 1.5))).fill(u))
    for (const a of sp.albums) {
      const albumId = id()
      s.albums.push({ id: albumId, spaceId, name: a.name, emoji: a.emoji, createdAt: t })
      for (let i = 0; i < a.n; i++) {
        const blob = await gradientPhoto()
        const photoId = id(12)
        t += Math.floor(Math.random() * 30000)
        s.photos.push({ id: photoId, albumId, uploadedBy: pickOne(weighted).id, originalName: `IMG_${1000 + i}.jpg`, size: blob.size, createdAt: t })
        blobs.set(photoId, blob)
        await kv('put', `img:${photoId}`, blob)
        for (const p of new Set(Array.from({ length: Math.floor(Math.random() * 3) }, () => pickOne(people))))
          s.tags.push({ photoId, personId: p.id })
        for (const u of sp.members) if (Math.random() < 0.45) s.likes.push({ userId: u.id, photoId })
      }
    }
  }
  return s
}

// --- state
let state: Promise<State> | null = null
const load = () => (state ??= kv<State>('get', 'state').then(async (s) => {
  if (s) return s
  const fresh = await seed()
  await kv('put', 'state', fresh)
  return fresh
}))
async function save() { await kv('put', 'state', await load()) }

// --- access checks (mirror the server)
function me(s: State) {
  return s.users.find((x) => x.id === getPreviewUserId()) ?? fail(401, 'Please log in')
}
const roleIn = (s: State, spaceId: string, userId: string) => s.members.find((m) => m.spaceId === spaceId && m.userId === userId)?.role
/** The current space from the switcher; must be one of yours. */
function currentSpace(s: State) {
  const u = me(s)
  const spaceId = getStoredSpaceId() ?? ''
  if (!roleIn(s, spaceId, u.id)) fail(403, "You're not a member of this space")
  return { u, spaceId }
}
const albumOf = (s: State, albumId: string) => s.albums.find((a) => a.id === albumId)
const photoOf = (s: State, photoId: string) => s.photos.find((p) => p.id === photoId)
function canAlbum(s: State, albumId: string) {
  const u = me(s); const a = albumOf(s, albumId)
  if (!a || !roleIn(s, a.spaceId, u.id)) fail(404, 'Album not found')
  return { u, album: a! }
}
function canPhoto(s: State, photoId: string) {
  const u = me(s); const p = photoOf(s, photoId); const a = p && albumOf(s, p.albumId)
  if (!p || !a || !roleIn(s, a.spaceId, u.id)) fail(404, 'Photo not found')
  return { u, photo: p!, spaceId: a!.spaceId }
}
function mySpaces(s: State, userId: string): SpaceSummary[] {
  return s.members.filter((m) => m.userId === userId).sort((a, b) => a.joinedAt - b.joinedAt).map((m) => {
    const sp = s.spaces.find((x) => x.id === m.spaceId)!
    return { id: sp.id, name: sp.name, emoji: sp.emoji, role: m.role, memberCount: s.members.filter((x) => x.spaceId === sp.id).length }
  })
}
const account = ({ id, username, name, color, email, phone }: UserRow) => ({ id, username, name, color, email: email ?? null, phone: phone ?? null })
function readContact(c: Contact) {
  const rawEmail = c.email?.trim() ?? '', rawPhone = c.phone?.trim() ?? ''
  const email = rawEmail ? normalizeEmail(rawEmail) : null
  const phone = rawPhone ? normalizePhone(rawPhone) : null
  if (rawEmail && !email) fail(400, "That email doesn't look right")
  if (rawPhone && !phone) fail(400, "That phone number doesn't look right. Include the country code if you're outside the US.")
  if (!email && !phone) fail(400, 'Add an email or a phone number')
  return { email, phone }
}
function checkTaken(s: State, email: string | null, phone: string | null, exceptId = '') {
  if (email && s.users.some((u) => u.email === email && u.id !== exceptId)) fail(409, 'That email is already linked to an account')
  if (phone && s.users.some((u) => u.phone === phone && u.id !== exceptId)) fail(409, 'That phone number is already linked to an account')
}
const meResult = (s: State, u: UserRow) => ({ user: account(u), spaces: mySpaces(s, u.id) })

async function toPhoto(s: State, p: PhotoRow): Promise<Photo> {
  const u = s.users.find((x) => x.id === p.uploadedBy)
  const people: Person[] = s.tags.filter((t) => t.photoId === p.id)
    .map((t) => s.people.find((x) => x.id === t.personId)!).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => ({ id, name, box: null }))
  return {
    id: p.id, albumId: p.albumId, url: await urlFor(p.id), originalName: p.originalName, size: p.size, createdAt: p.createdAt,
    uploaderId: u?.id ?? null, uploaderName: u?.name ?? null, uploaderColor: u?.color ?? null, people,
  }
}
const newestFirst = (a: PhotoRow, b: PhotoRow) => b.createdAt - a.createdAt
const photosInSpace = (s: State, spaceId: string) => {
  const albums = new Set(s.albums.filter((a) => a.spaceId === spaceId).map((a) => a.id))
  return s.photos.filter((p) => albums.has(p.albumId))
}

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
  me: async () => {
    const s = await load()
    const u = s.users.find((x) => x.id === getPreviewUserId())
    return u ? meResult(s, u) : null
  },
  signup: async (name, username, password, contact) => {
    const s = await load()
    name = name.trim().slice(0, 40); username = username.trim().toLowerCase()
    if (!name) fail(400, 'What should we call you?')
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) fail(400, 'Usernames are 3–20 letters, numbers, _ or .')
    if (password.length < 8) fail(400, 'Passwords need at least 8 characters')
    const { email, phone } = readContact(contact)
    if (s.users.some((u) => u.username === username)) fail(409, 'That username is taken')
    checkTaken(s, email, phone)
    const u: UserRow = { id: id(), username, name, color: COLORS[s.users.length % COLORS.length], pass: await hashPass(password), createdAt: now(), email, phone }
    s.users.push(u); await save()
    setPreviewUserId(u.id)
    return meResult(s, u)
  },
  login: async (login, password) => {
    const s = await load()
    const key = login.trim().toLowerCase(), email = normalizeEmail(key), phone = normalizePhone(key)
    const u = s.users.find((x) => x.username === key || (email && x.email === email) || (phone && x.phone === phone))
    if (!u || !(await checkPass(password, u.pass))) fail(401, 'Wrong login or password')
    setPreviewUserId(u!.id)
    return meResult(s, u!)
  },
  logout: async () => { setPreviewUserId(null) },
  updateContact: async (password, contact) => {
    const s = await load(); const u = me(s)
    if (!(await checkPass(password, u.pass))) fail(401, "That password isn't right")
    const { email, phone } = readContact(contact)
    checkTaken(s, email, phone, u.id)
    u.email = email; u.phone = phone; await save()
    return meResult(s, u)
  },
  createSpace: async (name, emoji) => {
    const s = await load(); const u = me(s)
    name = name.trim().slice(0, 50)
    if (!name) fail(400, 'Give your space a name')
    const sp = { id: id(), name, emoji, inviteCode: inviteCode(), createdAt: now() }
    s.spaces.push(sp); s.members.push({ spaceId: sp.id, userId: u.id, role: 'owner', joinedAt: now() })
    await save()
    return { id: sp.id, name, emoji, role: 'owner', memberCount: 1 }
  },
  joinSpace: async (code) => {
    const s = await load(); const u = me(s)
    const sp = s.spaces.find((x) => x.inviteCode === code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    if (!sp) fail(404, "That code doesn't match any space")
    if (!roleIn(s, sp!.id, u.id)) { s.members.push({ spaceId: sp!.id, userId: u.id, role: 'member', joinedAt: now() }); await save() }
    return mySpaces(s, u.id).find((x) => x.id === sp!.id)!
  },
  space: async (spaceId) => {
    const s = await load(); const u = me(s)
    const role = roleIn(s, spaceId, u.id) ?? fail(404, 'Space not found')
    const sp = s.spaces.find((x) => x.id === spaceId)!
    const members = s.members.filter((m) => m.spaceId === spaceId).map((m) => ({ ...account(s.users.find((x) => x.id === m.userId)!), role: m.role }))
      .sort((a, b) => (a.role === 'owner' ? -1 : 0) - (b.role === 'owner' ? -1 : 0) || a.name.localeCompare(b.name))
    return { id: sp.id, name: sp.name, emoji: sp.emoji, role, inviteCode: role === 'owner' ? sp.inviteCode : null, members }
  },
  resetInviteCode: async (spaceId) => {
    const s = await load(); const u = me(s)
    if (roleIn(s, spaceId, u.id) !== 'owner') fail(403, 'Only owners can reset the code')
    const sp = s.spaces.find((x) => x.id === spaceId)!
    sp.inviteCode = inviteCode(); await save()
    return { inviteCode: sp.inviteCode }
  },
  removeMember: async (spaceId, userId) => {
    const s = await load(); const u = me(s)
    const mine = roleIn(s, spaceId, u.id), theirs = roleIn(s, spaceId, userId)
    if (!mine || !theirs) fail(404, 'Member not found')
    if (theirs === 'owner') fail(400, "Owners can't be removed")
    if (userId !== u.id && mine !== 'owner') fail(403, 'Only owners can remove members')
    s.members = s.members.filter((m) => !(m.spaceId === spaceId && m.userId === userId)); await save()
  },
  albums: async () => {
    const s = await load(); const { spaceId } = currentSpace(s)
    return Promise.all(s.albums.filter((a) => a.spaceId === spaceId).sort((a, b) => b.createdAt - a.createdAt).map(async (a): Promise<AlbumSummary> => {
      const photos = s.photos.filter((p) => p.albumId === a.id).sort(newestFirst)
      return {
        id: a.id, name: a.name, emoji: a.emoji, createdAt: a.createdAt,
        photoCount: photos.length, contributorCount: new Set(photos.map((p) => p.uploadedBy)).size,
        covers: await Promise.all(photos.slice(0, 4).map((p) => urlFor(p.id))),
      }
    }))
  },
  album: async (albumId) => {
    const s = await load(); const { album: a } = canAlbum(s, albumId)
    const photos = await Promise.all(s.photos.filter((p) => p.albumId === albumId).sort(newestFirst).map((p) => toPhoto(s, p)))
    return { id: a.id, name: a.name, emoji: a.emoji, createdAt: a.createdAt, photos } satisfies Album
  },
  createAlbum: async (name, emoji) => {
    const s = await load(); const { spaceId } = currentSpace(s)
    const album = { id: id(), spaceId, name: name.trim().slice(0, 60), emoji, createdAt: now() }
    s.albums.push(album); await save()
    return { id: album.id }
  },
  deleteAlbum: async (albumId) => {
    const s = await load(); canAlbum(s, albumId)
    await removePhotos(s, new Set(s.photos.filter((p) => p.albumId === albumId).map((p) => p.id)))
    s.albums = s.albums.filter((a) => a.id !== albumId); await save()
  },
  upload: async (albumId, files) => {
    const s = await load(); const { u } = canAlbum(s, albumId)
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
    const s = await load(); canPhoto(s, photoId)
    await removePhotos(s, new Set([photoId])); await save()
  },
  tagPerson: async (photoId, name) => {
    const s = await load(); const { spaceId } = canPhoto(s, photoId)
    name = name.trim().slice(0, 40)
    let person = s.people.find((p) => p.spaceId === spaceId && p.name.toLowerCase() === name.toLowerCase())
    if (!person) s.people.push((person = { id: id(), spaceId, name }))
    if (!s.tags.some((t) => t.photoId === photoId && t.personId === person.id)) s.tags.push({ photoId, personId: person.id })
    await save()
    return { id: person.id, name: person.name }
  },
  untagPerson: async (photoId, personId) => {
    const s = await load(); canPhoto(s, photoId)
    s.tags = s.tags.filter((t) => !(t.photoId === photoId && t.personId === personId)); await save()
  },
  people: async () => {
    const s = await load(); const { spaceId } = currentSpace(s)
    const rows = await Promise.all(s.people.filter((p) => p.spaceId === spaceId).map(async (pe): Promise<PersonSummary> => {
      const photos = s.tags.filter((t) => t.personId === pe.id).map((t) => photoOf(s, t.photoId)!).filter(Boolean).sort(newestFirst)
      return { id: pe.id, name: pe.name, photoCount: photos.length, coverUrl: photos[0] ? await urlFor(photos[0].id) : null }
    }))
    return rows.filter((r) => r.photoCount > 0).sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name))
  },
  person: async (personId) => {
    const s = await load(); const u = me(s)
    const pe = s.people.find((p) => p.id === personId)
    if (!pe || !roleIn(s, pe.spaceId, u.id)) fail(404, 'Person not found')
    const rows = s.tags.filter((t) => t.personId === personId).map((t) => photoOf(s, t.photoId)!).filter(Boolean).sort(newestFirst)
    return { id: pe!.id, name: pe!.name, photos: await Promise.all(rows.map((p) => toPhoto(s, p))) }
  },
  leaderboard: async () => {
    const s = await load(); const { spaceId } = currentSpace(s)
    const weekAgo = now() - 7 * 86400
    const photos = photosInSpace(s, spaceId)
    return s.members.filter((m) => m.spaceId === spaceId).sort((a, b) => a.joinedAt - b.joinedAt).map((m): LeaderRow => {
      const u = s.users.find((x) => x.id === m.userId)!
      const mine = photos.filter((p) => p.uploadedBy === u.id)
      return {
        id: u.id, name: u.name, color: u.color, photoCount: mine.length,
        thisWeek: mine.filter((p) => p.createdAt >= weekAgo).length, albumCount: new Set(mine.map((p) => p.albumId)).size,
      }
    }).sort((a, b) => b.photoCount - a.photoCount)
  },
  feed: async (savedOnly = false) => {
    const s = await load(); const { u, spaceId } = currentSpace(s)
    const mySaves = new Map(s.saves.filter((x) => x.userId === u.id).map((x) => [x.photoId, x.at]))
    const inSpace = photosInSpace(s, spaceId)
    const rows = savedOnly
      ? inSpace.filter((p) => mySaves.has(p.id)).sort((a, b) => mySaves.get(b.id)! - mySaves.get(a.id)!)
      : inSpace.sort(newestFirst)
    return Promise.all(rows.slice(0, 100).map(async (p): Promise<FeedPhoto> => {
      const a = albumOf(s, p.albumId)!
      const likes = s.likes.filter((l) => l.photoId === p.id)
      return {
        ...(await toPhoto(s, p)), albumName: a.name, albumEmoji: a.emoji,
        likeCount: likes.length, liked: likes.some((l) => l.userId === u.id), saved: mySaves.has(p.id),
      }
    }))
  },
  setLiked: async (photoId, on) => {
    const s = await load(); const { u } = canPhoto(s, photoId)
    s.likes = s.likes.filter((l) => !(l.userId === u.id && l.photoId === photoId))
    if (on) s.likes.push({ userId: u.id, photoId })
    await save()
  },
  setSaved: async (photoId, on) => {
    const s = await load(); const { u } = canPhoto(s, photoId)
    s.saves = s.saves.filter((l) => !(l.userId === u.id && l.photoId === photoId))
    if (on) s.saves.push({ userId: u.id, photoId, at: Date.now() })
    await save()
  },
  download: async (photo) => {
    // Inside a claude.ai artifact, files are saved through the `downloads` capability.
    const claude = (window as unknown as { claude?: { use: (n: string) => Promise<any> } }).claude
    downloadsCap ??= claude ? claude.use('downloads').catch(() => null) : Promise.resolve(null)
    const cap = await downloadsCap
    canPhoto(await load(), photo.id)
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
