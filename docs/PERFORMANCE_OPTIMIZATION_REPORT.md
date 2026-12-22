# Performance Optimization Report — MIU Activities

Date: 2026-12-01. Every number below was measured in this session. Anything not measured is listed under *Unverified*.

## 1. Test conditions

- **Lighthouse 12**, run headless on Chrome. "Mobile" uses Lighthouse's default throttling (slow 4G, 4× CPU slowdown); "desktop" uses the desktop preset. Each figure is a single run, and scores move about ±3 points between runs.
- **Local server:** `npm start` on this laptop, connected to the Azure SQL database. Local static files are served with `no-store`.
- **Live site:** https://miu-activities.vercel.app (Vercel functions in `bom1`, Mumbai).

## 2. Original baseline

| Metric | Live mobile | Live desktop | Local mobile | Local desktop |
|---|---|---|---|---|
| Lighthouse performance | 57 | 84 | 58 | 78 |
| First Contentful Paint (FCP) | 3.1 s | 1.0 s | 3.0 s | 0.9 s |
| Largest Contentful Paint (LCP) | 6.9 s | 1.9 s | 9.5 s | 2.4 s |
| Cumulative Layout Shift (CLS) | 0.169 | 0.004 | 0.145 | 0.086 |
| Total Blocking Time (TBT) | 30 ms | 0 ms | 70 ms | 0 ms |
| Page weight | 1,091 KB | 1,293 KB | 1,162 KB | 1,366 KB |
| Requests | 87 | — | 85 | 87 |

**Live API timings** (time to first byte, measured with curl from Egypt):

| Endpoint | Cold (first request) | Warm |
|---|---|---|
| `/api/site/homepage` | 3.0 s | 0.23 s |
| `/api/clubs` | 0.68 s | 0.21 s |
| `/api/university-content` | 0.43 s | 0.22 s |

`/api/clubs` showed `X-Vercel-Cache: HIT` on repeat requests.

## 3. Bottlenecks and root causes

| # | Bottleneck | Root cause |
|---|---|---|
| 1 | Slow mobile LCP | The LCP element is the campus banner, a CSS background image (201 KB). The browser only finds it after downloading and parsing the CSS. |
| 2 | Heavy logo on every page | The logo was a 133 KB PNG (720×299). |
| 3 | Repeat API calls on the homepage | The homepage, calendar and live-data code each request the same public lists with `cache: 'no-cache'` a moment apart. The existing request sharing only merges requests that overlap in time. |
| 4 | `/api/university-content` took ~265 ms on every request | No server cache. It queried SQL on every call, while `/api/clubs` already had a cache. |
| 5 | N+1 queries in the student attendance list | `registeredEvents()` ran one `Club.findOne` per registration, then loaded all clubs again further down. |
| 6 | Student email lookups scan whole tables | `EventRegistration` and `AttendanceRecord` are queried by `email`, but every existing index leads with `clubId`. |
| 7 | Layout shift (CLS 0.14–0.17) | `#featuredClubs` starts hidden and appears when data arrives, pushing the banner down. **Not fixed** (see §9). |
| 8 | Too much JS and CSS on the homepage | 42 scripts (273 KB) and 18 stylesheets (178 KB), including dashboard code that visitors never use. **Not fixed** (see §9). |

## 4. Implemented optimizations

| # | Change | Files |
|---|---|---|
| 1 | Preload the LCP banner image (`fetchpriority="high"`) and preconnect to Cloudinary. The banner now starts downloading at 71 ms instead of after the CSS. | `public/index.html` |
| 2 | Logo served with Cloudinary `f_auto,q_auto`: 133 KB PNG → 36 KB WebP at the same resolution, with transparency kept. Changed only in display-only places; code that compares URLs was left on the original address. | `frontend/styles/foundation.css` (rebuilt `base.css`), `site-loading.js`, `404.html`, `500.html`, `private/error-page.html` |
| 3 | A public list downloaded in the last 5 seconds, with no change notification since, is reused instead of downloaded again. | `public/assets/js/public-live-data.js` |
| 4 | One shared helper, `sharedPublicRead()`, now serves both `/api/clubs` and `/api/university-content`. Concurrent readers share one database read; a copy lasts 10 s or until a successful write. The cache holds only 2 public keys and no private data. `?fresh=` requests always read the database. | `server.js` |
| 5 | N+1 removed: registrations, clubs and university events load in one parallel step, and clubs are looked up in a `Map`. This saves one SQL round trip per club registration. | `services/attendance/reverse-attendance-routes.js` |
| 6 | Email-first indexes, written as a migration file and **not applied** (needs approval). | `database/migrations/014-email-lookup-indexes.sql` |

## 5. Before and after

| Metric | Before | After | Change |
|---|---|---|---|
| Local mobile LCP | 9.5 s | 7.7 s (run 1), 8.5 s (run 2) | −11% to −19% |
| Local mobile FCP | 3.0 s | 2.5 s | −17% |
| Local desktop FCP | 0.9 s | 0.6–0.9 s | within run-to-run noise |
| Page weight, mobile | 1,162 KB | 1,060 KB | −102 KB (−9%) |
| Logo file | 133 KB | 36 KB | −73% |
| Clubs/events list calls per homepage load | 6 | 4 | −33% |
| `/api/university-content`, warm repeat | ~265 ms | ~5 ms | −98% |
| SQL queries for `/my-events` (N club registrations) | 3 + N | 3 | −N |
| Lighthouse mobile / desktop | 58 / 78 | 59–60 / 78–79 | within run-to-run noise |

## 6. Existing implementations kept, and why

- **Loading page** (`site-loading.js`): already a hybrid design.
  - It lifts as soon as the page HTML has loaded and the first frame is drawn (about 40 ms later), with a 1.5 s deadline.
  - It never waits for API data and has no artificial minimum time.
  - Data keeps loading behind a small indicator that appears only after 160 ms, so fast loads don't flicker.
  - Background tasks are limited to 4 at a time.
- **Skeleton loading** was not added. The cover is already gone before any data request completes, so skeletons would add markup without a measured benefit.
- **Caching layers** (kept as is):
  - Static assets: 1-day CDN cache with `?v=` version tags and Brotli compression.
  - Public lists: 20 s edge cache with stale-while-revalidate, plus ETags.
  - Instant updates: SQL triggers and server-sent events invalidate cached copies when data changes.
  - Browser: the last copy of each public list is kept in localStorage.
- **Connection pool:** at most 5 connections, dropping to 0 when idle, so Azure SQL serverless can auto-pause.
- **Pagination:** the public lists are small (clubs 7 KB, university content 1 KB), so keyset pagination would add complexity without a gain.

## 7. Code cleanup done earlier in this session

- Removed `scripts/xlsx-writer.js` (unused) and `googleOnlyCredentials()` (unused).
- The committee access rule now lives only in `services/workflow/committee-workflow.js`; `server.js` imports it instead of keeping a copy.
- Removed the navbar notification bell button and its JS and CSS. Notification settings remain in the account menu.
- Fixed 4 failing `shared-ui` tests and the frontend build check (stale CRLF line endings in `base.css`).

## 8. Tests

- `node --test tests/*.test.js`: **618 tests, 615 passed, 0 failed, 3 skipped.**
- `npm run check:frontend`: **passed** (49 HTML files, 107 scripts, 843 asset references).
- **Earlier failure, not caused by these changes:** `tests/entry-permit-workflow.js` line 47 checks for a line of code that no longer exists in `server.js`. It is a standalone script outside the `*.test.js` set. It failed before any of these changes and was not modified.

## 9. Remaining limitations

1. **Cold starts:** the first request after the site has been idle takes 1.2–3.0 s (Vercel function start plus Azure SQL resume). A fix needs a keep-alive or disabling Azure auto-pause, which may cost more and needs your approval.
2. **Homepage JS and CSS:** 42 scripts and 18 stylesheets load on the public homepage. Loading dashboard scripts only for signed-in users is the biggest remaining win, but it is a structural change.
3. **CLS 0.14–0.17 on mobile:** reserving space for `#featuredClubs` would change the layout when there are no featured clubs, which is a design decision.
4. **Duplicated CSS:** the homepage banner background is defined about 8 times across stylesheets. Consolidating it needs a visual check of every page.
5. **App to database distance:** Vercel runs in `bom1` (Mumbai) and the database is in Azure UAE. A cross-region round trip is added to every uncached query.

## 10. Unverified

- The index migration was not applied, so there are no execution-plan comparisons or SQL timings before and after.
- No load or concurrency testing was done; the prompt forbids it against production, and there is no isolated test database.
- INP: no real-user data is available.
- Not tested in a browser: signed-in dashboards, forms, the role-based pages, and tablet layouts. The pages use live data, and signing in needs real accounts.
- The live site has none of these changes yet; nothing is pushed.

## 11. Applying the index migration (needs approval)

Run `database/migrations/014-email-lookup-indexes.sql` against the Azure SQL database, for example from the Azure portal Query editor. It is additive and safe to re-run, and `ONLINE = ON` keeps the tables available while the indexes build. Rollback steps are at the top of the file.

## 12. Rollback

Before any change, a git snapshot was saved as `refs/checkpoints/pre-cleanup`. To restore one file:

```
git checkout refs/checkpoints/pre-cleanup -- <file>
```

To see everything that changed since then:

```
git diff refs/checkpoints/pre-cleanup
```

Your uncommitted work from before this session is included in that snapshot.
