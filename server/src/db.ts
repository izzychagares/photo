import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = path.resolve(import.meta.dirname, "../data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const AVATAR_DIR = path.join(UPLOAD_DIR, "avatars");
fs.mkdirSync(AVATAR_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, "myphoto.db"));

// Schema versions. Before v2 there were no accounts or spaces, so older local
// databases are wiped (run `npm run seed` afterwards). From v2 on, upgrades are
// migrations that keep data; add new ones to MIGRATIONS and bump SCHEMA_VERSION.
const SCHEMA_VERSION = 4;
const MIGRATIONS: Record<number, string> = {
  3: `ALTER TABLE users ADD COLUMN email TEXT;
      ALTER TABLE users ADD COLUMN phone TEXT;`,
  4: `ALTER TABLE users ADD COLUMN avatar TEXT;
      ALTER TABLE users ADD COLUMN birthday TEXT;
      ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'butter';
      CREATE TABLE birthday_wishes (
        space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
        to_user    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        from_user  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        year       INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (space_id, to_user, from_user, year)
      );`,
};
let current = (db.prepare("PRAGMA user_version").get() as any).user_version as number;
const hasUsers = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
if (hasUsers && current < 2) {
  db.exec("PRAGMA foreign_keys = OFF");
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as any[])
    db.exec(`DROP TABLE IF EXISTS "${t.name}"`);
  for (const f of fs.readdirSync(UPLOAD_DIR)) if (f !== "avatars") fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
  current = 0;
}
if (!hasUsers || current === 0) current = SCHEMA_VERSION; // fresh database: CREATE TABLE below is already current
for (let v = current + 1; v <= SCHEMA_VERSION; v++) db.exec(MIGRATIONS[v]);
db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,                 -- display name
    color         TEXT NOT NULL,
    password_hash TEXT NOT NULL,                 -- scrypt "salt:hash"
    email         TEXT,                          -- lowercase; an account needs an email or a phone
    phone         TEXT,                          -- E.164, e.g. +15555550100
    avatar        TEXT,                          -- file name in uploads/avatars
    birthday      TEXT,                          -- "MM-DD" (no year, on purpose)
    theme         TEXT NOT NULL DEFAULT 'butter',
    created_at    INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS users_phone ON users(phone) WHERE phone IS NOT NULL;

  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  -- A space is a private group (e.g. a sorority). Everything else lives inside one.
  CREATE TABLE IF NOT EXISTS spaces (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    emoji       TEXT NOT NULL DEFAULT '💗',
    invite_code TEXT NOT NULL UNIQUE,
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS space_members (
    space_id  TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role      TEXT NOT NULL CHECK (role IN ('owner', 'member')),
    joined_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (space_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS albums (
    id          TEXT PRIMARY KEY,
    space_id    TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    emoji       TEXT NOT NULL DEFAULT '📷',
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS albums_space ON albums(space_id);

  CREATE TABLE IF NOT EXISTS photos (
    id            TEXT PRIMARY KEY,
    album_id      TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
    uploaded_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
    filename      TEXT NOT NULL UNIQUE,   -- stored file name on disk
    original_name TEXT NOT NULL,
    mime          TEXT NOT NULL,
    size          INTEGER NOT NULL,
    created_at    INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS photos_album ON photos(album_id);
  CREATE INDEX IF NOT EXISTS photos_uploader ON photos(uploaded_by);

  -- People who appear in photos (not necessarily app users), per space
  CREATE TABLE IF NOT EXISTS people (
    id         TEXT PRIMARY KEY,
    space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name       TEXT NOT NULL COLLATE NOCASE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (space_id, name)
  );

  -- A person tagged in a photo; box is optional (x,y,w,h as 0..1 fractions)
  -- so face detection can fill it in later.
  CREATE TABLE IF NOT EXISTS photo_people (
    photo_id  TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    box       TEXT,
    PRIMARY KEY (photo_id, person_id)
  );

  -- "Happy birthday!" from one member to another, once per space per year
  CREATE TABLE IF NOT EXISTS birthday_wishes (
    space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    to_user    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_user  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year       INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (space_id, to_user, from_user, year)
  );

  CREATE TABLE IF NOT EXISTS likes (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    photo_id   TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, photo_id)
  );
  CREATE INDEX IF NOT EXISTS likes_photo ON likes(photo_id);

  -- Private bookmarks: only the saver sees them
  CREATE TABLE IF NOT EXISTS saves (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    photo_id   TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, photo_id)
  );
`);
