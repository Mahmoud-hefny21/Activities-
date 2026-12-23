# MIU Activities: handover for coding agents

The site is being moved from plain HTML pages with vanilla scripts to React, without changing
anything users see or do. Read all of this before changing code.

## Hard rules

1. **Nothing visible or functional may change.** Same markup, every id and class (even duplicate
   ids: CSS targets them, e.g. `#communityFeedList`), same text, same behaviour, same API calls.
   Before dropping an id or class, grep `public/assets/css` for it.
2. **Git:** work only on branch `react-spa`. Never commit to or push `main` (pushing `main` deploys
   production on Vercel). Push only `react-spa`.
3. **Database:** local writes go to a real database. Never run destructive SQL, migrations or
   imports, and never touch Azure, without the owner's explicit OK.
   Every database change (table, column, rule or data fix) must reach the owner's original database:
   add a numbered, rerunnable file in `database/migrations/`, add it to `steps` (and the file count) in
   `scripts/build-original-sync.cjs`, update `tests/original-sync.test.js`, run
   `node scripts/build-original-sync.cjs`, and commit it all. The original PC applies it on its next `git pull`
   (see `changed database script/README.md`), so treat pushing a migration as running it on real data.
4. **Never commit** `.env*`, `database-backup/`, or `data/club-views.json` (running the server
   changes that file; restore it with `git checkout -- data/club-views.json`).
5. Do not re-add `.html` files. Pages are React files rendered by the server.
6. Work in small slices. Test each slice and commit it before starting the next one.

## How the project is built

- Backend: Node + Express, `server.js` + `services/` + `database/` (SQL Server through `mssql`;
  `database/runtime.js` is the only runtime import of it).
- Pages: `client/views/<path>.jsx` mirrors the URL (`/pages/events.html` comes from
  `client/views/pages/events.jsx`). Each page exports `Head`, `Body`, and optionally `App`
  (client logic), `panel`, `panelProps`, `pageProps`. Server-only templates: `client/templates/`.
- `npm run build:react` compiles the pages into `build/react-pages.mjs` (server rendering) and the
  client bundles into `public/assets/react/`. The server renders every page ONCE at startup:
  **restart the server after every build** or it serves stale HTML.
- `client/app/` is the SPA router (`routes.js` lists in-app pages). `client/components/` holds
  shared React components. `client/entries/<name>.jsx` builds `/assets/react/<name>.js` for pages
  that still run old scripts; a page includes one with `<Slot name="BUNDLE:<name>" />`
  (`client/lib/slot.js`).
- Page files must not touch `window` at module top level (the build loads them in Node).
- **Island pattern** (dashboards, home page): `Body` keeps the server-rendered markup; `App`
  renders into existing containers with `createPortal`. Clear a server placeholder BEFORE the first
  portal render (see `host()` in `client/components/attendance-manager.jsx`), never in an effect.
- `MiuUI.initModalControls` (in `public/assets/js/shared.js`) moves close buttons into a
  `.modal-close-rail`. Render React close buttons already inside `.modal-close-rail`, or in a
  `.committee-inline-panel`, or React's tree breaks.
- Page `<head>` asset versions live in one place: `VERSIONS` in `client/components/page-head.jsx`
  (pages write `asset('/assets/css/x.css')`). Changing a stylesheet or classic script means bumping it there.
  Shared head tags (`PageMeta`, `AppIcons`, font links) come from the same file.

## Checks (all must pass before every commit)

```
npm run build:react
npm run check:frontend        # build check + tests/verify-structure.js (home script order)
npx vitest run                # React tests, tests/react/*.test.jsx (jsdom)
node --test                   # 630+ node tests; currently 0 failing
node tests/entry-permit-workflow.js && node tests/speaker-request-workflow.js && node tests/attendance-circular-code.js
```

If Vitest says "no tests" or "failed to find suite", delete `node_modules/.vite`. If every file still fails that
way, run Vitest from PowerShell instead of Git Bash (Git Bash runs fail intermittently; the tests are fine).
The working copy uses CRLF line endings: tests that slice source files must strip `\r`.
Every slice that changes behaviour gets a Vitest test in `tests/react/` that renders the page's
`Body`, then the component, with `fetch` mocked, and checks the same DOM the old script produced.

To try it for real: `PORT=1112 npm start`, open `http://localhost:1112`, and stop the process when
done. Google sign-in only works on origins allowed in Google Cloud Console (`localhost:1112` is).

## Method for one slice

1. Read the old script fully. List every DOM id/class it reads or writes, every global it defines
   or uses (`window.*` and top-level names), every event it listens to, and every API call.
2. Find every other user of those globals (old scripts AND React components) before moving anything.
3. Write the React version in `client/components/`, wire it into the page's `App` (or an entry
   bundle if old scripts still call it), keep a `window.*` bridge while old scripts need one.
4. Delete the old script and its `<script>` tags, build, run all checks, write the Vitest test.
5. Commit with a clear message.

## What is left

**Phase 6, home page (`client/views/index.jsx`).** These three classic scripts share top-level
globals (`state`, many functions, element constants) and `tests/verify-structure.js` checks their
order: `app-home.js` (2096 lines), `app-forms.js` (1272), `app-dashboard.js` (1585). Port them in
slices (one feature at a time: slideshow, club list, club details, application form, my forms,
club dashboard sections…). React modules can read their top-level `const`s as free names (e.g.
`state`) because classic scripts share one global scope. `clubs-page.js` and
`auth-route-pending.js` must stay blocking head scripts (they run before paint).

**Phase 7, remove the remaining old scripts** (`public/assets/js/`):
- `committee-sidebar.js`, `staff-dashboard-polish.js`, `report-dashboard-panels.js`: drive every
  dashboard's sidebar, panels and unread badges (`window.dashboardUnread`, `dashboardPanels`,
  `dashboardSync`, event `dashboard:panel-change` on window). React components call these while
  loading, so the replacement must exist before they run.
- `layout.js` (header menus per role, nav, back button, drawers, bottom bar hookup, push client),
  `shared.js` (MiuUI helpers), `bottom-bar.js`, `swipe-back.js`, `mobile-sidebars.js`,
  `calendar-popup.js`, `quiz.js`, `install-welcome.js`, admin dashboard scripts
  (`admin-dashboard-*.js`, `custom-role-admin.js`, used by `client/templates/admin-dashboard-v2.jsx`).
- `theme.js`, `offline-theme.js`, `pwa-register.js`, `site-loading.js`, `onesignal-notifications.js`
  are not UI: they must run before React (theme before paint, service worker, push). Move them into
  `client/` as plain modules if wanted; do not delete their behaviour.
- Then a speed pass and a security review.

**Phase 8, database:** the owner decides. Today local runs on SQL Server database
`clubs_backup_restore` (restored from `database-backup/backup.sql`). A Postgres move means
rewriting `database/*.js` and `database/migrations/*.sql`. Ask before starting.
