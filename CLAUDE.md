# flock — shared photo albums

React + Vite client (`client/`) and Express + `node:sqlite` API (`server/`). See README.md for stack and layout.

## Commands
- `npm run setup` — install all deps (root, server, client)
- `npm run seed` — reset local data with demo users/albums/photos
- `npm run dev` — API on :3001, web on :5173 (Vite proxies `/api` and `/uploads`)
- `cd client && npm run build:preview` — single-file preview (no server; `client/src/lib/demoApi.ts` stands in for the API). After UI changes, rebuild it and republish the claude.ai artifact preview: https://claude.ai/artifact/41w4GJ321c1cD34u7gPtK6
- Typecheck: `cd client && npx tsc -b` and `cd server && npx tsc`

## Conventions
- Vibe: clean, minimal, delightful. Tailwind v4 with theme tokens in `client/src/index.css` (`ink`, `paper`, `sun`, `coral`, `animate-pop`, `animate-fade-up`). Rounded-full buttons, rounded-3xl cards, small celebratory toasts.
- Data fetching via TanStack Query; API calls live in `client/src/lib/api.ts`.
- Auth is a placeholder: `x-user-id` header from a localStorage profile. Don't treat it as secure.
- `server/data/` (DB + uploads) is local-only and git-ignored.
- After UI changes, run the app and screenshot it with Playwright to check.
- `demoApi.ts` must keep the same surface as `httpApi` in `api.ts` (typed as `Api`); add new endpoints to both.
- No `window.confirm`/`alert` (blocked in the preview); use `useConfirmTap` for destructive actions.
