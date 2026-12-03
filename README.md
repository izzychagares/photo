# myphoto 📸

<p>
  <img src="docs/screenshots/2-feed.png" width="220" alt="Feed">
  <img src="docs/screenshots/3-add-photos.png" width="220" alt="Add photos">
  <img src="docs/screenshots/8-customize.png" width="220" alt="Themes, profile picture and birthday">
</p>

Private, invite-only photo spaces for your people (a sorority, a friend group, a team).

- **Accounts**: sign up with a username, password and a **required email or phone number** (pick one or
  link both on your account page). Log in with any of the three. Sessions are an httpOnly cookie.
- **Spaces**: everything (albums, feed, people, leaderboard) lives inside a space. You only get in with
  the space's **invite code**. Whoever creates a space is its owner: they see and share the code, can
  make a new one (the old one stops working) and remove members. Switch spaces from the header.
- **Albums are invite-only too.** Whoever creates an album is its **host**, and only the host can add people:
  pick them from the space, or share the album's **link or QR code**. Joining a space doesn't open any albums.
- **Links & QR codes, no app needed**: `/j/CODE` works in any browser on phone or desktop. Someone new sees
  who invited them, signs up, and lands straight in the album or group. People who come in through an album
  or group link are **guests** of the space: they only see what they were invited to.
- **Group chat** in every album: talk about the pics (tap the chat bubble on a photo to attach it) and plan.
- **Privacy & moderation** (host only): **lock** an album (only the host can add photos or chat), **hide**
  specific photos, and require **approval for chat messages**. Photos go up straight away, no approval needed.
- **Groups** bundle several albums a host owns under one link/QR, for multi-day events, trips or clubs.
  People who join with a group link also get albums added to it later.
- The server checks access on every request, including the photo files themselves.
- **Make it yours** (Account page): pick a theme (Butter, Lilac, Matcha, Peach, Ocean, Cherry), upload a
  profile picture (cropped to a square on your device before upload), change your display name and add
  your birthday (month and day only).
- **Birthdays**: on someone's birthday everyone in their spaces gets a card at the top of the Feed (and a
  dot on the Feed tab) to send wishes; the birthday person sees who sent them. People shows who's
  coming up. Notifications are in-app for now; push, email or SMS need a deployed server.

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
Invite codes: `SISTER` (Sorority Sisters) and `LISBON` (Lisbon Crew); group link `SPRING26` (Maya's Spring Semester: Bid Day + Spring Formal).
Seeded examples: Maya hosts Bid Day and Spring Formal (chat approval on, one message waiting, Jordan not invited); Leo hosts the locked Sisterhood Retreat; one Bid Day photo is hidden.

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
| Storage | `server/data/myphoto.db` + `server/data/uploads/` (profile pictures in `uploads/avatars/`; all git-ignored) |

## Layout

```
server/src/db.ts       schema + migrations: users, sessions, spaces, albums, album_members, photos, messages, album_groups, people, likes, saves, birthday_wishes
server/src/index.ts    REST API (/api/...) + membership-checked /uploads and /avatars
server/src/seed.ts     demo data generator
client/src/lib/        api client (+ demoApi for the preview), current-user context, themes, birthdays
client/src/components/ Layout, PhotoGrid, Lightbox, UploadZone, Toast, Modal, Avatar, Birthdays, Chat, AlbumSheets, ShareLink
client/src/pages/      Welcome, Feed, Albums, AlbumPage, GroupPage, JoinLink, AddPhotos, People, Leaderboard, JoinSpace, SpaceSettings, Account
```

## Notes / next steps

- **Before deploying**: serve over HTTPS and add `Secure` to the session cookie, put login and invite-code
  rate limits in a shared store (they're in memory now), and add verification codes for linked emails and phones (needs an email/SMS provider), then password reset.
- **Schema changes** are migrations in `server/src/db.ts` (`MIGRATIONS` + `SCHEMA_VERSION`) and keep existing data.
- **Chat** refreshes every few seconds; real-time (websockets) and push notifications come with deployment.
- **Birthday notifications** beyond the app (push/email/SMS) need a deployed server and a provider; birthdays use the viewer's local date, and the server accepts wishes a day either side for time zones.
- **People** are tagged by hand for now. `photo_people.box` already stores an optional face box so automatic face detection can fill it in.
