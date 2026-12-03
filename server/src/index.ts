import express, { type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { nanoid } from "nanoid";
import { AVATAR_DIR, db, freshCode, UPLOAD_DIR } from "./db.ts";
import { THEMES, hashPassword, newToken, normalizeBirthday, normalizeEmail, normalizePhone, verifyPassword } from "./auth.ts";

const app = express();
app.use(express.json());

const COLORS = ["#ff5c8a", "#ff9447", "#9b6bff", "#22b8a0", "#3d8bff", "#e85ad8", "#f2b705", "#ff6b6b"];
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/avif"]);
const SESSION_DAYS = 30;

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, nanoid(16) + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED.has(file.mimetype)),
});

// --- helpers --------------------------------------------------------------
type User = {
  id: string; username: string; name: string; color: string; email: string | null; phone: string | null
  avatar: string | null; birthday: string | null; theme: string
};
/** Columns for the signed-in user's own account (avatar as a URL). */
const ACCOUNT_COLS = "u.id, u.username, u.name, u.color, u.email, u.phone, '/avatars/' || u.avatar AS avatar, u.birthday, u.theme";
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const param = (req: Request, key: string) => String(req.params[key]);

function cookie(req: Request, name: string) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}
function startSession(res: Response, userId: string) {
  const token = newToken();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, userId);
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
}

/** Tiny in-memory limiter for login and invite-code guesses. */
const attempts = new Map<string, { n: number; until: number }>();
function tooMany(key: string, max = 10, windowMs = 10 * 60_000) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.until < now) { attempts.set(key, { n: 1, until: now + windowMs }); return false; }
  return ++a.n > max;
}

function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = cookie(req, "sid");
  const user = token && (db.prepare(`
    SELECT ${ACCOUNT_COLS} FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.created_at > unixepoch() - ?`).get(token, SESSION_DAYS * 86400) as User | undefined);
  if (!user) return fail(res, 401, "Please log in");
  res.locals.user = user;
  next();
}
const me = (res: Response) => res.locals.user as User;
type SpaceRole = "owner" | "member" | "guest";
const roleIn = (spaceId: string, userId: string) =>
  (db.prepare("SELECT role FROM space_members WHERE space_id = ? AND user_id = ?").get(spaceId, userId) as any)?.role as SpaceRole | undefined;

/** For list endpoints: the current space comes from the x-space-id header and must be one of yours. */
function requireSpace(req: Request, res: Response, next: NextFunction) {
  const spaceId = String(req.header("x-space-id") ?? "");
  const role = roleIn(spaceId, me(res).id);
  if (!role) return fail(res, 403, "You're not a member of this space");
  res.locals.spaceId = spaceId;
  res.locals.spaceRole = role;
  next();
}
/** Guests (people who came in through an album or group link) only see what they were invited to. */
function notGuest(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.spaceRole === "guest") return fail(res, 403, "Guests can't do that here. Ask a member of the space.");
  next();
}

// Albums have their own members. The creator is the host: the only one who can invite people,
// change settings or moderate. Single-album endpoints use canAlbum (album membership).
type AlbumAccess = {
  id: string; spaceId: string; hostId: string | null; name: string; role: "host" | "member"
  locked: number; approveComments: number
};
function albumAccess(albumId: string, userId: string) {
  return db.prepare(`
    SELECT a.id, a.space_id AS spaceId, a.created_by AS hostId, a.name, am.role,
           a.locked, a.approve_comments AS approveComments
    FROM albums a JOIN album_members am ON am.album_id = a.id AND am.user_id = ?
    WHERE a.id = ?`).get(userId, albumId) as AlbumAccess | undefined;
}
function canAlbum(req: Request, res: Response, next: NextFunction) {
  const album = albumAccess(param(req, "id"), me(res).id);
  if (!album) return fail(res, 404, "Album not found");
  res.locals.album = album;
  res.locals.spaceId = album.spaceId;
  next();
}
const album = (res: Response) => res.locals.album as AlbumAccess;
function hostOnly(_req: Request, res: Response, next: NextFunction) {
  if (album(res).role !== "host") return fail(res, 403, "Only the album's host can do that");
  next();
}

/** Photos a viewer may see. Needs `p` (photos) and `am` (the viewer's album_members row). */
const VISIBLE = "(am.role = 'host' OR p.uploaded_by = am.user_id OR p.hidden = 0)";
/** Photos everyone in the album sees (feed, covers, leaderboard). */
const PUBLIC = "(p.hidden = 0)";

type PhotoAccess = { id: string; albumId: string; uploadedBy: string | null; filename: string; originalName: string; spaceId: string; role: "host" | "member" };
function photoAccess(where: "p.id" | "p.filename", value: string, userId: string) {
  return db.prepare(`
    SELECT p.id, p.album_id AS albumId, p.uploaded_by AS uploadedBy, p.filename, p.original_name AS originalName,
           a.space_id AS spaceId, am.role
    FROM photos p JOIN albums a ON a.id = p.album_id
    JOIN album_members am ON am.album_id = a.id AND am.user_id = ?
    WHERE ${where} = ? AND ${VISIBLE}`).get(userId, value) as PhotoAccess | undefined;
}
function canPhoto(req: Request, res: Response, next: NextFunction) {
  const photo = photoAccess("p.id", param(req, "id"), me(res).id);
  if (!photo) return fail(res, 404, "Photo not found");
  res.locals.photo = photo;
  res.locals.spaceId = photo.spaceId;
  next();
}
const photo = (res: Response) => res.locals.photo as PhotoAccess;
/** People (tags) belong to a space; their photos are still filtered per album. */
function canPerson(req: Request, res: Response, next: NextFunction) {
  const spaceId = (db.prepare("SELECT space_id FROM people WHERE id = ?").get(param(req, "id")) as any)?.space_id;
  if (!spaceId || !roleIn(spaceId, me(res).id)) return fail(res, 404, "Person not found");
  res.locals.spaceId = spaceId;
  next();
}

const userCols = (a: string) => `${a}.id, ${a}.name, ${a}.color, '/avatars/' || ${a}.avatar AS avatar`;
const photoRow = `
  p.id, p.album_id AS albumId, p.original_name AS originalName, p.size, p.created_at AS createdAt,
  '/uploads/' || p.filename AS url, p.hidden,
  u.id AS uploaderId, u.name AS uploaderName, u.color AS uploaderColor, '/avatars/' || u.avatar AS uploaderAvatar`;
function withPeople<T extends { id: string; hidden?: number }>(photos: T[]) {
  const q = db.prepare(`SELECT pe.id, pe.name, pp.box FROM photo_people pp
                        JOIN people pe ON pe.id = pp.person_id WHERE pp.photo_id = ? ORDER BY pe.name`);
  return photos.map((p) => ({
    ...p,
    hidden: !!p.hidden,
    people: (q.all(p.id) as any[]).map((r) => ({ id: r.id, name: r.name, box: r.box ? JSON.parse(r.box) : null })),
  }));
}
function mySpaces(userId: string) {
  return db.prepare(`
    SELECT s.id, s.name, s.emoji, m.role,
           (SELECT COUNT(*) FROM space_members WHERE space_id = s.id AND role != 'guest') AS memberCount
    FROM space_members m JOIN spaces s ON s.id = m.space_id
    WHERE m.user_id = ? ORDER BY m.joined_at`).all(userId);
}
const spaceSummary = (spaceId: string, userId: string) => (mySpaces(userId) as any[]).find((s) => s.id === spaceId);

// --- joining by code: a space code, an album link or a group link ------------
/** Coming in through an album or group link makes you a guest of its space (unless you're already in it). */
const ensureInSpace = (spaceId: string, userId: string) =>
  db.prepare("INSERT OR IGNORE INTO space_members (space_id, user_id, role) VALUES (?, ?, 'guest')").run(spaceId, userId);
const addToAlbum = (albumId: string, userId: string) =>
  db.prepare("INSERT OR IGNORE INTO album_members (album_id, user_id, role) VALUES (?, ?, 'member')").run(albumId, userId);
const cleanCode = (raw: unknown) => String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
function findCode(code: string) {
  const space = db.prepare("SELECT id, name, emoji FROM spaces WHERE invite_code = ?").get(code) as any;
  if (space) return { kind: "space" as const, id: space.id, spaceId: space.id };
  const a = db.prepare("SELECT id, space_id FROM albums WHERE invite_code = ?").get(code) as any;
  if (a) return { kind: "album" as const, id: a.id, spaceId: a.space_id };
  const g = db.prepare("SELECT id, space_id FROM album_groups WHERE invite_code = ?").get(code) as any;
  if (g) return { kind: "group" as const, id: g.id, spaceId: g.space_id };
  return null;
}
function joinByCode(code: string, userId: string) {
  const found = findCode(code);
  if (!found) return null;
  if (found.kind === "space") {
    db.prepare(`INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'member')
                ON CONFLICT (space_id, user_id) DO UPDATE SET role = 'member' WHERE role = 'guest'`).run(found.id, userId);
    return { spaceId: found.id };
  }
  ensureInSpace(found.spaceId, userId);
  if (found.kind === "album") { addToAlbum(found.id, userId); return { spaceId: found.spaceId, albumId: found.id }; }
  db.prepare("INSERT OR IGNORE INTO album_group_members (group_id, user_id) VALUES (?, ?)").run(found.id, userId);
  for (const r of db.prepare("SELECT album_id FROM album_group_albums WHERE group_id = ?").all(found.id) as any[]) addToAlbum(r.album_id, userId);
  return { spaceId: found.spaceId, groupId: found.id };
}

// --- auth -----------------------------------------------------------------
/** Reads optional email + phone from a body; at least one is required. */
function readContact(body: any): { email: string | null; phone: string | null } | { error: string } {
  const rawEmail = String(body?.email ?? "").trim(), rawPhone = String(body?.phone ?? "").trim();
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawEmail && !email) return { error: "That email doesn't look right" };
  if (rawPhone && !phone) return { error: "That phone number doesn't look right. Include the country code if you're outside the US." };
  if (!email && !phone) return { error: "Add an email or a phone number" };
  return { email, phone };
}
function contactTaken(email: string | null, phone: string | null, exceptUserId = "") {
  if (email && db.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(email, exceptUserId)) return "That email is already linked to an account";
  if (phone && db.prepare("SELECT 1 FROM users WHERE phone = ? AND id != ?").get(phone, exceptUserId)) return "That phone number is already linked to an account";
  return null;
}

app.post("/api/auth/signup", (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 40);
  const username = String(req.body?.username ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  if (!name) return fail(res, 400, "What should we call you?");
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) return fail(res, 400, "Usernames are 3–20 letters, numbers, _ or .");
  if (password.length < 8) return fail(res, 400, "Passwords need at least 8 characters");
  const contact = readContact(req.body);
  if ("error" in contact) return fail(res, 400, contact.error);
  if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) return fail(res, 409, "That username is taken");
  const taken = contactTaken(contact.email, contact.phone);
  if (taken) return fail(res, 409, taken);
  const count = (db.prepare("SELECT COUNT(*) c FROM users").get() as any).c;
  const user: User = { id: nanoid(10), username, name, color: COLORS[count % COLORS.length], email: contact.email, phone: contact.phone,
    avatar: null, birthday: null, theme: "butter" };
  db.prepare("INSERT INTO users (id, username, name, color, password_hash, email, phone) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(user.id, username, name, user.color, hashPassword(password), contact.email, contact.phone);
  startSession(res, user.id);
  res.status(201).json({ user, spaces: [] });
});
app.post("/api/auth/login", (req, res) => {
  const login = String(req.body?.login ?? "").trim().toLowerCase();
  if (tooMany(`login:${req.ip}:${login}`)) return fail(res, 429, "Too many tries. Wait a few minutes.");
  const row = db.prepare(`SELECT ${ACCOUNT_COLS}, u.password_hash FROM users u WHERE u.username = ? OR u.email = ? OR u.phone = ?`)
    .get(login, normalizeEmail(login), normalizePhone(login)) as any;
  if (!row || !verifyPassword(String(req.body?.password ?? ""), row.password_hash)) return fail(res, 401, "Wrong login or password");
  startSession(res, row.id);
  const { password_hash: _, ...user } = row;
  res.json({ user, spaces: mySpaces(row.id) });
});
app.post("/api/auth/logout", (req, res) => {
  const token = cookie(req, "sid");
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  res.setHeader("Set-Cookie", "sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  res.status(204).end();
});
/** Change the linked email/phone. Needs the current password; at least one must remain. */
app.put("/api/me/contact", requireUser, (req, res) => {
  if (tooMany(`contact:${me(res).id}`)) return fail(res, 429, "Too many tries. Wait a few minutes.");
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(me(res).id) as any;
  if (!verifyPassword(String(req.body?.password ?? ""), row.password_hash)) return fail(res, 401, "That password isn't right");
  const contact = readContact(req.body);
  if ("error" in contact) return fail(res, 400, contact.error);
  const taken = contactTaken(contact.email, contact.phone, me(res).id);
  if (taken) return fail(res, 409, taken);
  db.prepare("UPDATE users SET email = ?, phone = ? WHERE id = ?").run(contact.email, contact.phone, me(res).id);
  res.json({ user: { ...me(res), ...contact }, spaces: mySpaces(me(res).id) });
});
/** Profile and preferences: display name, birthday ("MM-DD" or null to clear) and theme. */
app.patch("/api/me", requireUser, (req, res) => {
  const body = req.body ?? {};
  const u = { ...me(res) };
  if ("name" in body) {
    const name = String(body.name ?? "").trim().slice(0, 40);
    if (!name) return fail(res, 400, "What should we call you?");
    u.name = name;
  }
  if ("birthday" in body) {
    const birthday = body.birthday === null || body.birthday === "" ? null : normalizeBirthday(body.birthday);
    if (body.birthday && !birthday) return fail(res, 400, "That birthday isn't a real date");
    u.birthday = birthday;
  }
  if ("theme" in body) {
    if (!THEMES.includes(body.theme)) return fail(res, 400, "Unknown theme");
    u.theme = body.theme;
  }
  db.prepare("UPDATE users SET name = ?, birthday = ?, theme = ? WHERE id = ?").run(u.name, u.birthday, u.theme, u.id);
  res.json({ user: u, spaces: mySpaces(u.id) });
});

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: AVATAR_DIR,
    filename: (_req, file, cb) => cb(null, nanoid(16) + (file.mimetype === "image/png" ? ".png" : file.mimetype === "image/webp" ? ".webp" : ".jpg")),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)),
});
function setAvatar(userId: string, file: string | null) {
  const old = (db.prepare("SELECT avatar FROM users WHERE id = ?").get(userId) as any)?.avatar;
  db.prepare("UPDATE users SET avatar = ? WHERE id = ?").run(file, userId);
  if (old) fs.rm(path.join(AVATAR_DIR, path.basename(old)), { force: true }, () => {});
}
app.post("/api/me/avatar", requireUser, avatarUpload.single("avatar"), (req, res) => {
  if (!req.file) return fail(res, 400, "Pick a JPG, PNG or WebP image under 2 MB");
  setAvatar(me(res).id, req.file.filename);
  const user = { ...me(res), avatar: `/avatars/${req.file.filename}` };
  res.json({ user, spaces: mySpaces(user.id) });
});
app.delete("/api/me/avatar", requireUser, (_req, res) => {
  setAvatar(me(res).id, null);
  res.json({ user: { ...me(res), avatar: null }, spaces: mySpaces(me(res).id) });
});

app.get("/api/me", requireUser, (_req, res) => res.json({ user: me(res), spaces: mySpaces(me(res).id) }));

// --- spaces ---------------------------------------------------------------
app.post("/api/spaces", requireUser, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 50);
  const emoji = String(req.body?.emoji ?? "💗").slice(0, 8);
  if (!name) return fail(res, 400, "Give your space a name");
  const id = nanoid(10);
  db.prepare("INSERT INTO spaces (id, name, emoji, invite_code, created_by) VALUES (?, ?, ?, ?, ?)").run(id, name, emoji, freshCode(6), me(res).id);
  db.prepare("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'owner')").run(id, me(res).id);
  res.status(201).json({ id, name, emoji, role: "owner", memberCount: 1 });
});
/** One box for every kind of code: space invite codes, album links and group links. */
app.post("/api/join", requireUser, (req, res) => {
  if (tooMany(`join:${me(res).id}`)) return fail(res, 429, "Too many tries. Wait a few minutes.");
  const joined = joinByCode(cleanCode(req.body?.code), me(res).id);
  if (!joined) return fail(res, 404, "That code doesn't match anything. Check it and try again.");
  res.json({ ...joined, space: spaceSummary(joined.spaceId, me(res).id) });
});
/** What a link is for, shown before you log in or join. Public, so it reveals only names. */
app.get("/api/invites/:code", (req, res) => {
  if (tooMany(`invite:${req.ip}`, 60)) return fail(res, 429, "Too many tries. Wait a few minutes.");
  const found = findCode(cleanCode(param(req, "code")));
  if (!found) return fail(res, 404, "This link doesn't work anymore. Ask for a new one.");
  const space = db.prepare("SELECT name, emoji FROM spaces WHERE id = ?").get(found.spaceId) as any;
  const row = found.kind === "space" ? { ...space, host: db.prepare("SELECT created_by AS h FROM spaces WHERE id = ?").get(found.id) as any }
    : db.prepare(`SELECT name, emoji, created_by AS h FROM ${found.kind === "album" ? "albums" : "album_groups"} WHERE id = ?`).get(found.id) as any;
  const hostId = found.kind === "space" ? row.host?.h : row.h;
  const hostName = (db.prepare("SELECT name FROM users WHERE id = ?").get(hostId ?? "") as any)?.name ?? null;
  const albumCount = found.kind === "group" ? (db.prepare("SELECT COUNT(*) c FROM album_group_albums WHERE group_id = ?").get(found.id) as any).c : undefined;
  res.json({ kind: found.kind, name: row.name, emoji: row.emoji, spaceName: space.name, hostName, albumCount });
});
app.get("/api/spaces/:id", requireUser, (req, res) => {
  const role = roleIn(param(req, "id"), me(res).id);
  if (!role) return fail(res, 404, "Space not found");
  const space = db.prepare("SELECT id, name, emoji, invite_code AS inviteCode FROM spaces WHERE id = ?").get(param(req, "id")) as any;
  // guests don't get the space's member list
  const members = role === "guest" ? [] : db.prepare(`SELECT ${userCols("u")}, u.username, m.role FROM space_members m JOIN users u ON u.id = m.user_id
                              WHERE m.space_id = ? ORDER BY m.role = 'owner' DESC, m.role = 'guest', u.name`).all(space.id);
  res.json({ ...space, inviteCode: role === "owner" ? space.inviteCode : null, role, members });
});
app.post("/api/spaces/:id/invite-code", requireUser, (req, res) => {
  if (roleIn(param(req, "id"), me(res).id) !== "owner") return fail(res, 403, "Only owners can reset the code");
  const code = freshCode(6);
  db.prepare("UPDATE spaces SET invite_code = ? WHERE id = ?").run(code, param(req, "id"));
  res.json({ inviteCode: code });
});
/** Owners remove members; anyone can remove themselves (leave). Owners can't leave their own space.
 *  Albums and groups the person hosted move to the space owner, and they lose access to every album in the space. */
app.delete("/api/spaces/:id/members/:userId", requireUser, (req, res) => {
  const spaceId = param(req, "id"), target = param(req, "userId");
  const myRole = roleIn(spaceId, me(res).id);
  const targetRole = roleIn(spaceId, target);
  if (!myRole || !targetRole) return fail(res, 404, "Member not found");
  if (targetRole === "owner") return fail(res, 400, "Owners can't be removed");
  if (target !== me(res).id && myRole !== "owner") return fail(res, 403, "Only owners can remove members");
  const owner = (db.prepare("SELECT user_id FROM space_members WHERE space_id = ? AND role = 'owner'").get(spaceId) as any).user_id;
  for (const a of db.prepare("SELECT id FROM albums WHERE space_id = ? AND created_by = ?").all(spaceId, target) as any[]) {
    db.prepare("UPDATE albums SET created_by = ? WHERE id = ?").run(owner, a.id);
    db.prepare(`INSERT INTO album_members (album_id, user_id, role) VALUES (?, ?, 'host')
                ON CONFLICT (album_id, user_id) DO UPDATE SET role = 'host'`).run(a.id, owner);
  }
  db.prepare("UPDATE album_groups SET created_by = ? WHERE space_id = ? AND created_by = ?").run(owner, spaceId, target);
  db.prepare("DELETE FROM album_members WHERE user_id = ? AND album_id IN (SELECT id FROM albums WHERE space_id = ?)").run(target, spaceId);
  db.prepare("DELETE FROM album_group_members WHERE user_id = ? AND group_id IN (SELECT id FROM album_groups WHERE space_id = ?)").run(target, spaceId);
  db.prepare("DELETE FROM space_members WHERE space_id = ? AND user_id = ?").run(spaceId, target);
  res.status(204).end();
});

// --- photo files: only people who can see the photo can load it ---------------
app.get("/uploads/:file", requireUser, (req, res) => {
  if (!photoAccess("p.filename", param(req, "file"), me(res).id)) return res.status(404).end();
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.sendFile(path.join(UPLOAD_DIR, path.basename(param(req, "file"))));
});

// --- profile pictures: visible to you and to people who share a space with you
app.get("/avatars/:file", requireUser, (req, res) => {
  const owner = db.prepare("SELECT id FROM users WHERE avatar = ?").get(param(req, "file")) as any;
  const allowed = owner && (owner.id === me(res).id || db.prepare(`
    SELECT 1 FROM space_members a JOIN space_members b ON b.space_id = a.space_id
    WHERE a.user_id = ? AND b.user_id = ?`).get(me(res).id, owner.id));
  if (!allowed) return res.status(404).end();
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.sendFile(path.join(AVATAR_DIR, path.basename(param(req, "file"))));
});

// --- birthdays: members of the current space who added one ----------------
const thisYear = () => new Date().getUTCFullYear();
/** Server-side "is it their birthday", allowing a day either side for time zones. */
function birthdayIsNow(mmdd: string) {
  return [-1, 0, 1].some((d) => {
    const t = new Date(Date.now() + d * 86400_000);
    return `${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}` === mmdd ||
      (mmdd === "02-29" && t.getUTCMonth() === 1 && t.getUTCDate() === 28); // Feb 29 birthdays on Feb 28 in other years
  });
}
app.get("/api/birthdays", requireUser, requireSpace, (_req, res) => {
  const spaceId = res.locals.spaceId, year = thisYear();
  if (res.locals.spaceRole === "guest") return res.json([]);
  const rows = db.prepare(`
    SELECT u.id, u.name, u.color, '/avatars/' || u.avatar AS avatar, u.birthday
    FROM space_members m JOIN users u ON u.id = m.user_id
    WHERE m.space_id = ? AND m.role != 'guest' AND u.birthday IS NOT NULL ORDER BY u.birthday`).all(spaceId) as any[];
  const wishers = db.prepare(`
    SELECT u.id, u.name, u.color, '/avatars/' || u.avatar AS avatar FROM birthday_wishes w JOIN users u ON u.id = w.from_user
    WHERE w.space_id = ? AND w.to_user = ? AND w.year = ? ORDER BY w.created_at`);
  res.json(rows.map((r) => {
    const from = wishers.all(spaceId, r.id, year) as any[];
    return { ...r, wishers: from, wishedByMe: from.some((w) => w.id === me(res).id) };
  }));
});
app.post("/api/birthdays/:id/wish", requireUser, requireSpace, notGuest, (req, res) => {
  const spaceId = res.locals.spaceId, target = param(req, "id");
  if (target === me(res).id) return fail(res, 400, "You can't wish yourself happy birthday (but happy birthday!)");
  const row = roleIn(spaceId, target) !== "guest" && roleIn(spaceId, target) && (db.prepare("SELECT birthday FROM users WHERE id = ?").get(target) as any);
  if (!row?.birthday) return fail(res, 404, "Member not found");
  if (!birthdayIsNow(row.birthday)) return fail(res, 400, "It's not their birthday yet");
  db.prepare("INSERT OR IGNORE INTO birthday_wishes (space_id, to_user, from_user, year) VALUES (?, ?, ?, ?)").run(spaceId, target, me(res).id, thisYear());
  res.status(204).end();
});

// --- albums ---------------------------------------------------------------
const albumSummaryCols = `
  a.id, a.name, a.emoji, a.created_at AS createdAt, am.role, a.locked, h.name AS hostName,
  (SELECT COUNT(*) FROM photos p WHERE p.album_id = a.id AND ${VISIBLE}) AS photoCount,
  (SELECT COUNT(DISTINCT p.uploaded_by) FROM photos p WHERE p.album_id = a.id AND ${PUBLIC}) AS contributorCount,
  (SELECT COUNT(*) FROM album_members WHERE album_id = a.id) AS memberCount,
  CASE WHEN am.role = 'host' THEN
    (SELECT COUNT(*) FROM messages WHERE album_id = a.id AND status = 'pending') ELSE 0 END AS pendingCount`;
const coversQ = () => db.prepare(`SELECT '/uploads/' || p.filename AS url FROM photos p WHERE p.album_id = ? AND ${PUBLIC}
                                  ORDER BY p.created_at DESC LIMIT 4`);
const albumSummaries = (rows: any[]) => {
  const covers = coversQ();
  return rows.map((a) => ({ ...a, locked: !!a.locked, covers: (covers.all(a.id) as any[]).map((c) => c.url) }));
};
/** Albums in the current space that you're a member of. */
app.get("/api/albums", requireUser, requireSpace, (_req, res) => {
  res.json(albumSummaries(db.prepare(`
    SELECT ${albumSummaryCols}
    FROM albums a JOIN album_members am ON am.album_id = a.id AND am.user_id = ?
    LEFT JOIN users h ON h.id = a.created_by
    WHERE a.space_id = ? ORDER BY a.created_at DESC`).all(me(res).id, res.locals.spaceId)));
});
/** You host the albums you create. `addEveryone` invites the space's members (not guests) right away. */
app.post("/api/albums", requireUser, requireSpace, notGuest, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 60);
  const emoji = String(req.body?.emoji ?? "📷").slice(0, 8);
  if (!name) return fail(res, 400, "Album name required");
  const id = nanoid(10);
  db.prepare("INSERT INTO albums (id, space_id, name, emoji, created_by, invite_code) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, res.locals.spaceId, name, emoji, me(res).id, freshCode());
  db.prepare("INSERT INTO album_members (album_id, user_id, role) VALUES (?, ?, 'host')").run(id, me(res).id);
  if (req.body?.addEveryone)
    for (const m of db.prepare("SELECT user_id FROM space_members WHERE space_id = ? AND role != 'guest'").all(res.locals.spaceId) as any[])
      addToAlbum(id, m.user_id);
  res.status(201).json({ id, name, emoji });
});
app.get("/api/albums/:id", requireUser, canAlbum, (req, res) => {
  const a = album(res), uid = me(res).id;
  const row = db.prepare("SELECT id, name, emoji, created_at AS createdAt FROM albums WHERE id = ?").get(a.id) as any;
  const host = db.prepare(`SELECT ${userCols("u")} FROM users u WHERE u.id = ?`).get(a.hostId ?? "") ?? null;
  const photos = db.prepare(`SELECT ${photoRow} FROM photos p JOIN album_members am ON am.album_id = p.album_id AND am.user_id = ?
                             LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE p.album_id = ? AND ${VISIBLE} ORDER BY p.created_at DESC, p.rowid DESC`).all(uid, a.id) as any[];
  const members = db.prepare(`SELECT ${userCols("u")} FROM album_members m JOIN users u ON u.id = m.user_id
                              WHERE m.album_id = ? ORDER BY m.role = 'host' DESC, m.joined_at LIMIT 8`).all(a.id);
  const counts = db.prepare(`SELECT (SELECT COUNT(*) FROM album_members WHERE album_id = ?1) AS memberCount,
                                    (SELECT COUNT(*) FROM messages WHERE album_id = ?1 AND status = 'pending') AS pendingMessages`).get(a.id) as any;
  res.json({
    ...row, role: a.role, host, members, memberCount: counts.memberCount,
    pendingMessages: a.role === "host" ? counts.pendingMessages : 0,
    settings: { locked: !!a.locked, approveComments: !!a.approveComments },
    photos: withPeople(photos),
  });
});
/** Host settings: name/emoji, lock, approval for chat messages. Photos never need approval. */
app.patch("/api/albums/:id", requireUser, canAlbum, hostOnly, (req, res) => {
  const b = req.body ?? {}, a = album(res);
  const cur = db.prepare("SELECT name, emoji, locked, approve_comments AS ac FROM albums WHERE id = ?").get(a.id) as any;
  const name = "name" in b ? String(b.name ?? "").trim().slice(0, 60) : cur.name;
  if (!name) return fail(res, 400, "Album name required");
  const emoji = "emoji" in b ? String(b.emoji ?? "📷").slice(0, 8) : cur.emoji;
  const flag = (k: string, old: number) => (k in b ? (b[k] ? 1 : 0) : old);
  db.prepare("UPDATE albums SET name = ?, emoji = ?, locked = ?, approve_comments = ? WHERE id = ?")
    .run(name, emoji, flag("locked", cur.locked), flag("approveComments", cur.ac), a.id);
  res.status(204).end();
});
app.delete("/api/albums/:id", requireUser, canAlbum, hostOnly, (req, res) => {
  const files = db.prepare("SELECT filename FROM photos WHERE album_id = ?").all(album(res).id) as any[];
  db.prepare("DELETE FROM albums WHERE id = ?").run(album(res).id);
  files.forEach((f) => fs.rm(path.join(UPLOAD_DIR, f.filename), { force: true }, () => {}));
  res.status(204).end();
});

// --- album members: only the host can see the link and add or remove people --
app.get("/api/albums/:id/members", requireUser, canAlbum, (_req, res) => {
  const a = album(res);
  const members = db.prepare(`SELECT ${userCols("u")}, m.role FROM album_members m JOIN users u ON u.id = m.user_id
                              WHERE m.album_id = ? ORDER BY m.role = 'host' DESC, u.name`).all(a.id);
  if (a.role !== "host") return res.json({ members, inviteCode: null, candidates: [] });
  const inviteCode = (db.prepare("SELECT invite_code AS c FROM albums WHERE id = ?").get(a.id) as any).c;
  const candidates = db.prepare(`SELECT ${userCols("u")}, sm.role AS spaceRole FROM space_members sm JOIN users u ON u.id = sm.user_id
                                 WHERE sm.space_id = ? AND sm.user_id NOT IN (SELECT user_id FROM album_members WHERE album_id = ?)
                                 ORDER BY sm.role = 'guest', u.name`).all(a.spaceId, a.id);
  res.json({ members, inviteCode, candidates });
});
app.post("/api/albums/:id/members", requireUser, canAlbum, hostOnly, (req, res) => {
  const ids: string[] = Array.isArray(req.body?.userIds) ? req.body.userIds.map(String) : [];
  let added = 0;
  for (const uid of ids) if (roleIn(album(res).spaceId, uid)) added += Number(addToAlbum(album(res).id, uid).changes);
  res.json({ added });
});
/** The host removes people; anyone but the host can leave. */
app.delete("/api/albums/:id/members/:userId", requireUser, canAlbum, (req, res) => {
  const a = album(res), target = param(req, "userId");
  if (target === a.hostId) return fail(res, 400, "The host can't leave their own album");
  if (target !== me(res).id && a.role !== "host") return fail(res, 403, "Only the album's host can remove people");
  db.prepare("DELETE FROM album_members WHERE album_id = ? AND user_id = ?").run(a.id, target);
  res.status(204).end();
});
app.post("/api/albums/:id/invite-code", requireUser, canAlbum, hostOnly, (_req, res) => {
  const code = freshCode();
  db.prepare("UPDATE albums SET invite_code = ? WHERE id = ?").run(code, album(res).id);
  res.json({ inviteCode: code });
});

// --- photos ---------------------------------------------------------------
app.post("/api/albums/:id/photos", requireUser, canAlbum, (req, res, next) => {
  if (album(res).locked && album(res).role !== "host") return fail(res, 403, "This album is locked. Only the host can add photos.");
  next();
}, upload.array("photos", 50), (req, res) => {
  const a = album(res);
  const files = (req.files as Express.Multer.File[]) ?? [];
  const ins = db.prepare(`INSERT INTO photos (id, album_id, uploaded_by, filename, original_name, mime, size)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const f of files) ins.run(nanoid(12), a.id, me(res).id, f.filename, f.originalname, f.mimetype, f.size);
  res.status(201).json({ uploaded: files.length });
});
app.get("/api/photos/:id/download", requireUser, canPhoto, (_req, res) => {
  res.download(path.join(UPLOAD_DIR, photo(res).filename), photo(res).originalName);
});
/** The uploader or the album's host can delete a photo. */
app.delete("/api/photos/:id", requireUser, canPhoto, (_req, res) => {
  const p = photo(res);
  if (p.role !== "host" && p.uploadedBy !== me(res).id) return fail(res, 403, "Only the uploader or the album's host can delete this");
  db.prepare("DELETE FROM photos WHERE id = ?").run(p.id);
  fs.rm(path.join(UPLOAD_DIR, p.filename), { force: true }, () => {});
  res.status(204).end();
});
/** Host moderation: hide or unhide a photo (the host and uploader still see it). */
app.patch("/api/photos/:id", requireUser, canPhoto, (req, res) => {
  const p = photo(res);
  if (p.role !== "host") return fail(res, 403, "Only the album's host can do that");
  if ("hidden" in (req.body ?? {})) db.prepare("UPDATE photos SET hidden = ? WHERE id = ?").run(req.body.hidden ? 1 : 0, p.id);
  res.status(204).end();
});

// --- album chat -------------------------------------------------------------
app.get("/api/albums/:id/messages", requireUser, canAlbum, (_req, res) => {
  const a = album(res), uid = me(res).id;
  const rows = db.prepare(`
    SELECT m.id, m.body, m.status, m.created_at AS createdAt,
           u.id AS userId, u.name AS userName, u.color AS userColor, '/avatars/' || u.avatar AS userAvatar,
           p.id AS photoId, '/uploads/' || p.filename AS photoUrl
    FROM messages m LEFT JOIN users u ON u.id = m.user_id
    LEFT JOIN album_members am ON am.album_id = m.album_id AND am.user_id = ?1
    LEFT JOIN photos p ON p.id = m.photo_id AND ${VISIBLE}
    WHERE m.album_id = ?2 AND (m.status = 'approved' OR m.user_id = ?1 OR ?3 = 'host')
    ORDER BY m.created_at DESC, m.rowid DESC LIMIT 200`).all(uid, a.id, a.role) as any[];
  res.json(rows.reverse().map((r) => ({
    id: r.id, body: r.body, status: r.status, createdAt: r.createdAt,
    user: r.userId ? { id: r.userId, name: r.userName, color: r.userColor, avatar: r.userAvatar } : null,
    photo: r.photoId ? { id: r.photoId, url: r.photoUrl } : null,
  })));
});
app.post("/api/albums/:id/messages", requireUser, canAlbum, (req, res) => {
  const a = album(res);
  if (tooMany(`chat:${me(res).id}`, 30, 60_000)) return fail(res, 429, "Slow down a little 🙂");
  if (a.locked && a.role !== "host") return fail(res, 403, "This album is locked. Only the host can post.");
  const body = String(req.body?.body ?? "").trim().slice(0, 1000);
  if (!body) return fail(res, 400, "Say something first");
  let photoId: string | null = null;
  if (req.body?.photoId) {
    const p = photoAccess("p.id", String(req.body.photoId), me(res).id);
    if (!p || p.albumId !== a.id) return fail(res, 404, "Photo not found");
    photoId = p.id;
  }
  const status = a.approveComments && a.role !== "host" ? "pending" : "approved";
  const id = nanoid(12);
  db.prepare("INSERT INTO messages (id, album_id, user_id, body, photo_id, status) VALUES (?, ?, ?, ?, ?, ?)").run(id, a.id, me(res).id, body, photoId, status);
  res.status(201).json({ id, status });
});
function messageAccess(req: Request, res: Response) {
  const m = db.prepare("SELECT id, album_id AS albumId, user_id AS userId FROM messages WHERE id = ?").get(param(req, "id")) as any;
  const a = m && albumAccess(m.albumId, me(res).id);
  return m && a ? { m, a } : null;
}
app.post("/api/messages/:id/approve", requireUser, (req, res) => {
  const x = messageAccess(req, res);
  if (!x) return fail(res, 404, "Message not found");
  if (x.a.role !== "host") return fail(res, 403, "Only the album's host can approve messages");
  db.prepare("UPDATE messages SET status = 'approved' WHERE id = ?").run(x.m.id);
  res.status(204).end();
});
/** Authors delete their own messages; the host can delete any. */
app.delete("/api/messages/:id", requireUser, (req, res) => {
  const x = messageAccess(req, res);
  if (!x) return fail(res, 404, "Message not found");
  if (x.a.role !== "host" && x.m.userId !== me(res).id) return fail(res, 403, "You can only delete your own messages");
  db.prepare("DELETE FROM messages WHERE id = ?").run(x.m.id);
  res.status(204).end();
});

// --- album groups: one link for several albums by the same host ---------------
function groupAccess(groupId: string, userId: string) {
  const g = db.prepare(`SELECT g.id, g.space_id AS spaceId, g.name, g.emoji, g.created_by AS hostId, g.invite_code AS inviteCode, g.created_at AS createdAt
                        FROM album_groups g WHERE g.id = ?`).get(groupId) as any;
  if (!g || !roleIn(g.spaceId, userId)) return null;
  const isHost = g.hostId === userId;
  if (!isHost && !db.prepare("SELECT 1 FROM album_group_members WHERE group_id = ? AND user_id = ?").get(groupId, userId)) return null;
  return { ...g, role: isHost ? "host" : "member" } as { id: string; spaceId: string; name: string; emoji: string; hostId: string; inviteCode: string; role: "host" | "member" };
}
/** Albums you can add to a group: ones you host in that space. */
function checkHostedAlbums(ids: unknown, spaceId: string, userId: string) {
  const list = Array.isArray(ids) ? [...new Set(ids.map(String))] : [];
  const ok = list.every((id) => db.prepare("SELECT 1 FROM albums WHERE id = ? AND space_id = ? AND created_by = ?").get(id, spaceId, userId));
  return ok ? list : null;
}
function setGroupAlbums(groupId: string, albumIds: string[]) {
  db.prepare(`DELETE FROM album_group_albums WHERE group_id = ? AND album_id NOT IN (SELECT value FROM json_each(?))`).run(groupId, JSON.stringify(albumIds));
  const members = db.prepare("SELECT user_id FROM album_group_members WHERE group_id = ?").all(groupId) as any[];
  for (const id of albumIds) {
    db.prepare("INSERT OR IGNORE INTO album_group_albums (group_id, album_id) VALUES (?, ?)").run(groupId, id);
    for (const m of members) addToAlbum(id, m.user_id); // people who joined by the group link get new albums too
  }
}
app.get("/api/groups", requireUser, requireSpace, (_req, res) => {
  const uid = me(res).id;
  const groups = db.prepare(`
    SELECT g.id, g.name, g.emoji, g.created_at AS createdAt, h.name AS hostName,
           CASE WHEN g.created_by = ?1 THEN 'host' ELSE 'member' END AS role
    FROM album_groups g LEFT JOIN users h ON h.id = g.created_by
    WHERE g.space_id = ?2 AND (g.created_by = ?1 OR EXISTS (SELECT 1 FROM album_group_members WHERE group_id = g.id AND user_id = ?1))
    ORDER BY g.created_at DESC`).all(uid, res.locals.spaceId) as any[];
  const albums = db.prepare(`SELECT ga.album_id AS id FROM album_group_albums ga JOIN album_members am ON am.album_id = ga.album_id AND am.user_id = ?
                             WHERE ga.group_id = ? ORDER BY ga.added_at`);
  const covers = coversQ();
  res.json(groups.map((g) => {
    const ids = (albums.all(uid, g.id) as any[]).map((r) => r.id);
    return { ...g, albumCount: ids.length, covers: ids.flatMap((id) => (covers.all(id) as any[]).map((c) => c.url)).slice(0, 4) };
  }));
});
app.post("/api/groups", requireUser, requireSpace, notGuest, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 60);
  const emoji = String(req.body?.emoji ?? "🗂️").slice(0, 8);
  if (!name) return fail(res, 400, "Give your group a name");
  const albumIds = checkHostedAlbums(req.body?.albumIds, res.locals.spaceId, me(res).id);
  if (!albumIds) return fail(res, 403, "You can only group albums you host");
  const id = nanoid(10);
  db.prepare("INSERT INTO album_groups (id, space_id, name, emoji, created_by, invite_code) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, res.locals.spaceId, name, emoji, me(res).id, freshCode());
  setGroupAlbums(id, albumIds);
  res.status(201).json({ id });
});
app.get("/api/groups/:id", requireUser, (req, res) => {
  const g = groupAccess(param(req, "id"), me(res).id);
  if (!g) return fail(res, 404, "Group not found");
  const uid = me(res).id;
  const host = db.prepare(`SELECT ${userCols("u")} FROM users u WHERE u.id = ?`).get(g.hostId ?? "") ?? null;
  const albums = albumSummaries(db.prepare(`
    SELECT ${albumSummaryCols}
    FROM album_group_albums ga JOIN albums a ON a.id = ga.album_id
    JOIN album_members am ON am.album_id = a.id AND am.user_id = ?
    LEFT JOIN users h ON h.id = a.created_by
    WHERE ga.group_id = ? ORDER BY ga.added_at`).all(uid, g.id));
  const memberCount = (db.prepare("SELECT COUNT(*) c FROM album_group_members WHERE group_id = ?").get(g.id) as any).c;
  const candidates = g.role === "host" ? db.prepare(`SELECT id, name, emoji FROM albums WHERE space_id = ? AND created_by = ?
                                                     AND id NOT IN (SELECT album_id FROM album_group_albums WHERE group_id = ?)
                                                     ORDER BY created_at DESC`).all(g.spaceId, uid, g.id) : [];
  res.json({ id: g.id, name: g.name, emoji: g.emoji, role: g.role, host, albums, memberCount, candidates,
             inviteCode: g.role === "host" ? g.inviteCode : null });
});
app.patch("/api/groups/:id", requireUser, (req, res) => {
  const g = groupAccess(param(req, "id"), me(res).id);
  if (!g) return fail(res, 404, "Group not found");
  if (g.role !== "host") return fail(res, 403, "Only the group's creator can change it");
  const b = req.body ?? {};
  const name = "name" in b ? String(b.name ?? "").trim().slice(0, 60) : g.name;
  if (!name) return fail(res, 400, "Give your group a name");
  const emoji = "emoji" in b ? String(b.emoji ?? "🗂️").slice(0, 8) : g.emoji;
  if ("albumIds" in b) {
    const albumIds = checkHostedAlbums(b.albumIds, g.spaceId, me(res).id);
    if (!albumIds) return fail(res, 403, "You can only group albums you host");
    setGroupAlbums(g.id, albumIds);
  }
  db.prepare("UPDATE album_groups SET name = ?, emoji = ? WHERE id = ?").run(name, emoji, g.id);
  res.status(204).end();
});
/** Deleting a group keeps its albums and everyone's access to them. */
app.delete("/api/groups/:id", requireUser, (req, res) => {
  const g = groupAccess(param(req, "id"), me(res).id);
  if (!g) return fail(res, 404, "Group not found");
  if (g.role !== "host") return fail(res, 403, "Only the group's creator can delete it");
  db.prepare("DELETE FROM album_groups WHERE id = ?").run(g.id);
  res.status(204).end();
});
app.post("/api/groups/:id/invite-code", requireUser, (req, res) => {
  const g = groupAccess(param(req, "id"), me(res).id);
  if (!g) return fail(res, 404, "Group not found");
  if (g.role !== "host") return fail(res, 403, "Only the group's creator can reset the link");
  const code = freshCode();
  db.prepare("UPDATE album_groups SET invite_code = ? WHERE id = ?").run(code, g.id);
  res.json({ inviteCode: code });
});

// --- people in photos (counts and photos only from albums you can see) --------
app.get("/api/people", requireUser, requireSpace, (_req, res) => {
  const uid = me(res).id;
  const rows = db.prepare(`
    SELECT pe.id, pe.name, COUNT(p.id) AS photoCount, MAX(p.created_at) AS latest
    FROM people pe JOIN photo_people pp ON pp.person_id = pe.id
    JOIN photos p ON p.id = pp.photo_id AND ${PUBLIC}
    JOIN album_members am ON am.album_id = p.album_id AND am.user_id = ?
    WHERE pe.space_id = ? GROUP BY pe.id ORDER BY photoCount DESC, pe.name`).all(uid, res.locals.spaceId) as any[];
  const cover = db.prepare(`SELECT '/uploads/' || p.filename AS url FROM photo_people pp JOIN photos p ON p.id = pp.photo_id
                            JOIN album_members am ON am.album_id = p.album_id AND am.user_id = ?
                            WHERE pp.person_id = ? AND ${PUBLIC} ORDER BY p.created_at DESC LIMIT 1`);
  res.json(rows.map(({ latest: _, ...r }) => ({ ...r, coverUrl: (cover.get(uid, r.id) as any)?.url ?? null })));
});
app.get("/api/people/:id", requireUser, canPerson, (req, res) => {
  const person = db.prepare("SELECT id, name FROM people WHERE id = ?").get(param(req, "id"));
  const photos = db.prepare(`SELECT ${photoRow} FROM photo_people pp JOIN photos p ON p.id = pp.photo_id
                             JOIN album_members am ON am.album_id = p.album_id AND am.user_id = ?
                             LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE pp.person_id = ? AND ${VISIBLE} ORDER BY p.created_at DESC`).all(me(res).id, param(req, "id")) as any[];
  res.json({ ...(person as object), photos: withPeople(photos) });
});
app.post("/api/photos/:id/people", requireUser, canPhoto, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 40);
  if (!name) return fail(res, 400, "Name required");
  const spaceId = res.locals.spaceId;
  db.prepare("INSERT INTO people (id, space_id, name) VALUES (?, ?, ?) ON CONFLICT(space_id, name) DO NOTHING").run(nanoid(10), spaceId, name);
  const person = db.prepare("SELECT id, name FROM people WHERE space_id = ? AND name = ?").get(spaceId, name) as any;
  const box = req.body?.box ? JSON.stringify(req.body.box) : null;
  db.prepare("INSERT OR REPLACE INTO photo_people (photo_id, person_id, box) VALUES (?, ?, ?)").run(param(req, "id"), person.id, box);
  res.status(201).json(person);
});
app.delete("/api/photos/:id/people/:personId", requireUser, canPhoto, (req, res) => {
  db.prepare("DELETE FROM photo_people WHERE photo_id = ? AND person_id = ?").run(param(req, "id"), param(req, "personId"));
  res.status(204).end();
});

// --- feed: newest approved photos from albums you're in, with likes and your saves
app.get("/api/feed", requireUser, requireSpace, (req, res) => {
  const uid = me(res).id;
  const savedOnly = req.query.saved === "1";
  const photos = db.prepare(`
    SELECT ${photoRow}, a.name AS albumName, a.emoji AS albumEmoji,
           (SELECT COUNT(*) FROM likes WHERE photo_id = p.id) AS likeCount,
           EXISTS (SELECT 1 FROM likes WHERE photo_id = p.id AND user_id = ?1) AS liked,
           EXISTS (SELECT 1 FROM saves WHERE photo_id = p.id AND user_id = ?1) AS saved
    FROM photos p JOIN albums a ON a.id = p.album_id LEFT JOIN users u ON u.id = p.uploaded_by
    JOIN album_members am ON am.album_id = a.id AND am.user_id = ?1
    ${savedOnly ? "JOIN saves s ON s.photo_id = p.id AND s.user_id = ?1" : ""}
    WHERE a.space_id = ?2 AND ${PUBLIC}
    ORDER BY ${savedOnly ? "s.created_at" : "p.created_at"} DESC, p.rowid DESC LIMIT 100`).all(uid, res.locals.spaceId) as any[];
  res.json(withPeople(photos.map((p) => ({ ...p, liked: !!p.liked, saved: !!p.saved }))));
});
for (const [route, table] of [["like", "likes"], ["save", "saves"]] as const) {
  app.post(`/api/photos/:id/${route}`, requireUser, canPhoto, (req, res) => {
    db.prepare(`INSERT OR IGNORE INTO ${table} (user_id, photo_id) VALUES (?, ?)`).run(me(res).id, param(req, "id"));
    res.status(204).end();
  });
  app.delete(`/api/photos/:id/${route}`, requireUser, canPhoto, (req, res) => {
    db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND photo_id = ?`).run(me(res).id, param(req, "id"));
    res.status(204).end();
  });
}

// --- leaderboard: everyone who shares an album with you, counting photos in those albums
app.get("/api/leaderboard", requireUser, requireSpace, (_req, res) => {
  res.json(db.prepare(`
    WITH mine AS (SELECT am.album_id FROM album_members am JOIN albums a ON a.id = am.album_id WHERE am.user_id = ?1 AND a.space_id = ?2),
         folks AS (SELECT DISTINCT user_id FROM album_members WHERE album_id IN (SELECT album_id FROM mine))
    SELECT ${userCols("u")},
           COUNT(p.id) AS photoCount,
           COUNT(CASE WHEN p.created_at >= unixepoch() - 7*86400 THEN 1 END) AS thisWeek,
           COUNT(DISTINCT p.album_id) AS albumCount
    FROM folks f JOIN users u ON u.id = f.user_id
    LEFT JOIN photos p ON p.uploaded_by = u.id AND p.album_id IN (SELECT album_id FROM mine) AND ${PUBLIC}
    GROUP BY u.id ORDER BY photoCount DESC, u.name`).all(me(res).id, res.locals.spaceId));
});

const PORT = Number(process.env.PORT ?? 3001);
app.listen(PORT, () => console.log(`📸 myphoto api on http://localhost:${PORT}`));
