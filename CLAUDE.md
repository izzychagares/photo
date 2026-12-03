# myphoto — shared photo albums

React + Vite client (`client/`) and Express + `node:sqlite` API (`server/`). See README.md for stack and layout.

## Commands
- `npm run setup` — install all deps (root, server, client)
- `npm run seed` — reset local data with demo users/albums/photos
- `npm run dev` — API on :3001, web on :5173 (Vite proxies `/api` and `/uploads`)
- `cd client && npm run build:preview` — single-file preview (no server; `client/src/lib/demoApi.ts` stands in for the API). After UI changes, rebuild it and republish the claude.ai artifact preview: https://claude.ai/artifact/41w4GJ321c1cD34u7gPtK6
- Typecheck: `cd client && npx tsc -b` and `cd server && npx tsc`

## Conventions
- Vibe: inviting, Gen Z, light yellows and pinks. Tailwind v4 tokens in `client/src/index.css`: `ink` (plum text), `paper` (cream), `butter`/`sun` (yellows), `blush` (light pink), `pink` (primary actions, likes), `coral` (destructive). Rounded-full pink buttons, ~28px-radius cards, playful toasts (`lib/cheers.ts`).
- Themes: per-account `users.theme` (`THEMES` in `server/src/auth.ts` and `client/src/lib/api.ts`). Each theme is a `:root[data-theme=…]` block in `index.css` re-pointing the colour tokens; `UserProvider` sets the attribute. Use tokens or `color-mix(in_srgb,var(--color-pink)_N%,transparent)` instead of hard-coded hex/rgba so every theme works. Picker labels/swatches in `lib/themes.ts`.
- Profile: `users.avatar` (file in `server/data/uploads/avatars/`, served at `/avatars/:file` to yourself and people sharing a space; client resizes via `lib/image.ts`), `users.birthday` "MM-DD". Pass `src={…avatar}` to `<Avatar>`. Birthday wishes: `birthday_wishes` per space/year; UI in `components/Birthdays.tsx`.
- Logo: camera with a heart lens, `client/src/assets/logo.svg` (also `public/favicon.svg`).
- Navigation: floating bottom tab bar in `Layout.tsx`: Feed `/`, Albums `/albums`, Add `/add` (big centre button), People `/people`, Leaders `/leaderboard`.
- Data fetching via TanStack Query; API calls live in `client/src/lib/api.ts`. Auth/space state: `useUser()` from `lib/user.tsx` (`user`, `spaces`, `space`, `switchSpace`, `setMe`, `logout`).
- Auth: username + password (scrypt) with an httpOnly `sid` session cookie. Seeded logins use password `password123`.
- Spaces are invite-only (roles owner / member / guest; guests came in via an album or group link and only see albums they're in). Albums have their own members (`album_members`); the creator is the **host** and is the only one who can invite, change settings (lock, chat approval), hide photos or approve messages. Groups (`album_groups`) bundle albums one host owns behind one link; only the creator manages them. Photos never need approval.
- Access: list endpoints read the current space from `x-space-id` (`requireSpace`, plus `notGuest` where guests can't act) and filter to albums the viewer is a member of; album endpoints use `canAlbum` (+ `hostOnly`), photo endpoints `canPhoto` (visibility: host, uploader, or not hidden — the `VISIBLE`/`PUBLIC` SQL fragments). Any new endpoint must use one of these. `/uploads/:file` uses the same photo check. The only public endpoint is `GET /api/invites/:code` (rate-limited; names only).
- Joining: one `POST /api/join` takes space codes (6 chars), album links and group links (8 chars, unique across all three via `freshCode`). Links are `/j/CODE`; `lib/links.ts` reads the code once on page load and `JoinLink` finishes after login.
- Schema changes: add a migration to `MIGRATIONS` in `server/src/db.ts`, bump `SCHEMA_VERSION`, and update the `CREATE TABLE` block to match (fresh databases skip migrations).
- Every account must have an email or phone (`users.email` lowercase, `users.phone` E.164). Normalizing rules live in `server/src/auth.ts` and are mirrored in `client/src/lib/contact.ts` for the preview. Accounts missing both see the `AddContact` gate. Contacts are not verified yet.
- `server/data/` (DB + uploads) is local-only and git-ignored.
- After UI changes, run the app and screenshot it with Playwright to check.
- `demoApi.ts` must keep the same surface as `httpApi` in `api.ts` (typed as `Api`); add new endpoints to both.
- No `window.confirm`/`alert` (blocked in the preview); use `useConfirmTap` for destructive actions.
