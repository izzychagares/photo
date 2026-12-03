// Fills the local DB with demo accounts, two spaces, albums and gradient "photos" so the UI isn't empty.
// Run: npm run seed  (wipes existing data first)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { nanoid } from "nanoid";
import { AVATAR_DIR, db, freshCode, UPLOAD_DIR } from "./db.ts";
import { hashPassword } from "./auth.ts";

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

for (const t of ["messages", "album_group_members", "album_group_albums", "album_groups", "album_members", "birthday_wishes", "saves", "likes", "photo_people", "people", "photos", "albums", "space_members", "spaces", "sessions", "users"]) db.exec(`DELETE FROM ${t}`);
for (const dir of [UPLOAD_DIR, AVATAR_DIR])
  for (const f of fs.readdirSync(dir)) if (f !== "avatars") fs.rmSync(path.join(dir, f));

const PASSWORD = "password123";
const hash = hashPassword(PASSWORD); // same demo password for everyone
const users = [["Maya", "#ff5c8a"], ["Leo", "#3d8bff"], ["Priya", "#9b6bff"], ["Sam", "#22b8a0"], ["Jordan", "#ff9447"]]
  // 555-01xx numbers and example.com addresses are reserved for fiction
  .map(([name, color], i) => ({ id: nanoid(10), name, username: name.toLowerCase(), color,
    email: i % 2 === 0 ? `${name.toLowerCase()}@example.com` : null, phone: i % 2 === 1 ? `+1555555010${i}` : null }));
// Birthdays relative to today so the demo always has one to celebrate: Priya today, Sam in 5 days, Leo in 19.
const mmdd = (daysFromNow: number) => {
  const d = new Date(Date.now() + daysFromNow * 86400_000);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const birthdays = [mmdd(120), mmdd(19), mmdd(0), mmdd(5), null];
users.forEach((u, i) =>
  db.prepare("INSERT INTO users (id, username, name, color, password_hash, email, phone, birthday) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(u.id, u.username, u.name, u.color, hash, u.email, u.phone, birthdays[i]));

const spaces = [
  { name: "Sorority Sisters", emoji: "💗", code: "SISTER", members: users, albums: [
    // host = index into members; `without` = members not invited; flags are the host's settings
    { name: "Bid Day", emoji: "🎀", n: 12, host: 0 },
    { name: "Spring Formal", emoji: "✨", n: 9, host: 0, without: ["Jordan"], approveComments: 1 },
    { name: "Sisterhood Retreat", emoji: "🏕️", n: 7, host: 1, locked: 1 }] },
  { name: "Lisbon Crew", emoji: "🌊", code: "LISBON", members: [users[0], users[1]], albums: [{ name: "Lisbon Trip", emoji: "🌊", n: 8, host: 0 }] },
];
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
let t = Math.floor(Date.now() / 1000) - 20 * 86400;
let total = 0;
const albumIds: Record<string, string> = {};
for (const sp of spaces) {
  const spaceId = nanoid(10);
  db.prepare("INSERT INTO spaces (id, name, emoji, invite_code, created_by) VALUES (?, ?, ?, ?, ?)").run(spaceId, sp.name, sp.emoji, sp.code, users[0].id);
  sp.members.forEach((u, i) => db.prepare("INSERT INTO space_members (space_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)")
    .run(spaceId, u.id, i === 0 ? "owner" : "member", t + i));
  const personIds = [...sp.members.map((u) => u.name), ...(sp.members.length > 2 ? ["Grandma Rosa"] : [])].map((name) => {
    const id = nanoid(10); db.prepare("INSERT INTO people (id, space_id, name) VALUES (?, ?, ?)").run(id, spaceId, name); return id;
  });
  // earlier members upload more, so the leaderboard has a story
  const weighted = sp.members.flatMap((u, i) => Array(Math.max(1, Math.round(6 - i * 1.5))).fill(u));
  for (const a of sp.albums as { name: string; emoji: string; n: number; host: number; without?: string[]; locked?: number; approveComments?: number }[]) {
    const albumId = nanoid(10);
    const host = sp.members[a.host];
    const inAlbum = sp.members.filter((u) => !a.without?.includes(u.name));
    db.prepare(`INSERT INTO albums (id, space_id, name, emoji, created_by, created_at, invite_code, locked, approve_comments)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(albumId, spaceId, a.name, a.emoji, host.id, t, freshCode(), a.locked ?? 0, a.approveComments ?? 0);
    inAlbum.forEach((u, i) => db.prepare("INSERT INTO album_members (album_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)")
      .run(albumId, u.id, u === host ? "host" : "member", t + i));
    albumIds[a.name] = albumId;
    const weightedHere = weighted.filter((u) => inAlbum.includes(u));
    for (let i = 0; i < a.n; i++) {
      const [w, h] = pick(sizes);
      const [c1, c2, s] = pick(palettes);
      const filename = nanoid(16) + ".png";
      const buf = gradientPng(w / 2, h / 2, c1, c2, s);
      fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
      const photoId = nanoid(12);
      t += Math.floor(Math.random() * 30000);
      db.prepare(`INSERT INTO photos (id, album_id, uploaded_by, filename, original_name, mime, size, created_at)
                  VALUES (?, ?, ?, ?, ?, 'image/png', ?, ?)`).run(photoId, albumId, pick(weightedHere).id, filename, `IMG_${1000 + i}.png`, buf.length, t);
      for (const pid of new Set(Array.from({ length: Math.floor(Math.random() * 3) }, () => pick(personIds))))
        db.prepare("INSERT INTO photo_people (photo_id, person_id) VALUES (?, ?)").run(photoId, pid);
      for (const u of inAlbum) if (Math.random() < 0.45) db.prepare("INSERT INTO likes (user_id, photo_id) VALUES (?, ?)").run(u.id, photoId);
      total++;
    }
  }
}
// Leo already sent Priya birthday wishes in the sorority space
const sorority = (db.prepare("SELECT id FROM spaces WHERE invite_code = 'SISTER'").get() as any).id;
db.prepare("INSERT INTO birthday_wishes (space_id, to_user, from_user, year) VALUES (?, ?, ?, ?)").run(sorority, users[2].id, users[1].id, new Date().getUTCFullYear());
// Moderation and chat examples
const byName = Object.fromEntries(users.map((u) => [u.name, u]));
const newest = (album: string, notBy?: string) => (db.prepare(`SELECT id FROM photos WHERE album_id = ? AND uploaded_by != ? ORDER BY created_at DESC`)
  .get(albumIds[album], notBy ?? "") as any).id as string;
// One Bid Day photo is hidden by Maya.
db.prepare("UPDATE photos SET hidden = 1 WHERE id = (SELECT id FROM photos WHERE album_id = ? ORDER BY created_at LIMIT 1)").run(albumIds["Bid Day"]);
let mt = Math.floor(Date.now() / 1000) - 3 * 3600;
const say = (album: string, who: string, body: string, photoId: string | null = null, status = "approved") =>
  db.prepare("INSERT INTO messages (id, album_id, user_id, body, photo_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(nanoid(12), albumIds[album], byName[who].id, body, photoId, status, (mt += 420));
const star = newest("Bid Day");
say("Bid Day", "Priya", "obsessed with every single one of these 😭💗");
say("Bid Day", "Leo", "who took this one?? the lighting 😍", star);
say("Bid Day", "Maya", "me!! golden hour hits different");
say("Bid Day", "Sam", "can we do a matching group pic at formal?");
say("Bid Day", "Jordan", "YES. meet at the fountain at 6 🌸");
say("Spring Formal", "Priya", "uploading mine tonight ✨");
say("Spring Formal", "Sam", "does anyone have the one from the stairs?", null, "pending");
say("Lisbon Trip", "Leo", "pastéis de nata count: 11 🥐");
// One link for the semester: Maya's two albums
const groupId = nanoid(10);
db.prepare("INSERT INTO album_groups (id, space_id, name, emoji, created_by, invite_code) VALUES (?, ?, 'Spring Semester', '🌷', ?, 'SPRING26')")
  .run(groupId, sorority, byName.Maya.id);
for (const a of ["Bid Day", "Spring Formal"]) db.prepare("INSERT INTO album_group_albums (group_id, album_id) VALUES (?, ?)").run(groupId, albumIds[a]);

console.log(`Seeded ${users.length} accounts, ${spaces.length} spaces, ${total} photos.`);
console.log(`Log in as ${users.map((u) => u.username).join(" / ")} with password "${PASSWORD}".`);
console.log(`Invite codes: ${spaces.map((s) => `${s.name} = ${s.code}`).join(", ")}, group link Spring Semester = SPRING26`);
