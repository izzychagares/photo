/**
 * Preview-mode backend: the same API surface as the Express server, kept in the
 * browser (IndexedDB, falling back to memory) so the app can run as a single
 * static page, e.g. a claude.ai artifact. Not used by the normal dev build.
 * Logins and invite codes here only gate the UI: anyone with this browser can
 * read its storage. Real access control lives in the server; the rules below mirror it.
 */
import {
  THEMES, type Album, type AlbumMembers, type AlbumRole, type AlbumSummary, type Api, type Birthday, type Contact, type FeedPhoto,
  type Group, type GroupSummary, type LeaderRow, type Message, type Person, type Photo, type PersonSummary, type Role,
  type SpaceSummary, type Theme, type User,
} from './api'
import { ApiError } from './errors'
import { normalizeEmail, normalizePhone } from './contact'
import { mmddFromDate, normalizeBirthday } from './birthdays'
import { getPreviewUserId, getStoredSpaceId, setPreviewUserId } from './session'

type UserRow = {
  id: string; username: string; name: string; color: string; pass: string; createdAt: number
  email?: string | null; phone?: string | null
  /** key of the avatar blob in IndexedDB (`avatar:<key>`) */
  avatar?: string | null; birthday?: string | null; theme?: Theme
}
type AlbumRow = {
  id: string; spaceId: string; name: string; emoji: string; createdAt: number
  createdBy: string; inviteCode: string; locked: boolean; approveComments: boolean
}
type PhotoRow = { id: string; albumId: string; uploadedBy: string; originalName: string; size: number; createdAt: number; hidden: boolean }
type State = {
  users: UserRow[]
  spaces: { id: string; name: string; emoji: string; inviteCode: string; createdAt: number }[]
  members: { spaceId: string; userId: string; role: Role; joinedAt: number }[]
  albums: AlbumRow[]
  albumMembers: { albumId: string; userId: string; role: AlbumRole; joinedAt: number }[]
  photos: PhotoRow[]
  people: { id: string; spaceId: string; name: string }[]
  tags: { photoId: string; personId: string }[]
  likes: { userId: string; photoId: string }[]
  saves: { userId: string; photoId: string; at: number }[]
  wishes: { spaceId: string; toUser: string; fromUser: string; year: number; at: number }[]
  messages: { id: string; albumId: string; userId: string; body: string; photoId: string | null; status: 'approved' | 'pending'; createdAt: number }[]
  groups: { id: string; spaceId: string; name: string; emoji: string; createdBy: string; inviteCode: string; createdAt: number }[]
  groupAlbums: { groupId: string; albumId: string; at: number }[]
  groupMembers: { groupId: string; userId: string }[]
}

const COLORS = ['#ff5c8a', '#ff9447', '#9b6bff', '#22b8a0', '#3d8bff', '#e85ad8', '#f2b705', '#ff6b6b']
const id = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
const inviteCode = (length = 6) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')
const now = () => Math.floor(Date.now() / 1000)
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg) }

async function hashPass(password: string, salt = id(8)) {
  const bytes = new TextEncoder().encode(salt + ':' + password)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return salt + ':' + Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}
const checkPass = async (password: string, stored: string) => (await hashPass(password, stored.split(':')[0])) === stored

// --- persistence: one IndexedDB store holding the state JSON + one Blob per photo
const DB_NAME = 'myphoto-preview-v3' // v3: album members, chat, groups (fresh demo data)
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
// Avatars get object URLs up front (in load) so account rows can be built synchronously.
const avatarUrls = new Map<string, string>()
async function cacheAvatar(key: string, blob?: Blob) {
  blob ??= await kv<Blob>('get', `avatar:${key}`)
  if (blob && !avatarUrls.has(key)) avatarUrls.set(key, URL.createObjectURL(blob))
}
const avatarOf = (u?: UserRow) => (u?.avatar && avatarUrls.get(u.avatar)) || null
const userBits = (u: UserRow): User => ({ id: u.id, name: u.name, color: u.color, avatar: avatarOf(u) })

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

// --- demo seed (same story as server/src/seed.ts)
const demoBirthdays: Record<string, number> = { maya: 120, leo: 19, priya: 0, sam: 5 }
const newCode = (s: State, length = 8) => {
  for (;;) {
    const c = inviteCode(length)
    if (![...s.spaces, ...s.albums, ...s.groups].some((x) => x.inviteCode === c)) return c
  }
}

async function seed(): Promise<State> {
  const s: State = { users: [], spaces: [], members: [], albums: [], albumMembers: [], photos: [], people: [], tags: [], likes: [], saves: [],
    wishes: [], messages: [], groups: [], groupAlbums: [], groupMembers: [] }
  const t0 = now() - 20 * 86400
  const pass = await hashPass('password123')
  ;['Maya', 'Leo', 'Priya', 'Sam', 'Jordan'].forEach((name, i) => {
    const username = name.toLowerCase()
    s.users.push({ id: id(), username, name, color: COLORS[i], pass, createdAt: t0 + i,
      email: i % 2 === 0 ? `${username}@example.com` : null, phone: i % 2 === 1 ? `+1555555010${i}` : null,
      birthday: username in demoBirthdays ? mmddFromDate(new Date(Date.now() + demoBirthdays[username] * 86400_000)) : null })
  })
  const by = Object.fromEntries(s.users.map((u) => [u.name, u]))
  const plan = [
    { name: 'Sorority Sisters', emoji: '💗', code: 'SISTER', members: s.users, albums: [
      { name: 'Bid Day', emoji: '🎀', n: 12, host: 'Maya' },
      { name: 'Spring Formal', emoji: '✨', n: 9, host: 'Maya', without: ['Jordan'], approveComments: true },
      { name: 'Sisterhood Retreat', emoji: '🏕️', n: 7, host: 'Leo', locked: true }] },
    { name: 'Lisbon Crew', emoji: '🌊', code: 'LISBON', members: s.users.slice(0, 2), albums: [{ name: 'Lisbon Trip', emoji: '🌊', n: 8, host: 'Maya' }] },
  ]
  const albumIds: Record<string, string> = {}
  let t = t0
  for (const sp of plan) {
    const spaceId = id()
    s.spaces.push({ id: spaceId, name: sp.name, emoji: sp.emoji, inviteCode: sp.code, createdAt: t })
    sp.members.forEach((u, i) => s.members.push({ spaceId, userId: u.id, role: i === 0 ? 'owner' : 'member', joinedAt: t + i }))
    const people = [...sp.members.map((u) => u.name), ...(sp.members.length > 2 ? ['Grandma Rosa'] : [])].map((name) => ({ id: id(), spaceId, name }))
    s.people.push(...people)
    const weighted = sp.members.flatMap((u, i) => Array(Math.max(1, Math.round(6 - i * 1.5))).fill(u) as UserRow[])
    for (const a of sp.albums as { name: string; emoji: string; n: number; host: string; without?: string[]; locked?: boolean; approveComments?: boolean }[]) {
      const albumId = id()
      albumIds[a.name] = albumId
      const host = by[a.host]
      const inAlbum = sp.members.filter((u) => !a.without?.includes(u.name))
      s.albums.push({ id: albumId, spaceId, name: a.name, emoji: a.emoji, createdAt: t, createdBy: host.id, inviteCode: newCode(s),
        locked: !!a.locked, approveComments: !!a.approveComments })
      inAlbum.forEach((u, i) => s.albumMembers.push({ albumId, userId: u.id, role: u === host ? 'host' : 'member', joinedAt: t + i }))
      const uploaders = weighted.filter((u) => inAlbum.includes(u))
      for (let i = 0; i < a.n; i++) {
        const blob = await gradientPhoto()
        const photoId = id(12)
        t += Math.floor(Math.random() * 30000)
        s.photos.push({ id: photoId, albumId, uploadedBy: pickOne(uploaders).id, originalName: `IMG_${1000 + i}.jpg`, size: blob.size, createdAt: t, hidden: false })
        blobs.set(photoId, blob)
        await kv('put', `img:${photoId}`, blob)
        for (const p of new Set(Array.from({ length: Math.floor(Math.random() * 3) }, () => pickOne(people))))
          s.tags.push({ photoId, personId: p.id })
        for (const u of inAlbum) if (Math.random() < 0.45) s.likes.push({ userId: u.id, photoId })
      }
    }
  }
  const sorority = s.spaces[0].id
  s.wishes.push({ spaceId: sorority, toUser: by.Priya.id, fromUser: by.Leo.id, year: new Date().getFullYear(), at: now() })
  const newest = (album: string, notBy = '') => s.photos.filter((p) => p.albumId === albumIds[album] && p.uploadedBy !== notBy).sort(newestFirst)[0]
  s.photos.filter((p) => p.albumId === albumIds['Bid Day']).sort((a, b) => a.createdAt - b.createdAt)[0].hidden = true
  let mt = now() - 3 * 3600
  const say = (album: string, who: string, body: string, photoId: string | null = null, status: 'approved' | 'pending' = 'approved') =>
    s.messages.push({ id: id(12), albumId: albumIds[album], userId: by[who].id, body, photoId, status, createdAt: (mt += 420) })
  say('Bid Day', 'Priya', 'obsessed with every single one of these 😭💗')
  say('Bid Day', 'Leo', 'who took this one?? the lighting 😍', newest('Bid Day').id)
  say('Bid Day', 'Maya', 'me!! golden hour hits different')
  say('Bid Day', 'Sam', 'can we do a matching group pic at formal?')
  say('Bid Day', 'Jordan', 'YES. meet at the fountain at 6 🌸')
  say('Spring Formal', 'Priya', 'uploading mine tonight ✨')
  say('Spring Formal', 'Sam', 'does anyone have the one from the stairs?', null, 'pending')
  say('Lisbon Trip', 'Leo', 'pastéis de nata count: 11 🥐')
  const groupId = id()
  s.groups.push({ id: groupId, spaceId: sorority, name: 'Spring Semester', emoji: '🌷', createdBy: by.Maya.id, inviteCode: 'SPRING26', createdAt: now() })
  for (const a of ['Bid Day', 'Spring Formal']) s.groupAlbums.push({ groupId, albumId: albumIds[a], at: now() })
  return s
}

// --- state
let state: Promise<State> | null = null
const load = () => (state ??= kv<State>('get', 'state').then(async (s) => {
  if (!s) { s = await seed(); await kv('put', 'state', s) }
  await Promise.all(s.users.map((u) => u.avatar && cacheAvatar(u.avatar)))
  return s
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
  const role = roleIn(s, spaceId, u.id) ?? fail(403, "You're not a member of this space")
  return { u, spaceId, role }
}
const notGuest = (role: Role) => role === 'guest' && fail(403, "Guests can't do that here. Ask a member of the space.")
const albumRole = (s: State, albumId: string, userId: string) => s.albumMembers.find((m) => m.albumId === albumId && m.userId === userId)?.role
/** Album endpoints: you must be a member of the album. */
function canAlbum(s: State, albumId: string) {
  const u = me(s); const album = s.albums.find((a) => a.id === albumId); const role = album && albumRole(s, albumId, u.id)
  if (!album || !role) fail(404, 'Album not found')
  return { u, album: album!, role: role! }
}
const hostOnly = (role: AlbumRole) => role !== 'host' && fail(403, "Only the album's host can do that")
const isPublic = (p: PhotoRow) => !p.hidden
const visibleTo = (p: PhotoRow, userId: string, role: AlbumRole | undefined) => !!role && (role === 'host' || p.uploadedBy === userId || isPublic(p))
function canPhoto(s: State, photoId: string) {
  const u = me(s); const p = s.photos.find((x) => x.id === photoId); const a = p && s.albums.find((x) => x.id === p.albumId)
  const role = a && albumRole(s, a.id, u.id)
  if (!p || !a || !visibleTo(p, u.id, role)) fail(404, 'Photo not found')
  return { u, photo: p!, album: a!, role: role!, spaceId: a!.spaceId }
}
/** Albums in a space the user belongs to. */
const myAlbums = (s: State, spaceId: string, userId: string) =>
  s.albums.filter((a) => a.spaceId === spaceId && albumRole(s, a.id, userId))
function mySpaces(s: State, userId: string): SpaceSummary[] {
  return s.members.filter((m) => m.userId === userId).sort((a, b) => a.joinedAt - b.joinedAt).map((m) => {
    const sp = s.spaces.find((x) => x.id === m.spaceId)!
    return { id: sp.id, name: sp.name, emoji: sp.emoji, role: m.role, memberCount: s.members.filter((x) => x.spaceId === sp.id && x.role !== 'guest').length }
  })
}
const account = (u: UserRow) => ({
  ...userBits(u), username: u.username, email: u.email ?? null, phone: u.phone ?? null,
  birthday: u.birthday ?? null, theme: u.theme ?? 'butter',
})
const userById = (s: State, uid: string) => s.users.find((x) => x.id === uid)
/** Server-side rule: allow a day either side of the date, for time zones. */
const birthdayIsNow = (mmdd: string) => [-1, 0, 1].some((d) => {
  const t = new Date(Date.now() + d * 86400_000)
  return mmddFromDate(t) === mmdd || (mmdd === '02-29' && t.getMonth() === 1 && t.getDate() === 28)
})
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
  const u = userById(s, p.uploadedBy)
  const people: Person[] = s.tags.filter((t) => t.photoId === p.id)
    .map((t) => s.people.find((x) => x.id === t.personId)!).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => ({ id, name, box: null }))
  return {
    id: p.id, albumId: p.albumId, url: await urlFor(p.id), originalName: p.originalName, size: p.size, createdAt: p.createdAt,
    uploaderId: u?.id ?? null, uploaderName: u?.name ?? null, uploaderColor: u?.color ?? null, uploaderAvatar: avatarOf(u), people,
    hidden: p.hidden,
  }
}
const newestFirst = (a: PhotoRow, b: PhotoRow) => b.createdAt - a.createdAt

async function albumSummary(s: State, a: AlbumRow, uid: string): Promise<AlbumSummary> {
  const role = albumRole(s, a.id, uid)!
  const photos = s.photos.filter((p) => p.albumId === a.id).sort(newestFirst)
  const pub = photos.filter(isPublic)
  return {
    id: a.id, name: a.name, emoji: a.emoji, createdAt: a.createdAt, role, locked: a.locked,
    hostName: userById(s, a.createdBy)?.name ?? null,
    photoCount: photos.filter((p) => visibleTo(p, uid, role)).length,
    contributorCount: new Set(pub.map((p) => p.uploadedBy)).size,
    memberCount: s.albumMembers.filter((m) => m.albumId === a.id).length,
    pendingCount: role === 'host' ? s.messages.filter((m) => m.albumId === a.id && m.status === 'pending').length : 0,
    covers: await Promise.all(pub.slice(0, 4).map((p) => urlFor(p.id))),
  }
}

async function removePhotos(s: State, ids: Set<string>) {
  s.photos = s.photos.filter((p) => !ids.has(p.id))
  s.tags = s.tags.filter((t) => !ids.has(t.photoId))
  s.likes = s.likes.filter((l) => !ids.has(l.photoId))
  s.saves = s.saves.filter((l) => !ids.has(l.photoId))
  s.messages.forEach((m) => { if (m.photoId && ids.has(m.photoId)) m.photoId = null })
  for (const pid of ids) {
    if (urls.has(pid)) URL.revokeObjectURL(urls.get(pid)!)
    urls.delete(pid); blobs.delete(pid)
    await kv('delete', `img:${pid}`)
  }
}

const addToAlbum = (s: State, albumId: string, userId: string) => {
  if (albumRole(s, albumId, userId)) return 0
  s.albumMembers.push({ albumId, userId, role: 'member', joinedAt: now() }); return 1
}
const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
function findCode(s: State, code: string) {
  const sp = s.spaces.find((x) => x.inviteCode === code)
  if (sp) return { kind: 'space' as const, id: sp.id, spaceId: sp.id }
  const a = s.albums.find((x) => x.inviteCode === code)
  if (a) return { kind: 'album' as const, id: a.id, spaceId: a.spaceId }
  const g = s.groups.find((x) => x.inviteCode === code)
  if (g) return { kind: 'group' as const, id: g.id, spaceId: g.spaceId }
  return null
}
function groupAccess(s: State, groupId: string, uid: string) {
  const g = s.groups.find((x) => x.id === groupId)
  if (!g || !roleIn(s, g.spaceId, uid)) return null
  const isHost = g.createdBy === uid
  if (!isHost && !s.groupMembers.some((m) => m.groupId === groupId && m.userId === uid)) return null
  return { g, role: (isHost ? 'host' : 'member') as AlbumRole }
}
function checkHosted(s: State, ids: string[], spaceId: string, uid: string) {
  const list = [...new Set(ids)]
  if (!list.every((x) => s.albums.some((a) => a.id === x && a.spaceId === spaceId && a.createdBy === uid))) fail(403, 'You can only group albums you host')
  return list
}
function setGroupAlbums(s: State, groupId: string, albumIds: string[]) {
  s.groupAlbums = s.groupAlbums.filter((x) => x.groupId !== groupId || albumIds.includes(x.albumId))
  for (const a of albumIds) {
    if (!s.groupAlbums.some((x) => x.groupId === groupId && x.albumId === a)) s.groupAlbums.push({ groupId, albumId: a, at: now() })
    for (const m of s.groupMembers.filter((x) => x.groupId === groupId)) addToAlbum(s, a, m.userId)
  }
}

async function dropAvatar(u: UserRow) {
  if (!u.avatar) return
  const url = avatarUrls.get(u.avatar)
  if (url) URL.revokeObjectURL(url)
  avatarUrls.delete(u.avatar)
  await kv('delete', `avatar:${u.avatar}`)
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
  updateProfile: async (patch) => {
    const s = await load(); const u = me(s)
    const next = { name: u.name, birthday: u.birthday ?? null, theme: u.theme ?? 'butter' }
    if ('name' in patch) {
      next.name = String(patch.name ?? '').trim().slice(0, 40)
      if (!next.name) fail(400, 'What should we call you?')
    }
    if ('birthday' in patch) {
      next.birthday = patch.birthday ? normalizeBirthday(patch.birthday) : null
      if (patch.birthday && !next.birthday) fail(400, "That birthday isn't a real date")
    }
    if ('theme' in patch) {
      if (!THEMES.includes(patch.theme!)) fail(400, 'Unknown theme')
      next.theme = patch.theme!
    }
    Object.assign(u, next); await save()
    return meResult(s, u)
  },
  uploadAvatar: async (image) => {
    const s = await load(); const u = me(s)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || image.size > 2 * 1024 * 1024)
      fail(400, 'Pick a JPG, PNG or WebP image under 2 MB')
    const key = id(16)
    await kv('put', `avatar:${key}`, image)
    await cacheAvatar(key, image)
    await dropAvatar(u)
    u.avatar = key; await save()
    return meResult(s, u)
  },
  removeAvatar: async () => {
    const s = await load(); const u = me(s)
    await dropAvatar(u); u.avatar = null; await save()
    return meResult(s, u)
  },
  birthdays: async () => {
    const s = await load(); const { u: viewer, spaceId, role } = currentSpace(s)
    if (role === 'guest') return []
    const year = new Date().getFullYear()
    return s.members.filter((m) => m.spaceId === spaceId && m.role !== 'guest')
      .map((m) => userById(s, m.userId)!)
      .filter((x) => x.birthday)
      .sort((a, b) => a.birthday!.localeCompare(b.birthday!))
      .map((x): Birthday => {
        const wishers = s.wishes.filter((w) => w.spaceId === spaceId && w.toUser === x.id && w.year === year)
          .sort((a, b) => a.at - b.at).map((w) => userBits(userById(s, w.fromUser)!))
        return { ...userBits(x), birthday: x.birthday!, wishers, wishedByMe: wishers.some((w) => w.id === viewer.id) }
      })
  },
  wishBirthday: async (userId) => {
    const s = await load(); const { u, spaceId, role } = currentSpace(s)
    notGuest(role)
    if (userId === u.id) fail(400, "You can't wish yourself happy birthday (but happy birthday!)")
    const r = roleIn(s, spaceId, userId)
    const target = r && r !== 'guest' ? userById(s, userId) : undefined
    if (!target?.birthday) fail(404, 'Member not found')
    if (!birthdayIsNow(target!.birthday!)) fail(400, "It's not their birthday yet")
    const year = new Date().getFullYear()
    if (!s.wishes.some((w) => w.spaceId === spaceId && w.toUser === userId && w.fromUser === u.id && w.year === year)) {
      s.wishes.push({ spaceId, toUser: userId, fromUser: u.id, year, at: now() }); await save()
    }
  },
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
    const sp = { id: id(), name, emoji, inviteCode: newCode(s, 6), createdAt: now() }
    s.spaces.push(sp); s.members.push({ spaceId: sp.id, userId: u.id, role: 'owner', joinedAt: now() })
    await save()
    return { id: sp.id, name, emoji, role: 'owner', memberCount: 1 }
  },
  join: async (raw) => {
    const s = await load(); const u = me(s)
    const found = findCode(s, cleanCode(raw)) ?? fail(404, "That code doesn't match anything. Check it and try again.")
    const result: { spaceId: string; albumId?: string; groupId?: string } = { spaceId: found.spaceId }
    const existing = s.members.find((m) => m.spaceId === found.spaceId && m.userId === u.id)
    if (found.kind === 'space') {
      if (!existing) s.members.push({ spaceId: found.id, userId: u.id, role: 'member', joinedAt: now() })
      else if (existing.role === 'guest') existing.role = 'member'
    } else {
      if (!existing) s.members.push({ spaceId: found.spaceId, userId: u.id, role: 'guest', joinedAt: now() })
      if (found.kind === 'album') { addToAlbum(s, found.id, u.id); result.albumId = found.id }
      else {
        if (!s.groupMembers.some((m) => m.groupId === found.id && m.userId === u.id)) s.groupMembers.push({ groupId: found.id, userId: u.id })
        for (const ga of s.groupAlbums.filter((x) => x.groupId === found.id)) addToAlbum(s, ga.albumId, u.id)
        result.groupId = found.id
      }
    }
    await save()
    return { ...result, space: mySpaces(s, u.id).find((x) => x.id === found.spaceId)! }
  },
  invite: async (raw) => {
    const s = await load()
    const found = findCode(s, cleanCode(raw)) ?? fail(404, "This link doesn't work anymore. Ask for a new one.")
    const sp = s.spaces.find((x) => x.id === found.spaceId)!
    const row = found.kind === 'space' ? { ...sp, createdBy: s.members.find((m) => m.spaceId === sp.id && m.role === 'owner')?.userId ?? '' }
      : found.kind === 'album' ? s.albums.find((x) => x.id === found.id)! : s.groups.find((x) => x.id === found.id)!
    return {
      kind: found.kind, name: row.name, emoji: row.emoji, spaceName: sp.name, hostName: userById(s, row.createdBy)?.name ?? null,
      albumCount: found.kind === 'group' ? s.groupAlbums.filter((x) => x.groupId === found.id).length : undefined,
    }
  },
  space: async (spaceId) => {
    const s = await load(); const u = me(s)
    const role = roleIn(s, spaceId, u.id) ?? fail(404, 'Space not found')
    const sp = s.spaces.find((x) => x.id === spaceId)!
    const rank = (r: Role) => (r === 'owner' ? 0 : r === 'member' ? 1 : 2)
    const members = role === 'guest' ? [] : s.members.filter((m) => m.spaceId === spaceId).map((m) => {
      const x = userById(s, m.userId)!
      return { ...userBits(x), username: x.username, role: m.role }
    }).sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name))
    return { id: sp.id, name: sp.name, emoji: sp.emoji, role, inviteCode: role === 'owner' ? sp.inviteCode : null, members }
  },
  resetInviteCode: async (spaceId) => {
    const s = await load(); const u = me(s)
    if (roleIn(s, spaceId, u.id) !== 'owner') fail(403, 'Only owners can reset the code')
    const sp = s.spaces.find((x) => x.id === spaceId)!
    sp.inviteCode = newCode(s, 6); await save()
    return { inviteCode: sp.inviteCode }
  },
  removeMember: async (spaceId, userId) => {
    const s = await load(); const u = me(s)
    const mine = roleIn(s, spaceId, u.id), theirs = roleIn(s, spaceId, userId)
    if (!mine || !theirs) fail(404, 'Member not found')
    if (theirs === 'owner') fail(400, "Owners can't be removed")
    if (userId !== u.id && mine !== 'owner') fail(403, 'Only owners can remove members')
    const owner = s.members.find((m) => m.spaceId === spaceId && m.role === 'owner')!.userId
    const inSpace = new Set(s.albums.filter((a) => a.spaceId === spaceId).map((a) => a.id))
    for (const a of s.albums.filter((x) => x.spaceId === spaceId && x.createdBy === userId)) {
      a.createdBy = owner
      const m = s.albumMembers.find((x) => x.albumId === a.id && x.userId === owner)
      if (m) m.role = 'host'; else s.albumMembers.push({ albumId: a.id, userId: owner, role: 'host', joinedAt: now() })
    }
    s.groups.forEach((g) => { if (g.spaceId === spaceId && g.createdBy === userId) g.createdBy = owner })
    const groupsHere = new Set(s.groups.filter((g) => g.spaceId === spaceId).map((g) => g.id))
    s.albumMembers = s.albumMembers.filter((m) => !(m.userId === userId && inSpace.has(m.albumId)))
    s.groupMembers = s.groupMembers.filter((m) => !(m.userId === userId && groupsHere.has(m.groupId)))
    s.members = s.members.filter((m) => !(m.spaceId === spaceId && m.userId === userId)); await save()
  },
  albums: async () => {
    const s = await load(); const { u, spaceId } = currentSpace(s)
    return Promise.all(myAlbums(s, spaceId, u.id).sort((a, b) => b.createdAt - a.createdAt).map((a) => albumSummary(s, a, u.id)))
  },
  album: async (albumId) => {
    const s = await load(); const { u, album: a, role } = canAlbum(s, albumId)
    const photos = await Promise.all(s.photos.filter((p) => p.albumId === albumId && visibleTo(p, u.id, role)).sort(newestFirst).map((p) => toPhoto(s, p)))
    const members = s.albumMembers.filter((m) => m.albumId === a.id).sort((x, y) => Number(y.role === 'host') - Number(x.role === 'host') || x.joinedAt - y.joinedAt)
    const host = userById(s, a.createdBy)
    return {
      id: a.id, name: a.name, emoji: a.emoji, createdAt: a.createdAt, role, host: host ? userBits(host) : null,
      members: members.slice(0, 8).map((m) => userBits(userById(s, m.userId)!)), memberCount: members.length,
      pendingMessages: role === 'host' ? s.messages.filter((m) => m.albumId === a.id && m.status === 'pending').length : 0,
      settings: { locked: a.locked, approveComments: a.approveComments }, photos,
    } satisfies Album
  },
  createAlbum: async (name, emoji, addEveryone = false) => {
    const s = await load(); const { u, spaceId, role } = currentSpace(s)
    notGuest(role)
    name = name.trim().slice(0, 60)
    if (!name) fail(400, 'Album name required')
    const album: AlbumRow = { id: id(), spaceId, name, emoji, createdAt: now(), createdBy: u.id, inviteCode: newCode(s), locked: false, approveComments: false }
    s.albums.push(album)
    s.albumMembers.push({ albumId: album.id, userId: u.id, role: 'host', joinedAt: now() })
    if (addEveryone) for (const m of s.members.filter((x) => x.spaceId === spaceId && x.role !== 'guest')) addToAlbum(s, album.id, m.userId)
    await save()
    return { id: album.id }
  },
  updateAlbum: async (albumId, patch) => {
    const s = await load(); const { album: a, role } = canAlbum(s, albumId)
    hostOnly(role)
    if ('name' in patch) { const n = String(patch.name ?? '').trim().slice(0, 60); if (!n) fail(400, 'Album name required'); a.name = n }
    if ('emoji' in patch) a.emoji = String(patch.emoji ?? '📷').slice(0, 8)
    if ('locked' in patch) a.locked = !!patch.locked
    if ('approveComments' in patch) a.approveComments = !!patch.approveComments
    await save()
  },
  deleteAlbum: async (albumId) => {
    const s = await load(); const { role } = canAlbum(s, albumId)
    hostOnly(role)
    await removePhotos(s, new Set(s.photos.filter((p) => p.albumId === albumId).map((p) => p.id)))
    s.albums = s.albums.filter((a) => a.id !== albumId)
    s.albumMembers = s.albumMembers.filter((m) => m.albumId !== albumId)
    s.messages = s.messages.filter((m) => m.albumId !== albumId)
    s.groupAlbums = s.groupAlbums.filter((g) => g.albumId !== albumId)
    await save()
  },
  albumMembers: async (albumId) => {
    const s = await load(); const { album: a, role } = canAlbum(s, albumId)
    const members = s.albumMembers.filter((m) => m.albumId === albumId)
      .map((m) => ({ ...userBits(userById(s, m.userId)!), role: m.role }))
      .sort((x, y) => Number(y.role === 'host') - Number(x.role === 'host') || x.name.localeCompare(y.name))
    if (role !== 'host') return { members, inviteCode: null, candidates: [] } satisfies AlbumMembers
    const candidates = s.members.filter((m) => m.spaceId === a.spaceId && !albumRole(s, albumId, m.userId))
      .map((m) => ({ ...userBits(userById(s, m.userId)!), spaceRole: m.role }))
      .sort((x, y) => Number(x.spaceRole === 'guest') - Number(y.spaceRole === 'guest') || x.name.localeCompare(y.name))
    return { members, inviteCode: a.inviteCode, candidates }
  },
  addAlbumMembers: async (albumId, userIds) => {
    const s = await load(); const { album: a, role } = canAlbum(s, albumId)
    hostOnly(role)
    let added = 0
    for (const uid of userIds) if (roleIn(s, a.spaceId, uid)) added += addToAlbum(s, albumId, uid)
    await save()
    return { added }
  },
  removeAlbumMember: async (albumId, userId) => {
    const s = await load(); const { u, album: a, role } = canAlbum(s, albumId)
    if (userId === a.createdBy) fail(400, "The host can't leave their own album")
    if (userId !== u.id && role !== 'host') fail(403, "Only the album's host can remove people")
    s.albumMembers = s.albumMembers.filter((m) => !(m.albumId === albumId && m.userId === userId)); await save()
  },
  resetAlbumLink: async (albumId) => {
    const s = await load(); const { album: a, role } = canAlbum(s, albumId)
    hostOnly(role)
    a.inviteCode = newCode(s); await save()
    return { inviteCode: a.inviteCode }
  },
  upload: async (albumId, files) => {
    const s = await load(); const { u, album: a, role } = canAlbum(s, albumId)
    if (a.locked && role !== 'host') fail(403, 'This album is locked. Only the host can add photos.')
    let t = now()
    for (const f of files) {
      const photoId = id(12)
      blobs.set(photoId, f)
      await kv('put', `img:${photoId}`, f)
      s.photos.push({ id: photoId, albumId, uploadedBy: u.id, originalName: f.name, size: f.size, createdAt: t++, hidden: false })
    }
    await save()
    return { uploaded: files.length }
  },
  deletePhoto: async (photoId) => {
    const s = await load(); const { u, photo, role } = canPhoto(s, photoId)
    if (role !== 'host' && photo.uploadedBy !== u.id) fail(403, "Only the uploader or the album's host can delete this")
    await removePhotos(s, new Set([photoId])); await save()
  },
  hidePhoto: async (photoId, hidden) => {
    const s = await load(); const { photo, role } = canPhoto(s, photoId)
    hostOnly(role)
    photo.hidden = hidden
    await save()
  },
  messages: async (albumId) => {
    const s = await load(); const { u, role } = canAlbum(s, albumId)
    const rows = s.messages.filter((m) => m.albumId === albumId && (m.status === 'approved' || m.userId === u.id || role === 'host'))
      .sort((a, b) => a.createdAt - b.createdAt).slice(-200)
    return Promise.all(rows.map(async (m): Promise<Message> => {
      const author = userById(s, m.userId)
      const p = m.photoId ? s.photos.find((x) => x.id === m.photoId) : undefined
      return {
        id: m.id, body: m.body, status: m.status, createdAt: m.createdAt, user: author ? userBits(author) : null,
        photo: p && visibleTo(p, u.id, role) ? { id: p.id, url: await urlFor(p.id) } : null,
      }
    }))
  },
  sendMessage: async (albumId, body, photoId) => {
    const s = await load(); const { u, album: a, role } = canAlbum(s, albumId)
    if (a.locked && role !== 'host') fail(403, 'This album is locked. Only the host can post.')
    body = body.trim().slice(0, 1000)
    if (!body) fail(400, 'Say something first')
    if (photoId && canPhoto(s, photoId).album.id !== albumId) fail(404, 'Photo not found')
    const status = a.approveComments && role !== 'host' ? 'pending' : 'approved'
    const m = { id: id(12), albumId, userId: u.id, body, photoId: photoId ?? null, status, createdAt: now() } as State['messages'][number]
    s.messages.push(m); await save()
    return { id: m.id, status }
  },
  approveMessage: async (messageId) => {
    const s = await load(); const m = s.messages.find((x) => x.id === messageId) ?? fail(404, 'Message not found')
    const { role } = canAlbum(s, m.albumId)
    if (role !== 'host') fail(403, "Only the album's host can approve messages")
    m.status = 'approved'; await save()
  },
  deleteMessage: async (messageId) => {
    const s = await load(); const m = s.messages.find((x) => x.id === messageId) ?? fail(404, 'Message not found')
    const { u, role } = canAlbum(s, m.albumId)
    if (role !== 'host' && m.userId !== u.id) fail(403, 'You can only delete your own messages')
    s.messages = s.messages.filter((x) => x.id !== messageId); await save()
  },
  groups: async () => {
    const s = await load(); const { u, spaceId } = currentSpace(s)
    const list = s.groups.filter((g) => g.spaceId === spaceId && groupAccess(s, g.id, u.id)).sort((a, b) => b.createdAt - a.createdAt)
    return Promise.all(list.map(async (g): Promise<GroupSummary> => {
      const albums = s.groupAlbums.filter((x) => x.groupId === g.id && albumRole(s, x.albumId, u.id)).sort((a, b) => a.at - b.at)
      const covers = albums.flatMap((x) => s.photos.filter((p) => p.albumId === x.albumId && isPublic(p)).sort(newestFirst).slice(0, 4)).slice(0, 4)
      return {
        id: g.id, name: g.name, emoji: g.emoji, createdAt: g.createdAt, hostName: userById(s, g.createdBy)?.name ?? null,
        role: g.createdBy === u.id ? 'host' : 'member', albumCount: albums.length, covers: await Promise.all(covers.map((p) => urlFor(p.id))),
      }
    }))
  },
  group: async (groupId) => {
    const s = await load(); const u = me(s)
    const { g, role } = groupAccess(s, groupId, u.id) ?? fail(404, 'Group not found')
    const host = userById(s, g.createdBy)
    const inGroup = s.groupAlbums.filter((x) => x.groupId === g.id).sort((a, b) => a.at - b.at)
    const albums = await Promise.all(inGroup.filter((x) => albumRole(s, x.albumId, u.id)).map((x) => albumSummary(s, s.albums.find((a) => a.id === x.albumId)!, u.id)))
    const candidates = role === 'host'
      ? s.albums.filter((a) => a.spaceId === g.spaceId && a.createdBy === u.id && !inGroup.some((x) => x.albumId === a.id))
        .sort((a, b) => b.createdAt - a.createdAt).map(({ id, name, emoji }) => ({ id, name, emoji }))
      : []
    return {
      id: g.id, name: g.name, emoji: g.emoji, role, host: host ? userBits(host) : null, albums,
      memberCount: s.groupMembers.filter((m) => m.groupId === g.id).length, candidates,
      inviteCode: role === 'host' ? g.inviteCode : null,
    } satisfies Group
  },
  createGroup: async (name, emoji, albumIds) => {
    const s = await load(); const { u, spaceId, role } = currentSpace(s)
    notGuest(role)
    name = name.trim().slice(0, 60)
    if (!name) fail(400, 'Give your group a name')
    const ids = checkHosted(s, albumIds, spaceId, u.id)
    const g = { id: id(), spaceId, name, emoji, createdBy: u.id, inviteCode: newCode(s), createdAt: now() }
    s.groups.push(g); setGroupAlbums(s, g.id, ids); await save()
    return { id: g.id }
  },
  updateGroup: async (groupId, patch) => {
    const s = await load(); const u = me(s)
    const { g, role } = groupAccess(s, groupId, u.id) ?? fail(404, 'Group not found')
    if (role !== 'host') fail(403, "Only the group's creator can change it")
    if ('name' in patch) { const n = String(patch.name ?? '').trim().slice(0, 60); if (!n) fail(400, 'Give your group a name'); g.name = n }
    if ('emoji' in patch) g.emoji = String(patch.emoji ?? '🗂️').slice(0, 8)
    if (patch.albumIds) setGroupAlbums(s, g.id, checkHosted(s, patch.albumIds, g.spaceId, u.id))
    await save()
  },
  deleteGroup: async (groupId) => {
    const s = await load(); const u = me(s)
    const { role } = groupAccess(s, groupId, u.id) ?? fail(404, 'Group not found')
    if (role !== 'host') fail(403, "Only the group's creator can delete it")
    s.groups = s.groups.filter((g) => g.id !== groupId)
    s.groupAlbums = s.groupAlbums.filter((x) => x.groupId !== groupId)
    s.groupMembers = s.groupMembers.filter((x) => x.groupId !== groupId)
    await save()
  },
  resetGroupLink: async (groupId) => {
    const s = await load(); const u = me(s)
    const { g, role } = groupAccess(s, groupId, u.id) ?? fail(404, 'Group not found')
    if (role !== 'host') fail(403, "Only the group's creator can reset the link")
    g.inviteCode = newCode(s); await save()
    return { inviteCode: g.inviteCode }
  },
  tagPerson: async (photoId, name) => {
    const s = await load(); const { spaceId } = canPhoto(s, photoId)
    name = name.trim().slice(0, 40)
    if (!name) fail(400, 'Name required')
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
    const s = await load(); const { u, spaceId } = currentSpace(s)
    const seen = (p: PhotoRow) => isPublic(p) && !!albumRole(s, p.albumId, u.id)
    const rows = await Promise.all(s.people.filter((p) => p.spaceId === spaceId).map(async (pe): Promise<PersonSummary> => {
      const photos = s.tags.filter((t) => t.personId === pe.id).map((t) => s.photos.find((p) => p.id === t.photoId)!).filter((p) => p && seen(p)).sort(newestFirst)
      return { id: pe.id, name: pe.name, photoCount: photos.length, coverUrl: photos[0] ? await urlFor(photos[0].id) : null }
    }))
    return rows.filter((r) => r.photoCount > 0).sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name))
  },
  person: async (personId) => {
    const s = await load(); const u = me(s)
    const pe = s.people.find((p) => p.id === personId)
    if (!pe || !roleIn(s, pe.spaceId, u.id)) fail(404, 'Person not found')
    const rows = s.tags.filter((t) => t.personId === personId).map((t) => s.photos.find((p) => p.id === t.photoId)!)
      .filter((p) => p && visibleTo(p, u.id, albumRole(s, p.albumId, u.id))).sort(newestFirst)
    return { id: pe!.id, name: pe!.name, photos: await Promise.all(rows.map((p) => toPhoto(s, p))) }
  },
  leaderboard: async () => {
    const s = await load(); const { u, spaceId } = currentSpace(s)
    const weekAgo = now() - 7 * 86400
    const mine = new Set(myAlbums(s, spaceId, u.id).map((a) => a.id))
    const folks = new Set(s.albumMembers.filter((m) => mine.has(m.albumId)).map((m) => m.userId))
    const photos = s.photos.filter((p) => mine.has(p.albumId) && isPublic(p))
    return [...folks].map((uid): LeaderRow => {
      const x = userById(s, uid)!
      const theirs = photos.filter((p) => p.uploadedBy === uid)
      return { ...userBits(x), photoCount: theirs.length, thisWeek: theirs.filter((p) => p.createdAt >= weekAgo).length, albumCount: new Set(theirs.map((p) => p.albumId)).size }
    }).sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name))
  },
  feed: async (savedOnly = false) => {
    const s = await load(); const { u, spaceId } = currentSpace(s)
    const mySaves = new Map(s.saves.filter((x) => x.userId === u.id).map((x) => [x.photoId, x.at]))
    const mine = new Set(myAlbums(s, spaceId, u.id).map((a) => a.id))
    const inSpace = s.photos.filter((p) => mine.has(p.albumId) && isPublic(p))
    const rows = savedOnly
      ? inSpace.filter((p) => mySaves.has(p.id)).sort((a, b) => mySaves.get(b.id)! - mySaves.get(a.id)!)
      : inSpace.sort(newestFirst)
    return Promise.all(rows.slice(0, 100).map(async (p): Promise<FeedPhoto> => {
      const a = s.albums.find((x) => x.id === p.albumId)!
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
