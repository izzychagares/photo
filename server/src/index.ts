import express, { type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { nanoid } from "nanoid";
import { AVATAR_DIR, db, UPLOAD_DIR } from "./db.ts";
import { THEMES, hashPassword, newInviteCode, newToken, normalizeBirthday, normalizeEmail, normalizePhone, verifyPassword } from "./auth.ts";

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
const roleIn = (spaceId: string, userId: string) =>
  (db.prepare("SELECT role FROM space_members WHERE space_id = ? AND user_id = ?").get(spaceId, userId) as any)?.role as
    | "owner" | "member" | undefined;

/** For list endpoints: the current space comes from the x-space-id header and must be one of yours. */
function requireSpace(req: Request, res: Response, next: NextFunction) {
  const spaceId = String(req.header("x-space-id") ?? "");
  if (!roleIn(spaceId, me(res).id)) return fail(res, 403, "You're not a member of this space");
  res.locals.spaceId = spaceId;
  next();
}
/** For single-resource endpoints: look up the resource's space and check membership. */
function requireAccess(lookup: (id: string) => string | undefined, what: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const spaceId = lookup(param(req, "id"));
    if (!spaceId || !roleIn(spaceId, me(res).id)) return fail(res, 404, `${what} not found`);
    res.locals.spaceId = spaceId;
    next();
  };
}
const albumSpace = (id: string) => (db.prepare("SELECT space_id FROM albums WHERE id = ?").get(id) as any)?.space_id;
const photoSpace = (id: string) =>
  (db.prepare("SELECT a.space_id FROM photos p JOIN albums a ON a.id = p.album_id WHERE p.id = ?").get(id) as any)?.space_id;
const personSpace = (id: string) => (db.prepare("SELECT space_id FROM people WHERE id = ?").get(id) as any)?.space_id;
const canAlbum = requireAccess(albumSpace, "Album");
const canPhoto = requireAccess(photoSpace, "Photo");
const canPerson = requireAccess(personSpace, "Person");

const photoRow = `
  p.id, p.album_id AS albumId, p.original_name AS originalName, p.size, p.created_at AS createdAt,
  '/uploads/' || p.filename AS url,
  u.id AS uploaderId, u.name AS uploaderName, u.color AS uploaderColor, '/avatars/' || u.avatar AS uploaderAvatar`;
function withPeople<T extends { id: string }>(photos: T[]) {
  const q = db.prepare(`SELECT pe.id, pe.name, pp.box FROM photo_people pp
                        JOIN people pe ON pe.id = pp.person_id WHERE pp.photo_id = ? ORDER BY pe.name`);
  return photos.map((p) => ({
    ...p,
    people: (q.all(p.id) as any[]).map((r) => ({ id: r.id, name: r.name, box: r.box ? JSON.parse(r.box) : null })),
  }));
}
function mySpaces(userId: string) {
  return db.prepare(`
    SELECT s.id, s.name, s.emoji, m.role,
           (SELECT COUNT(*) FROM space_members WHERE space_id = s.id) AS memberCount
    FROM space_members m JOIN spaces s ON s.id = m.space_id
    WHERE m.user_id = ? ORDER BY m.joined_at`).all(userId);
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
  db.prepare("INSERT INTO spaces (id, name, emoji, invite_code, created_by) VALUES (?, ?, ?, ?, ?)").run(id, name, emoji, newInviteCode(), me(res).id);
  db.prepare("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'owner')").run(id, me(res).id);
  res.status(201).json({ id, name, emoji, role: "owner", memberCount: 1 });
});
app.post("/api/spaces/join", requireUser, (req, res) => {
  if (tooMany(`join:${me(res).id}`)) return fail(res, 429, "Too many tries. Wait a few minutes.");
  const code = String(req.body?.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const space = db.prepare("SELECT id, name, emoji FROM spaces WHERE invite_code = ?").get(code) as any;
  if (!space) return fail(res, 404, "That code doesn't match any space");
  db.prepare("INSERT OR IGNORE INTO space_members (space_id, user_id, role) VALUES (?, ?, 'member')").run(space.id, me(res).id);
  res.json({ ...space, role: roleIn(space.id, me(res).id) });
});
app.get("/api/spaces/:id", requireUser, (req, res) => {
  const role = roleIn(param(req, "id"), me(res).id);
  if (!role) return fail(res, 404, "Space not found");
  const space = db.prepare("SELECT id, name, emoji, invite_code AS inviteCode FROM spaces WHERE id = ?").get(param(req, "id")) as any;
  const members = db.prepare(`SELECT u.id, u.name, u.username, u.color, '/avatars/' || u.avatar AS avatar, m.role FROM space_members m JOIN users u ON u.id = m.user_id
                              WHERE m.space_id = ? ORDER BY m.role = 'owner' DESC, u.name`).all(space.id);
  res.json({ ...space, inviteCode: role === "owner" ? space.inviteCode : null, role, members });
});
app.post("/api/spaces/:id/invite-code", requireUser, (req, res) => {
  if (roleIn(param(req, "id"), me(res).id) !== "owner") return fail(res, 403, "Only owners can reset the code");
  const code = newInviteCode();
  db.prepare("UPDATE spaces SET invite_code = ? WHERE id = ?").run(code, param(req, "id"));
  res.json({ inviteCode: code });
});
/** Owners remove members; anyone can remove themselves (leave). Owners can't leave their own space. */
app.delete("/api/spaces/:id/members/:userId", requireUser, (req, res) => {
  const spaceId = param(req, "id"), target = param(req, "userId");
  const myRole = roleIn(spaceId, me(res).id);
  const targetRole = roleIn(spaceId, target);
  if (!myRole || !targetRole) return fail(res, 404, "Member not found");
  if (targetRole === "owner") return fail(res, 400, "Owners can't be removed");
  if (target !== me(res).id && myRole !== "owner") return fail(res, 403, "Only owners can remove members");
  db.prepare("DELETE FROM space_members WHERE space_id = ? AND user_id = ?").run(spaceId, target);
  res.status(204).end();
});

// --- photo files: only members of the photo's space can load them -----------
app.get("/uploads/:file", requireUser, (req, res) => {
  const row = db.prepare("SELECT a.space_id FROM photos p JOIN albums a ON a.id = p.album_id WHERE p.filename = ?").get(param(req, "file")) as any;
  if (!row || !roleIn(row.space_id, me(res).id)) return res.status(404).end();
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
  const rows = db.prepare(`
    SELECT u.id, u.name, u.color, '/avatars/' || u.avatar AS avatar, u.birthday
    FROM space_members m JOIN users u ON u.id = m.user_id
    WHERE m.space_id = ? AND u.birthday IS NOT NULL ORDER BY u.birthday`).all(spaceId) as any[];
  const wishers = db.prepare(`
    SELECT u.id, u.name, u.color, '/avatars/' || u.avatar AS avatar FROM birthday_wishes w JOIN users u ON u.id = w.from_user
    WHERE w.space_id = ? AND w.to_user = ? AND w.year = ? ORDER BY w.created_at`);
  res.json(rows.map((r) => {
    const from = wishers.all(spaceId, r.id, year) as any[];
    return { ...r, wishers: from, wishedByMe: from.some((w) => w.id === me(res).id) };
  }));
});
app.post("/api/birthdays/:id/wish", requireUser, requireSpace, (req, res) => {
  const spaceId = res.locals.spaceId, target = param(req, "id");
  if (target === me(res).id) return fail(res, 400, "You can't wish yourself happy birthday (but happy birthday!)");
  const row = roleIn(spaceId, target) && (db.prepare("SELECT birthday FROM users WHERE id = ?").get(target) as any);
  if (!row?.birthday) return fail(res, 404, "Member not found");
  if (!birthdayIsNow(row.birthday)) return fail(res, 400, "It's not their birthday yet");
  db.prepare("INSERT OR IGNORE INTO birthday_wishes (space_id, to_user, from_user, year) VALUES (?, ?, ?, ?)").run(spaceId, target, me(res).id, thisYear());
  res.status(204).end();
});

// --- albums ---------------------------------------------------------------
app.get("/api/albums", requireUser, requireSpace, (_req, res) => {
  const albums = db.prepare(`
    SELECT a.id, a.name, a.emoji, a.created_at AS createdAt,
           (SELECT COUNT(*) FROM photos WHERE album_id = a.id) AS photoCount,
           (SELECT COUNT(DISTINCT uploaded_by) FROM photos WHERE album_id = a.id) AS contributorCount
    FROM albums a WHERE a.space_id = ? ORDER BY a.created_at DESC`).all(res.locals.spaceId) as any[];
  const covers = db.prepare(`SELECT '/uploads/' || filename AS url FROM photos WHERE album_id = ? ORDER BY created_at DESC LIMIT 4`);
  res.json(albums.map((a) => ({ ...a, covers: (covers.all(a.id) as any[]).map((c) => c.url) })));
});
app.post("/api/albums", requireUser, requireSpace, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 60);
  const emoji = String(req.body?.emoji ?? "📷").slice(0, 8);
  if (!name) return fail(res, 400, "Album name required");
  const id = nanoid(10);
  db.prepare("INSERT INTO albums (id, space_id, name, emoji, created_by) VALUES (?, ?, ?, ?, ?)").run(id, res.locals.spaceId, name, emoji, me(res).id);
  res.status(201).json({ id, name, emoji });
});
app.get("/api/albums/:id", requireUser, canAlbum, (req, res) => {
  const album = db.prepare("SELECT id, name, emoji, created_at AS createdAt FROM albums WHERE id = ?").get(param(req, "id"));
  const photos = db.prepare(`SELECT ${photoRow} FROM photos p LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE p.album_id = ? ORDER BY p.created_at DESC, p.rowid DESC`).all(param(req, "id")) as any[];
  res.json({ ...(album as object), photos: withPeople(photos) });
});
app.delete("/api/albums/:id", requireUser, canAlbum, (req, res) => {
  const files = db.prepare("SELECT filename FROM photos WHERE album_id = ?").all(param(req, "id")) as any[];
  db.prepare("DELETE FROM albums WHERE id = ?").run(param(req, "id"));
  files.forEach((f) => fs.rm(path.join(UPLOAD_DIR, f.filename), { force: true }, () => {}));
  res.status(204).end();
});

// --- photos ---------------------------------------------------------------
app.post("/api/albums/:id/photos", requireUser, canAlbum, upload.array("photos", 50), (req, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  const ins = db.prepare(`INSERT INTO photos (id, album_id, uploaded_by, filename, original_name, mime, size)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const f of files) ins.run(nanoid(12), param(req, "id"), me(res).id, f.filename, f.originalname, f.mimetype, f.size);
  res.status(201).json({ uploaded: files.length });
});
app.get("/api/photos/:id/download", requireUser, canPhoto, (req, res) => {
  const p = db.prepare("SELECT filename, original_name FROM photos WHERE id = ?").get(param(req, "id")) as any;
  res.download(path.join(UPLOAD_DIR, p.filename), p.original_name);
});
app.delete("/api/photos/:id", requireUser, canPhoto, (req, res) => {
  const p = db.prepare("SELECT filename FROM photos WHERE id = ?").get(param(req, "id")) as any;
  db.prepare("DELETE FROM photos WHERE id = ?").run(param(req, "id"));
  fs.rm(path.join(UPLOAD_DIR, p.filename), { force: true }, () => {});
  res.status(204).end();
});

// --- people in photos -----------------------------------------------------
app.get("/api/people", requireUser, requireSpace, (_req, res) => {
  res.json(db.prepare(`
    SELECT pe.id, pe.name, COUNT(pp.photo_id) AS photoCount,
           (SELECT '/uploads/' || ph.filename FROM photo_people x JOIN photos ph ON ph.id = x.photo_id
             WHERE x.person_id = pe.id ORDER BY ph.created_at DESC LIMIT 1) AS coverUrl
    FROM people pe LEFT JOIN photo_people pp ON pp.person_id = pe.id
    WHERE pe.space_id = ?
    GROUP BY pe.id HAVING photoCount > 0 ORDER BY photoCount DESC, pe.name`).all(res.locals.spaceId));
});
app.get("/api/people/:id", requireUser, canPerson, (req, res) => {
  const person = db.prepare("SELECT id, name FROM people WHERE id = ?").get(param(req, "id"));
  const photos = db.prepare(`SELECT ${photoRow} FROM photo_people pp JOIN photos p ON p.id = pp.photo_id
                             LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE pp.person_id = ? ORDER BY p.created_at DESC`).all(param(req, "id")) as any[];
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

// --- feed: newest photos in the space, with likes and the viewer's saves ----
app.get("/api/feed", requireUser, requireSpace, (req, res) => {
  const uid = me(res).id;
  const savedOnly = req.query.saved === "1";
  const photos = db.prepare(`
    SELECT ${photoRow}, a.name AS albumName, a.emoji AS albumEmoji,
           (SELECT COUNT(*) FROM likes WHERE photo_id = p.id) AS likeCount,
           EXISTS (SELECT 1 FROM likes WHERE photo_id = p.id AND user_id = ?) AS liked,
           EXISTS (SELECT 1 FROM saves WHERE photo_id = p.id AND user_id = ?) AS saved
    FROM photos p JOIN albums a ON a.id = p.album_id LEFT JOIN users u ON u.id = p.uploaded_by
    ${savedOnly ? "JOIN saves s ON s.photo_id = p.id AND s.user_id = ?" : ""}
    WHERE a.space_id = ?
    ORDER BY ${savedOnly ? "s.created_at" : "p.created_at"} DESC, p.rowid DESC LIMIT 100`)
    .all(...(savedOnly ? [uid, uid, uid] : [uid, uid]), res.locals.spaceId) as any[];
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

// --- leaderboard: members of the space, counting photos in this space -------
app.get("/api/leaderboard", requireUser, requireSpace, (_req, res) => {
  res.json(db.prepare(`
    SELECT u.id, u.name, u.color, '/avatars/' || u.avatar AS avatar,
           COUNT(p.id) AS photoCount,
           COUNT(CASE WHEN p.created_at >= unixepoch() - 7*86400 THEN 1 END) AS thisWeek,
           COUNT(DISTINCT p.album_id) AS albumCount
    FROM space_members m JOIN users u ON u.id = m.user_id
    LEFT JOIN albums a ON a.space_id = m.space_id
    LEFT JOIN photos p ON p.album_id = a.id AND p.uploaded_by = u.id
    WHERE m.space_id = ?
    GROUP BY u.id ORDER BY photoCount DESC, m.joined_at`).all(res.locals.spaceId));
});

const PORT = Number(process.env.PORT ?? 3001);
app.listen(PORT, () => console.log(`📸 myphoto api on http://localhost:${PORT}`));
