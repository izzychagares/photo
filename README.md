# myphoto 📸

<p>
  <img src="docs/screenshots/2-feed.png" width="220" alt="Feed">
  <img src="docs/screenshots/3-add-photos.png" width="220" alt="Add photos">
  <img src="docs/screenshots/4-leaderboard.png" width="220" alt="Leaderboard">
</p>

Private, invite-only photo spaces for your people (a sorority, a friend group, a team).

- **Accounts**: sign up with a username, password and a **required email or phone number** (pick one or
  link both on your account page). Log in with any of the three. Sessions are an httpOnly cookie.
- **Spaces**: everything (albums, feed, people, leaderboard) lives inside a space. You only get in with
  the space's **invite code**. Whoever creates a space is its owner: they see and share the code, can
  make a new one (the old one stops working) and remove members. Switch spaces from the header.
- The server checks membership on every request, including the photo files themselves.

Inside a space there are five tabs:

- **Feed**: the newest photos from everyone; like them (tap ♥ or double-tap the photo) and save favourites to your private Saved list.
- **Albums**: create albums and browse them; drop photos straight into an album.
- **Add** (the big button): pick an album, then choose photos from your camera roll or take one.
- **People**: tag who's in a photo and see every shot they're in.
- **Leaders**: who uploads the most.

## Run it locally

```bash
npm run setup   # installs root, server and client deps
npm run seed    # optional: demo accounts, spaces and photos (wipes local data)
npm run dev     # API on :3001, web app on http://localhost:5173
```

After seeding, log in as `maya` (or `leo`, `priya`, `sam`, `jordan`, or e.g. `maya@example.com`) with password `password123`.
Invite codes: `SISTER` (Sorority Sisters) and `LISBON` (Lisbon Crew).

Requires Node 22.13+ (uses the built-in `node:sqlite`, so there are no native modules to compile).

## Preview in Claude

`cd client && npm run build:preview` builds the whole app into one HTML file
(`client/dist-preview/myphoto-preview.html`) that runs with no server: data and photos
live in the browser (IndexedDB). That file is what gets published as the claude.ai
artifact preview. The normal `npm run dev` app is unaffected.

## Stack

| Layer   | Choice |
|---------|--------|
| Web     | React 19 · Vite · TypeScript · Tailwind CSS v4 · TanStack Query · React Router · lucide icons |
| API     | Express 5 · Multer (uploads) · `node:sqlite` · run with `tsx` |
| Storage | `server/data/myphoto.db` + `server/data/uploads/` (git-ignored) |

## Layout

```
server/src/db.ts       schema: users, albums, photos, people, photo_people
server/src/index.ts    REST API (/api/...) + static /uploads
server/src/seed.ts     demo data generator
client/src/lib/        api client, current-user context
client/src/components/ Layout, PhotoGrid, Lightbox, UploadZone, Toast, Modal, Avatar
client/src/pages/      Welcome, Albums, AlbumPage, People, Leaderboard
```

## Notes / next steps

- **Before deploying**: serve over HTTPS and add `Secure` to the session cookie, put login and invite-code
  rate limits in a shared store (they're in memory now), and add verification codes for linked emails and phones (needs an email/SMS provider), then password reset.
- **Schema changes** are migrations in `server/src/db.ts` (`MIGRATIONS` + `SCHEMA_VERSION`) and keep existing data.
- **People** are tagged by hand for now. `photo_people.box` already stores an optional face box so automatic face detection can fill it in.
