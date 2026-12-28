# MIU Activities: handover for coding agents

The site is being moved from plain HTML pages with vanilla scripts to React, without changing
anything users see or do. Read all of this before changing code.

## Hard rules

1. **Nothing visible or functional may change.** Same markup, every id and class (even duplicate
   ids: CSS targets them, e.g. `#communityFeedList`), same text, same behaviour, same API calls.
   Before dropping an id or class, grep `public/assets/css` for it.
   Text on the site is a few words: no line that repeats its title or explains the obvious. Keep errors, what cannot be undone, and legal text.
2. **Git:** work only on branch `test-bugs-and-admin-bugs` and push only that branch. Never commit to or push
   `main` (it deploys production on Vercel) or `react-spa`.
3. **Database:** local writes go to a real database. `npm start` and `npm run dev` update and fix the database in `.env`
   once per version (`scripts/sync-database.cjs`); `node server.js` does not. The university deploys with `azure-pipelines.yml`, which is kept in its Azure DevOps only (never add it here),
   which runs `changed database script/deploy-database.cjs` first. `auto-update.cjs`
   next to it does the same there after every `git pull` or merge (a git hook, once turned on), so what is on this branch reaches the original database. Never run destructive SQL, migrations or
   imports, and never touch Azure, without the owner's explicit OK.
   Every change to a table, or to how something is saved, comes in the same commit with the step that updates the owner's
   original database by itself at the next `npm start`: structure = the next file in `database/migrations/`, then
   `node scripts/build-original-sync.cjs`; data = `changed database script/fix-club-data.cjs`. These only add and edit, never delete (except what the owner asked for: 026, the table of the removed password reset, and 028, the empty table of the old email codes).
   What the university edited or added in its database is never replaced or deleted: `fix-club-data.cjs --auto` (deployment, `npm start`) only fills in what is empty, corrects ten taglines whose wrong text is still there (`fix-taglines.cjs`) and the grammar of the clubs' texts (`fix-club-texts.cjs`), and prints the rest.
   (exceptions the owner asked for, only with the full `--apply` command: the six test events in `remove-test-club-events.cjs`, the notifications from
   before 2026-12-21 in `remove-old-notifications.cjs`, and `remove-test-leftovers.cjs`; and by itself, also on a deployment: `remove-temporary-and-passwords.cjs`, which deletes expired rows, the passwords staff chose and old administrator sign-ins, and
   `reset-test-numbers.cjs`, which once deletes the views, ratings, quiz results and logged sign-ins from before 2026-12-26, and `remove-test-role.cjs`, which deletes one test staff role).
   What every table is for, the diagram and the views for reading (`EventList`, `EventRequest`, …; the site does not use them) are in `docs/database.md`. A new table gets its description in its own migration and a line there.
4. **Never commit** `.env*` or `database-backup/`. Views are counted in the database (`services/content/view-counts.js`).
5. Do not re-add `.html` files. Pages are React files rendered by the server.
6. Work in small slices. Test each slice and commit it before starting the next one.

## How the project is built

- Backend: Node + Express, `server.js` + `services/` + `database/` (SQL Server through `mssql`;
  `database/runtime.js` is the only runtime import of it); what each table keeps is in `database/app-models.js`. `services/` is grouped by responsibility: accounts,
  admin, attendance, clubs, content, platform (page serving, images, push, live updates, backups), reports,
  security, speakers, staff, workflow. `circle-code/` draws and reads the circular attendance pass; the server
  and the browser both use it.
- `server.js` only connects the modules, in the order the routes are answered: never write a route or a rule in it. A route goes in a `…-routes.js` module of its feature (`registerX(app)`),
  which requires what it needs; what several modules use has its own module without routes (`accounts/club-session.js`, `clubs/club-roles.js`). Modules never require each other in a circle.
  What the running site keeps in memory (`clubs`, `applications`, `dbReady`…) is in `platform/site-state.js`: read and change it as `site.clubs`, never keep a copy.
  Tests that run one part alone take it by name: `serverPart('function a(')` in `tests/helpers/server-source.js` (a new module cut this way joins its list).
- Pages: `client/views/<path>.jsx` mirrors the URL (`/pages/events.html` comes from
  `client/views/pages/events.jsx`). Each page exports `Head`, `Body`, and optionally `App`
  (client logic), `panel`, `panelProps`, `pageProps`. Server-only templates: `client/templates/`.
- `npm run build:react` writes the finished HTML of every page into `build/react-pages.mjs` (no code, never edited by hand) and the
  client bundles into `public/assets/react/`. A page's `Head` and `Body` are rendered at build time, so they must not depend on the date or on `.env`.
  The server reads the file at startup: **restart it after every build** or it serves stale HTML.
- `client/app/` is the SPA router (`routes.js` lists in-app pages). Between two other pages of the site there is no loading screen: the browser keeps the old page until the new one is ready (`site-startup-quiet` in `site-loading.js` and `foundation.css`). Safari's engine crashes when it holds that picture: there the new page shows as soon as it is built. `client/components/` holds
  the React components by feature: admin, applications, attendance, clubs, club-dashboard, content, home, staff,
  student, and shared (page head, navigation, small parts every page uses).
- Speed: a CSS rule with `:has()` must end in a class or id, never in `*`, `div` or `button` (it restyles the whole page at every change; a test checks it), and code that runs while scrolling never writes on `<html>` or `<body>`.
- All code has one shape, Prettier's, with the settings in `.prettierrc.json` (the editor's Prettier extension reads them; `npx prettier@3 --write FILE` does the same). Stylesheets keep their own shape.
- Code two files need is written once: in the browser `client/lib/helpers.js`, on the server `services/platform/helpers.js` (`norm`, `clean`, `fail`, `cairoDay`)
  and `services/clubs/club-activity.js` (an event or booth by its request). What the Content Studio and its forms look like together is `pages/content-studio.css`.
  A changed style replaces its old rule: never leave the old one under it.
- **Look of the site.** Anything new uses it from the first time; look at a finished neighbour page first. Quick actions are soft tiles with a coloured icon
  (`.president-quick-card`, `.ad-quick`), never solid burgundy blocks. A section title is small with the burgundy bar. Filters sit in one tinted box, fields the same height (`.report-filters`).
  Burgundy is only for the main button; the others are outlined pills. Nothing found is one short line in a tinted box. A line that opens more is a pill with an arrow, a file field has the site's button (`27-shared-page-parts.css`).
  MIU Hub, Feed, Events, Sponsors and Booths share the part under the banner (`.miu-ref-toolbar`, `.miu-ref-section-head` in `03-listing-pages-and-header.css`): same sizes and places, so nothing jumps between them.
  No card stands alone with an empty gap beside it. Check 1440, 390 and dark mode.
- `client/views/index.jsx` only puts the home page together: the markup of each view, dashboard panel and dialog is its own file in `client/components/home-page/`.
- The club's year plan has its own page (`client/views/pages/year-plan.jsx`), opened from the Overview and the Content Studio, for whoever manages the club's events.
- `client/lib/` holds code without its own markup that several features share (`helpers.js` for the small helpers, `mount.jsx`, `when-ready.js`, `brand.js` for the
  MIU logo addresses, stores, admin and dashboard data).
- Clubs: a president or vice president adds and removes committees (`services/clubs/club-committees.js`, saved in the club's
  `committeeAvailability` with `created`) and gives a head extra tools (`services/clubs/head-permissions.js`; the names and groups
  are in `head-permissions.json`, which the popup reads too). The browser asks through `client/lib/club-access.js`.
- The members list is one: `member-roster.jsx` (cards, `MemberListTools`) and `member-list.jsx` (search, sort, Excel) in `client/components/club-dashboard/`, for the president and
  for the Faculty Advisor's "Club members" (`staff/advisor-members.jsx`). The advisor removes members and sets only the president (one: the new one replaces the old) and vice presidents
  (`saveLeader` in `services/clubs/club-roles.js`), and sees how active each member is (`clubActivity` in `services/attendance/student-attendance.js`); the server checks it in `services/staff/supervisor-dashboard.js`.
- The order of the clubs on the home page is Admin, "Home page order" (`club-order`). A club that opens, or is added open, goes first by itself
  (`services/clubs/home-order.js`).
- Who is in a club: the list inside each club (`memberRoster`) and accepted applications are what the site writes. The `ClubMember` table (migration 023) links them to the
  club, the student account and the application, and the database's own triggers keep it right: never write to it. `database/query.js` finds a person's clubs in it;
  without the table it reads the lists as before. The view `ClubMemberSource` lists what a club wrote differently from the student account.
- Presidents, vice presidents, heads and ushers are students, never staff: in Admin the first two are under "Club leaders" and heads under "Committee heads", and "Staff accounts" counts only the university's people (`isStaff` in `client/lib/admin-api.mjs`).
- Whoever gets a role in a club (head, co-head, vice president, president) is in its members list: `openBadges().set` adds them (`services/clubs/new-member.js`).
  At every sign-in `syncPersonToClubs` (`services/accounts/profile-sync.js`) adds a leader who is still missing and fills in
  what their clubs do not know from the profile. It never replaces what a club or the university wrote; only an edit by the student does.
  One exception: a Google sign-in proves the email, so a club list with the same MIU ID under a misspelled email nobody used gets the right one (`correctMisspelledEmail`).
- "Senior" in a club (`memberType`) is a student in the last year of study, never a position: `isSenior` in `public/assets/js/student-fields.js` counts it from the
  MIU ID and the major each time the list is read (`buildClubMemberListing`). The `memberType` columns in the database are old: nothing writes or reads them.
- Attendance: two hours after an event's end time, `autoCheckOut` (`services/attendance/event-attendance-context.js`, run with the scheduled
  posts in `services/workflow/background-jobs.js`) checks out everyone still inside, with full attendance. `stayed()` there writes "(full attendance)" or "… of … (left early)" for every page and sheet.
  "End attendance" pressed during the event is its real end for both. A login from the last day never stops a
  check-in; it is written next to it (`loginNote` in `qr-attendance.js`). The student's QR page asks `/qr/status` whether it was read.
- After an event ends the scanner page becomes "Add person": whoever may scan it adds a registered student who was missed (`addLate` in `qr-attendance.js`),
  until the Faculty Advisor decides. Such a record has no check-in time (`checkedInAt`) and is purple in Excel. The page address keeps the chosen event.
- An event run by several clubs has one attendance list, saved under the club that owns the event. Clubs that accepted (`collaboratorIds`)
  scan into it, send their own members, and read and download it, and the people registered for it; nothing else of another club: `sharedEvents`, `takesPart` and `mayShow` in `services/content/collaboration.js`.
  Every new place that shows attendance must go through `mayShow`, or it shows the owner's other lists too. "End attendance", capacity and
  times are the owner's: president, vice president, IT head (`isItCommittee` knows the committee's other names) or a head given Attendance.
- Activity log (Admin): edits, and one row for each real sign-in and sign-out. Every write in `database/models.js` is noted while a request runs (`database/change-log.js`), and `services/security/security-audit.js` saves
  field, before and after. A new model that people edit goes into `KINDS` there. Every value is shown to the administrator except passwords and anonymous answers. "Clear all" keeps the rows the site reads again (`NEEDED` in `security-center.js`).
- Role names on every page, sheet and message come from `services/staff/role-names.json`; `stageName` (`services/workflow/workflow-policy.js`) shows today's name for a stage saved with an old one.
  The dashboard of a role added in Admin is `client/views/dashboards/custom-role.jsx`, in the same design as the approval team's.
- The scanner page opens for roles that take attendance and for whoever accepted a task (`mayScanAnEvent` in `services/staff/page-guards.js`); each sees only their own events, the administrator all.
- There is one attendance scanner, `client/components/attendance/scanner.jsx`, for the scanner page and the admin tool. `student-qr.jsx`
  next to it is the student's QR page and what both share.
- Every Excel file has one design: `formatSheet` in `public/assets/js/spreadsheet-export.js` (report name, MIU logo, "Printed on"; the column names are in row `HEADER_ROW`), used by the server through
  `services/reports/sheets.js` and by the browser as `MiuSheets`. A sheet of people starts with the columns of `PERSON` there. Imports find the row of the column names by themselves.
- Emails: only for what matters most (decided by the owner on 2026-12-24): a student accepted in a club, a rejected request, a certificate
  staff send to a graduate ("Send by email", `services/graduates/certificate-email.js`), and messages the administrator writes. A requester without a staff account also gets the final answer by email. All go through SMTP (`SMTP_*`,
  `EMAIL_FROM`, `APP_BASE_URL`) with the one design in `services/platform/email-design.js`. The administrator's own designs for messages
  are `SiteSetting` records (`services/platform/admin-emails.js`); a message to several people is a separate email for each. One older than three days is never sent by itself.
  Everything else is a notification: on the site, and a push through OneSignal (`createWorkflowPusher`). Nothing is sent when someone applies to a club.
- Chats: a student with the administrator ("Help & support" on the profile, in Admin the tool of the same name) and a club's president or vice president
  with the offices of the approval team. `services/platform/chats.js` is the server and decides alone who may open one (`viewers`, `allowed`, `writes`): only the two
  sides, and the administrator, who looks at club chats without writing in them or marking them as read for the office (`adminReadAt` is only for their own list). Opening a dashboard "as" an office, they write as that office.
  Any office writes to any club, the Faculty Advisor only to their own clubs, a club only to its own advisor, the administrator to any club, student or office ("Start chat"; the office sees "MIU Administrator", and in such a chat the administrator is the "person": `withOffice`). A role added in Admin that reviews requests is one more office by itself, as long as it is on and someone has it (`customRoles`; migration 029); after it is deleted its conversations can only be read. The browser side is `client/components/shared/chats.jsx` (load, send, end, the popup and the
  numbers) and `chat-messages.jsx` (how it looks). A number is red while a message is unseen and yellow while it has no answer; `layout.js` asks for them every half minute.
  No message is deleted: ending only closes a chat, and "Delete" takes it off the list of the side that pressed it (`personDeletedAt`, `officeDeletedAt`, `adminDeletedAt`, migration 025) until a new message. Files are checked by their first bytes and kept in `ChatFile` (migration 024). A new chat for another role goes through the same files.
- `services/security/message-filter.js` refuses insults (Arabic, English, Franco) and spam in chats and in the comments of the Feed, stories and evaluations.
- What a club must fill in before "Submit for review" is one list, `services/content/required-fields.json`: the forms (`content-studio.jsx`) and the server
  (`content-requirements.js`, dates and times too) both read it. A draft needs only its title. An event's end time is `endTime` on the request and `attendanceSettings.endTime` once published.
- Dates and times on the site come from `dateTime`, `clockTime`, `shortDate` and `timeAgo` in `client/lib/helpers.js` (12 hours, no seconds). A club's Open / Closed / Full badge is `.status-pill.club-state`.
- A person added to an event's attendance after it ended (`addLate`) waits for the Faculty Advisor's accept or decline; the list cannot be approved before that.
- Graduate Students (Admin, PR, Dean): `services/graduates/` and `client/components/graduates/`, one page with each dashboard's own parts
  (`staff-ui.jsx`, `admin/admin-graduates.jsx`). An issued certificate keeps its own name, number and field positions and points to a design
  file that is never edited, so a new template cannot change it. Every check-in saves `studentAccountId`.
  A graduate cannot be in a club: every place that adds a member, accepts an application or gives a club role asks
  `services/graduates/graduate-check.js`. All three can undo a graduation: `services/graduates/graduation-undo.js` puts back the
  snapshot taken that day, or refuses and changes nothing. The Graduate row stays with `undoneAt`; skip those rows when reading Graduate.
  The university's system graduates students by itself (`services/graduates/graduate-sync.js`, contract in
  `docs/graduates-sync.md`): it posts to `/api/integrations/graduates`, or this site reads their address or SQL view every hour
  (`graduate-source.js`). Each is off without its settings. It never overrules an undo by staff.
  Everything on a template is a layer in its `fields.layers` (`client/lib/certificate-layout.mjs`: the editor and the PDF both place with it; `layersOf` reads older layouts).
  `services/graduates/miu-certificate-design.js` is the site's own design; adding it copies it into the database. Deleting a design only takes it off the list;
  its files stay for the certificates issued with it. The owner decided on 2026-12-24 that the Dean's signature
  comes with the database script (`changed database script/add-signed-certificate.cjs`): keep it out of `public/`. On 2026-12-27 that
  script got his new signature, which also replaces the first one in designs that are there already; issued certificates keep theirs.
- A list with several filters: give their box the class `filter-fold` and put `FilterButton` (`client/components/shared/filter-button.jsx`) in it;
  on a phone they then wait behind one button, and the search stays.
- Everyone signs in with Google; only the administrator in `.env` has an email and password, on `/admin/login`. The sign-in page also has an email and password on localhost only. There is no password reset.
- The one campus photo of the banners is `--campus-photo` in `27-shared-page-parts.css`, with its sky colours, size and fade; every banner, the dashboards' too, reads those names.
- The student sign-in page pairs the Google button with MIU's main gate photograph and a row of club badges (`client/components/student/club-badges.jsx`). It shows the first four open clubs in the home page's order (any club while none is open); tap a badge to open the club.
- Back: one swipe or press is one step. A step inside a page (a dashboard section, a club over the list, one open report) calls `miuAddStep()`, which gives it a history entry;
  `stepBack` in `client/scripts/layout/01-back-and-session.js` undoes it. The site's own swipe is for Android only: the iPhone has one, and two at once went back two pages.
- The ring around what is selected (`:focus-visible`) shows only for whoever moves with Tab: `theme.js` puts `data-no-ring` on `<html>` after touch or mouse, and `foundation.css` hides it. Never draw one with `:focus` or `!important`.
- Long forms are made of `FormSection` and `Field` (`client/components/shared/form-section.jsx`): titled sections, two fields side by side; a choice of two is `.choice-cards`. The quick chips under a date or time come by themselves
  (`client/scripts/shared/08-date-and-time-fields.js`): equal, in full rows; the chosen one pressed again empties the field. A list next to a form waits closed (`.content-list-collapse`).
- Application form and Interview form (`question-builders.jsx`): "Ready questions" adds questions the club then edits, "Current form" shows what is saved now.
  The questions every application has are listed there in `EVERY_FORM`, what every interview has in `EVERY_INTERVIEW`: change them with `application-view.jsx` and the review dialog.
  The questions a club adds stand in `.question-grid`: `wideQuestions` (`client/lib/question-layout.js`) puts short ones side by side, long ones on a whole line and leaves none alone beside a gap.
  A section title has the burgundy bar, a question a small dot. "Undo changes" shows only while something is not saved.
  The questions a form has wait behind one row (`FormQuestionsBox`), closed until it is pressed and after every save (whatever folds on the site starts closed); each question is one line until "Edit" is pressed. Saving shows the site's own message (`03-save-feedback.js`).
  A committee head sees and adds questions only for their own committee.
- Popups: `client/components/shared/site-dialog.jsx` has the website's popup (`SiteDialog`) and "are you sure?"
  (`await confirmAction(...)`). Never use `window.confirm`.
  Every popup has one frame (edge, burgundy header, title, round close button) in `client/styles/site-theme/29-popups.css`: a new popup only adds its name to the lists there.
- A request goes back to an office that approved it only with a comment and a yes from the other side (`services/workflow/workflow-returns.js`; the page part is `staff/return-request.jsx`, for every dashboard):
  "Restart review" is agreed by whoever has the request now (after publication: the office of the last approval, which takes back its own without asking), "Send back" by the office it goes to. Until then nothing moves.
  It then passes every later stage again, and a published one leaves the website (a year plan stays until it is approved again). The club never sees the question or a refusal (`withoutReturns`). Both also stand under "Needs your attention" on the dashboard (`/api/workflow/returns`).
  Requests older than the workflow keep their own Restart button, without the question.
- A notification number in an approval dashboard's menu is only for what waits for that office: never on "All requests", "Restart review" (what the office approved itself), "Club members" or "Event attendance". In the club's menu it counts only what is missing
  (`client/lib/club-menu-counts.js`: members without a committee, committees without a head), never how many there are.
- The approval team's seven dashboards (PR, English, Dean, Faculty Advisor, Security, SSO, MIU Events) share one design:
  `client/components/shared/staff-dashboard.jsx` (`ApprovalPage` is the whole page; menu lines, number cards, banner
  and the panels they share are there too) and `public/assets/css/staff-dashboard.css`, and `number-cards.css` for the number cards. Change those files, not the
  single pages; a dashboard file only lists its own menu, cards and dialogs. The club dashboard is separate: one page
  (`client/components/home-page/club-dashboard-view.jsx`) for the president, vice president and committee heads; `club-portal.jsx` shows each their tools. `staff-sidebar.jsx` joins related sidebar tools into sections with tabs
  (`SECTIONS`); the original links stay in the sidebar, hidden, because panels, badges and Back use them.
- A page a dashboard opens (Content Studio, forms, reports, attendance: `TOOL_PAGE` in `client/components/shared/bottom-bar.jsx`) has the same bottom bar and Menu as that dashboard:
  a copy of its sidebar kept in the browser, only for the same account. A new page of this kind adds its address there.
- "Needs your attention" waits behind its number card on a phone, and shows three lines and "See more" on wide screens (`staff-attention.jsx`).
- MIU events attendance: a team is one Faculty Advisor with one or more ushers; `teamAssignments` in `client/lib/helpers.js` turns it into the pairs the server saves.
- One tool has one name: the menu, the panel's title, its card and the bottom bar say the same words. Sheets of attendance on the club dashboard are tabs of one line (`SHEET_TABS` in `report-dashboard-panels.mjs`; their other menu lines stay with `is-in-section`).
- Buttons under a form: the main one first on the left, the others at the far end of the same line, on a phone too.
- A refresh keeps the loading screen until the page's data is there (1.5 seconds at most, `site-loading.js`), so nothing fills in or moves in front of the person.
- A panel starts with its title alone: no label above it. There is no Refresh button anywhere: a list reads itself again with `keepFresh` (`client/lib/keep-fresh.js`), quietly, and a failure leaves what is shown.
- `client/entries/<name>.jsx` builds `/assets/react/<name>.js` for pages that still run old scripts; a page
  includes one with `<Slot name="BUNDLE:<name>" />` (`client/lib/slot.js`).
- Page files must not touch `window` at module top level (the build loads them in Node).
- **Island pattern** (dashboards, home page): `Body` keeps the server-rendered markup; `App`
  renders into existing containers with `createPortal`. Clear a server placeholder BEFORE the first
  portal render (see `host()` in `client/components/attendance/attendance-manager.jsx`), never in an effect.
- `MiuUI.initModalControls` (in `public/assets/js/shared.js`) moves close buttons into a
  `.modal-close-rail`. Render React close buttons already inside `.modal-close-rail`, or in a
  `.committee-inline-panel`, or React's tree breaks.
- `public/assets/css/base.css`, `site-theme.css`, `site-components.css` and `public/assets/js/shared.js`, `layout.js` are built: edit their parts in `client/styles/` and `client/scripts/`
  (joined in the order of `client/styles/manifest.json`), then run `npm run build:frontend`. The order decides which rule wins: a new rule goes in the part it belongs to, or in `27-shared-page-parts.css`.
- Page `<head>` asset versions live in one place: `VERSIONS` in `client/components/shared/page-head.jsx`
  (pages write `asset('/assets/css/x.css')`). Changing a stylesheet or classic script means bumping it there.
  The same file has the whole `<head>` of an ordinary page (`SiteHead`: give it the page's own `styles`, `late` styles
  and `scripts`), of the small tool pages (`ToolHead`), and `pageFrame()`, the body of the pages React draws completely. `public/sw.js` names some of the same versions; a test compares them.

## Checks (all must pass before every commit)

```
npm run build:react
npm run check:frontend        # build check + tests/verify-structure.js (home script order)
npx vitest run                # React tests, tests/react/*.test.jsx (jsdom)
node --test                   # 780+ node tests; 0 failing, 3 skipped without a test database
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
3. Write the React version in the matching folder of `client/components/`, wire it into the page's `App` (or an entry
   bundle if old scripts still call it), keep a `window.*` bridge while old scripts need one.
4. Delete the old script and its `<script>` tags, build, run all checks, write the Vitest test.
5. Commit with a clear message.

## What is left

**The home page is done.** Its three classic scripts are gone: `client/lib/home-data.js` keeps the data they
shared, and `client/entries/home-page.jsx` mounts the components. `clubs-page.js` and
`auth-route-pending.js` must stay blocking head scripts (they run before paint).

**Remaining classic scripts** (`public/assets/js/`):
- `layout.js` (header menus per role, nav, back button, drawers, bottom bar hookup, push client) and
  `shared.js` (MiuUI helpers) are the two large ones. The dashboards' sidebar, panels and unread badges, the
  bottom bar, swipe back, the drawers, the calendar popup and the quiz are React
  (`client/entries/`).
- The admin dashboard is done: `client/entries/admin-dashboard.jsx` mounts every tool, `public/assets/css/pages/admin.css`
  is its only own stylesheet. Only the two Excel imports are still classic scripts (`pages/admin-*-import.js`).
- `theme.js`, `offline-theme.js`, `pwa-register.js`, `site-loading.js`, `onesignal-notifications.js`
  are not UI: they must run before React (theme before paint, service worker, push). Move them into
  `client/` as plain modules if wanted; do not delete their behaviour.
- Then a speed pass and a security review.

**Database:** the owner decides. Today local runs on SQL Server database
`clubs_backup_restore` (restored from `database-backup/backup.sql`). A Postgres move means
rewriting `database/*.js` and `database/migrations/*.sql`. Ask before starting.
