import express, { type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { nanoid } from "nanoid";
import { db, UPLOAD_DIR } from "./db.ts";

const app = express();
app.use(express.json());
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "1y", immutable: true }));

const COLORS = ["#ff5c8a", "#ff9447", "#9b6bff", "#22b8a0", "#3d8bff", "#e85ad8", "#f2b705", "#ff6b6b"];
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/avif"]);

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, nanoid(16) + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED.has(file.mimetype)),
});

// --- helpers --------------------------------------------------------------
const userId = (req: Request) => String(req.header("x-user-id") ?? "");
function requireUser(req: Request, res: Response, next: NextFunction) {
  const u = db.prepare("SELECT id FROM users WHERE id = ?").get(userId(req));
  if (!u) return res.status(401).json({ error: "Pick a profile first" });
  next();
}
const photoRow = `
  p.id, p.album_id AS albumId, p.original_name AS originalName, p.size, p.created_at AS createdAt,
  '/uploads/' || p.filename AS url,
  u.id AS uploaderId, u.name AS uploaderName, u.color AS uploaderColor`;
function withPeople<T extends { id: string }>(photos: T[]) {
  const q = db.prepare(`SELECT pe.id, pe.name, pp.box FROM photo_people pp
                        JOIN people pe ON pe.id = pp.person_id WHERE pp.photo_id = ? ORDER BY pe.name`);
  return photos.map((p) => ({
    ...p,
    people: (q.all(p.id) as any[]).map((r) => ({ id: r.id, name: r.name, box: r.box ? JSON.parse(r.box) : null })),
  }));
}

// --- users ----------------------------------------------------------------
app.get("/api/users", (_req, res) => {
  res.json(db.prepare("SELECT id, name, color FROM users ORDER BY created_at").all());
});
app.post("/api/users", (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: "Name required" });
  const count = (db.prepare("SELECT COUNT(*) c FROM users").get() as any).c;
  const user = { id: nanoid(10), name, color: COLORS[count % COLORS.length] };
  db.prepare("INSERT INTO users (id, name, color) VALUES (?, ?, ?)").run(user.id, user.name, user.color);
  res.status(201).json(user);
});

// --- albums ---------------------------------------------------------------
app.get("/api/albums", (_req, res) => {
  const albums = db.prepare(`
    SELECT a.id, a.name, a.emoji, a.created_at AS createdAt,
           (SELECT COUNT(*) FROM photos WHERE album_id = a.id) AS photoCount,
           (SELECT COUNT(DISTINCT uploaded_by) FROM photos WHERE album_id = a.id) AS contributorCount
    FROM albums a ORDER BY a.created_at DESC`).all() as any[];
  const covers = db.prepare(`SELECT '/uploads/' || filename AS url FROM photos WHERE album_id = ? ORDER BY created_at DESC LIMIT 4`);
  res.json(albums.map((a) => ({ ...a, covers: (covers.all(a.id) as any[]).map((c) => c.url) })));
});
app.post("/api/albums", requireUser, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 60);
  const emoji = String(req.body?.emoji ?? "📷").slice(0, 8);
  if (!name) return res.status(400).json({ error: "Album name required" });
  const id = nanoid(10);
  db.prepare("INSERT INTO albums (id, name, emoji, created_by) VALUES (?, ?, ?, ?)").run(id, name, emoji, userId(req));
  res.status(201).json({ id, name, emoji });
});
app.get("/api/albums/:id", (req, res) => {
  const album = db.prepare("SELECT id, name, emoji, created_at AS createdAt FROM albums WHERE id = ?").get(String(req.params.id));
  if (!album) return res.status(404).json({ error: "Album not found" });
  const photos = db.prepare(`SELECT ${photoRow} FROM photos p LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE p.album_id = ? ORDER BY p.created_at DESC, p.rowid DESC`).all(String(req.params.id)) as any[];
  res.json({ ...album, photos: withPeople(photos) });
});
app.delete("/api/albums/:id", requireUser, (req, res) => {
  const files = db.prepare("SELECT filename FROM photos WHERE album_id = ?").all(String(req.params.id)) as any[];
  db.prepare("DELETE FROM albums WHERE id = ?").run(String(req.params.id));
  files.forEach((f) => fs.rm(path.join(UPLOAD_DIR, f.filename), { force: true }, () => {}));
  res.status(204).end();
});

// --- photos ---------------------------------------------------------------
app.post("/api/albums/:id/photos", requireUser, upload.array("photos", 50), (req, res) => {
  const album = db.prepare("SELECT id FROM albums WHERE id = ?").get(String(req.params.id));
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!album) {
    files.forEach((f) => fs.rmSync(f.path, { force: true }));
    return res.status(404).json({ error: "Album not found" });
  }
  const ins = db.prepare(`INSERT INTO photos (id, album_id, uploaded_by, filename, original_name, mime, size)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const f of files) ins.run(nanoid(12), String(req.params.id), userId(req), f.filename, f.originalname, f.mimetype, f.size);
  res.status(201).json({ uploaded: files.length });
});
app.get("/api/photos/:id/download", (req, res) => {
  const p = db.prepare("SELECT filename, original_name FROM photos WHERE id = ?").get(String(req.params.id)) as any;
  if (!p) return res.status(404).end();
  res.download(path.join(UPLOAD_DIR, p.filename), p.original_name);
});
app.delete("/api/photos/:id", requireUser, (req, res) => {
  const p = db.prepare("SELECT filename FROM photos WHERE id = ?").get(String(req.params.id)) as any;
  if (!p) return res.status(404).end();
  db.prepare("DELETE FROM photos WHERE id = ?").run(String(req.params.id));
  fs.rm(path.join(UPLOAD_DIR, p.filename), { force: true }, () => {});
  res.status(204).end();
});

// --- people in photos -----------------------------------------------------
app.get("/api/people", (_req, res) => {
  res.json(db.prepare(`
    SELECT pe.id, pe.name, COUNT(pp.photo_id) AS photoCount,
           (SELECT '/uploads/' || ph.filename FROM photo_people x JOIN photos ph ON ph.id = x.photo_id
             WHERE x.person_id = pe.id ORDER BY ph.created_at DESC LIMIT 1) AS coverUrl
    FROM people pe LEFT JOIN photo_people pp ON pp.person_id = pe.id
    GROUP BY pe.id HAVING photoCount > 0 ORDER BY photoCount DESC, pe.name`).all());
});
app.get("/api/people/:id", (req, res) => {
  const person = db.prepare("SELECT id, name FROM people WHERE id = ?").get(String(req.params.id));
  if (!person) return res.status(404).json({ error: "Person not found" });
  const photos = db.prepare(`SELECT ${photoRow} FROM photo_people pp JOIN photos p ON p.id = pp.photo_id
                             LEFT JOIN users u ON u.id = p.uploaded_by
                             WHERE pp.person_id = ? ORDER BY p.created_at DESC`).all(String(req.params.id)) as any[];
  res.json({ ...person, photos: withPeople(photos) });
});
app.post("/api/photos/:id/people", requireUser, (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: "Name required" });
  db.prepare("INSERT INTO people (id, name) VALUES (?, ?) ON CONFLICT(name) DO NOTHING").run(nanoid(10), name);
  const person = db.prepare("SELECT id, name FROM people WHERE name = ?").get(name) as any;
  const box = req.body?.box ? JSON.stringify(req.body.box) : null;
  db.prepare("INSERT OR REPLACE INTO photo_people (photo_id, person_id, box) VALUES (?, ?, ?)").run(String(req.params.id), person.id, box);
  res.status(201).json(person);
});
app.delete("/api/photos/:id/people/:personId", requireUser, (req, res) => {
  db.prepare("DELETE FROM photo_people WHERE photo_id = ? AND person_id = ?").run(String(req.params.id), String(req.params.personId));
  res.status(204).end();
});

// --- feed: newest photos everywhere, with likes and the viewer's saves --------
app.get("/api/feed", (req, res) => {
  const me = userId(req);
  const savedOnly = req.query.saved === "1";
  const photos = db.prepare(`
    SELECT ${photoRow}, a.name AS albumName, a.emoji AS albumEmoji,
           (SELECT COUNT(*) FROM likes WHERE photo_id = p.id) AS likeCount,
           EXISTS (SELECT 1 FROM likes WHERE photo_id = p.id AND user_id = ?) AS liked,
           EXISTS (SELECT 1 FROM saves WHERE photo_id = p.id AND user_id = ?) AS saved
    FROM photos p JOIN albums a ON a.id = p.album_id LEFT JOIN users u ON u.id = p.uploaded_by
    ${savedOnly ? "JOIN saves s ON s.photo_id = p.id AND s.user_id = ?" : ""}
    ORDER BY ${savedOnly ? "s.created_at" : "p.created_at"} DESC, p.rowid DESC LIMIT 100`)
    .all(...(savedOnly ? [me, me, me] : [me, me])) as any[];
  res.json(withPeople(photos.map((p) => ({ ...p, liked: !!p.liked, saved: !!p.saved }))));
});
for (const [route, table] of [["like", "likes"], ["save", "saves"]] as const) {
  app.post(`/api/photos/:id/${route}`, requireUser, (req, res) => {
    db.prepare(`INSERT OR IGNORE INTO ${table} (user_id, photo_id) VALUES (?, ?)`).run(userId(req), String(req.params.id));
    res.status(204).end();
  });
  app.delete(`/api/photos/:id/${route}`, requireUser, (req, res) => {
    db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND photo_id = ?`).run(userId(req), String(req.params.id));
    res.status(204).end();
  });
}

// --- leaderboard ----------------------------------------------------------
app.get("/api/leaderboard", (_req, res) => {
  res.json(db.prepare(`
    SELECT u.id, u.name, u.color,
           COUNT(p.id) AS photoCount,
           COUNT(CASE WHEN p.created_at >= unixepoch() - 7*86400 THEN 1 END) AS thisWeek,
           COUNT(DISTINCT p.album_id) AS albumCount
    FROM users u LEFT JOIN photos p ON p.uploaded_by = u.id
    GROUP BY u.id ORDER BY photoCount DESC, u.created_at`).all());
});

const PORT = Number(process.env.PORT ?? 3001);
app.listen(PORT, () => console.log(`📸 myphoto api on http://localhost:${PORT}`));
