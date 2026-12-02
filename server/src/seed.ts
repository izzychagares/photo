// Fills the local DB with demo users, albums and gradient "photos" so the UI isn't empty.
// Run: npm run seed  (wipes existing data first)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { nanoid } from "nanoid";
import { db, UPLOAD_DIR } from "./db.ts";

function crc32(buf: Buffer) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A soft diagonal gradient with a "sun" blob — looks like a dreamy placeholder photo. */
function gradientPng(w: number, h: number, a: string, b: string, sun: string) {
  const [A, B, S] = [hex(a), hex(b), hex(sun)];
  const sx = w * (0.25 + Math.random() * 0.5), sy = h * (0.25 + Math.random() * 0.4), sr = Math.min(w, h) * 0.35;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      const d = Math.max(0, 1 - Math.hypot(x - sx, y - sy) / sr) ** 2;
      for (let c = 0; c < 3; c++) {
        const base = A[c] + (B[c] - A[c]) * t;
        raw[y * (w * 3 + 1) + 1 + x * 3 + c] = Math.round(base + (S[c] - base) * d * 0.8);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const palettes = [
  ["#ff9a8b", "#ff6a88", "#fff1c1"], ["#a1c4fd", "#c2e9fb", "#ffffff"], ["#fbc2eb", "#a6c1ee", "#fff5f8"],
  ["#84fab0", "#8fd3f4", "#f6fff9"], ["#f6d365", "#fda085", "#fffbe6"], ["#30cfd0", "#330867", "#c7f9ff"],
  ["#ff758c", "#ff7eb3", "#ffe0ec"], ["#43e97b", "#38f9d7", "#efffef"], ["#fa709a", "#fee140", "#ffffff"],
];
const sizes = [[800, 600], [600, 800], [800, 800], [900, 600]];

db.exec("DELETE FROM likes; DELETE FROM saves; DELETE FROM photo_people; DELETE FROM people; DELETE FROM photos; DELETE FROM albums; DELETE FROM users;");
for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f));

const users = [["Maya", "#ff5c8a"], ["Leo", "#3d8bff"], ["Priya", "#9b6bff"], ["Sam", "#22b8a0"], ["Jordan", "#ff9447"]]
  .map(([name, color]) => ({ id: nanoid(10), name, color }));
for (const u of users) db.prepare("INSERT INTO users (id, name, color) VALUES (?, ?, ?)").run(u.id, u.name, u.color);

const albums = [
  { name: "Lisbon Trip", emoji: "🌊", n: 14 }, { name: "Sam's Birthday", emoji: "🎂", n: 9 },
  { name: "Sunday Hikes", emoji: "🥾", n: 7 }, { name: "Friendsgiving", emoji: "🦃", n: 5 },
];
const weights = [6, 4, 3, 2, 1]; // who uploads most
const pick = () => { let r = Math.random() * 16; for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return users[i]; return users[0]; };
const peopleNames = ["Maya", "Leo", "Priya", "Sam", "Jordan", "Grandma Rosa"];
const personIds = peopleNames.map((name) => {
  const id = nanoid(10); db.prepare("INSERT INTO people (id, name) VALUES (?, ?)").run(id, name); return id;
});

let t = Math.floor(Date.now() / 1000) - 20 * 86400;
for (const a of albums) {
  const albumId = nanoid(10);
  db.prepare("INSERT INTO albums (id, name, emoji, created_by, created_at) VALUES (?, ?, ?, ?, ?)").run(albumId, a.name, a.emoji, users[0].id, t);
  for (let i = 0; i < a.n; i++) {
    const [w, h] = sizes[Math.floor(Math.random() * sizes.length)];
    const [c1, c2, s] = palettes[Math.floor(Math.random() * palettes.length)];
    const filename = nanoid(16) + ".png";
    const buf = gradientPng(w / 2, h / 2, c1, c2, s);
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
    const photoId = nanoid(12);
    t += Math.floor(Math.random() * 40000);
    db.prepare(`INSERT INTO photos (id, album_id, uploaded_by, filename, original_name, mime, size, created_at)
                VALUES (?, ?, ?, ?, ?, 'image/png', ?, ?)`).run(photoId, albumId, pick().id, filename, `IMG_${1000 + i}.png`, buf.length, t);
    const tagged = new Set(Array.from({ length: Math.floor(Math.random() * 3) }, () => personIds[Math.floor(Math.random() * personIds.length)]));
    for (const pid of tagged) db.prepare("INSERT INTO photo_people (photo_id, person_id) VALUES (?, ?)").run(photoId, pid);
    for (const u of users) if (Math.random() < 0.45) db.prepare("INSERT INTO likes (user_id, photo_id) VALUES (?, ?)").run(u.id, photoId);
  }
}
console.log(`Seeded ${users.length} users, ${albums.length} albums, ${albums.reduce((s, a) => s + a.n, 0)} photos.`);
