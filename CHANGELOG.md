# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

**Before you update:** apply the new database migration `20270102180000_film_lengths` (`npm run db:deploy`, or paste it into the Supabase SQL Editor, see `docs/DEPLOYMENT_GUIDE.md`). Without it, pages say that the shelf cannot be loaded.

### Added

- **Insights**: a new page with the hours you watched, your films and episodes, and your longest and current streak of days in a row. Choose a year, or all time. Films and episodes of unknown length are named, and add no time. On a phone, the page is at the top, next to Settings.
- **Activity** on Insights: a square for every day of a year, larger and stronger the more you watched. A day opens a list of the films and episodes that you watched then. It works with the mouse, by touch and with the arrow keys, and a screen reader names every day.
- **Charts** on Insights: your films and episodes per month, your genres and your ratings, for a year or all time. **Table** shows the numbers of a chart as a table, which a screen reader always finds.
- **Year in Review**: your year as a full-screen story, opened from Insights. Up to ten slides show your hours, your films and episodes, how the year began and ended, your busiest month, your series, genres and favourites, and your longest streak. It plays by itself. Turn the slides with a swipe, a tap, the buttons or the arrow keys, and hold or press Space to stop it. With reduced motion, it is a calm slideshow that waits for you.
- **Save a slide as an image**: the picture button in the Year in Review makes a portrait image of 1080 × 1920 pixels, to save or to share with another app. It is made on your device, and nothing is uploaded.
- A year with up to four titles has a story of its own, with large posters and all titles together on one slide.
- AkShelf saves how long your films and episodes are. The daily job fetches the lengths of everything you have watched. Backups contain them.

### Changed

- The daily job leaves requests to TMDB free, so that searching stays quick while it runs.
- While AniList is away, an anime film on your shelf is shown as a film, with its length.

### Fixed

- The page also follows the system theme when that changes while the page is still loading.

## [1.4.0] - 2027-01-02

This release tells you what comes out and when: a calendar, new episodes on Home, and your dates in the calendar of your phone.

**Before you update:** apply the new database migrations `20270102090000_release_calendar` and `20270102150000_new_seasons_and_calendar_link` (`npm run db:deploy`, or paste them into the Supabase SQL Editor, see `docs/DEPLOYMENT_GUIDE.md`). Without them, pages say that the shelf cannot be loaded. Then set `CRON_SECRET` and the daily job up, see "Daily jobs" in the same guide. Without these two, release dates stay empty.

### Added

- **Calendar**: a new page that lists what comes out day by day, for the titles you are watching or plan to watch. Times are in the time zone of the device you use. If only the day is known, no time is shown. A second view shows a whole month with posters: choose a day to see what comes out, with the mouse, by touch, or with the arrow keys and Page Up and Page Down.
- **Out now** on Home: the series you are watching that have episodes out which you have not watched, the newest first. One click marks the next episode as watched, and Undo takes it back.
- **Back with new episodes** on Home: when a new season of a series that you finished comes out, AkShelf offers to move it back to Watching, or to skip that season. Nothing changes until you choose, and both can be undone. AniList has a title of its own for every season of an anime, so add those as before.
- **Calendar on your phone**: a private link in Settings shows your releases in the calendar of your phone, in Google Calendar or in Outlook, and keeps them up to date. You can turn it off or replace it at any time.

### Changed

- AkShelf keeps working when TMDB or AniList are away. A title on your shelf opens with what AkShelf knows, and a line says which catalogue does not answer. This took 8 to 13 seconds. Now it waits three seconds for the first title, and one for the next.
- The library no longer waits nine seconds for missing posters while a catalogue is away.
- Search and quick find say which catalogue does not answer and what may be missing. They said "No matches found".

### Fixed

- A title that is not on your shelf no longer says "Title Not Found" when the catalogue is only away. The page says so and offers to try again.
- An anime no longer looks like a film while AniList is away.
- **Continue** on the page of a series saves the episode at once. It waited for the names of the next season.
- The episodes of a season stay in view while another season loads.
- Screen readers say what the Copy buttons in Settings copy. They only said "button".
- **Mark Series Watched** works for very long series. A series with 1,100 episodes took at least 13 seconds, and failed if it needed more than 30. It now takes one or two.
- Opening a season with very many episodes is quick. The list of a season with 1,100 episodes took 5 to 30 seconds to appear.
- A season that was marked as watched before it was opened kept names such as "Episode 7" for good. It now shows the real names and air dates, also for series that you marked earlier.
- Searching a lot within a minute no longer hides anime. AniList answers only 30 requests a minute, and the app sent more. A search that AniList refused also showed no anime for the next five minutes.

## [1.3.0] - 2027-01-01

This release makes the shelf yours: private notes, tags in your own words, and a timeline of every time you watched something.

**Before you update:** apply the new database migration `20261231180000_notes_tags_watches` (`npm run db:deploy`, or paste it into the Supabase SQL Editor, see `docs/DEPLOYMENT_GUIDE.md`). Without it, pages say that the shelf cannot be loaded.

### Added

- **Your note**: a private note of up to 5,000 characters on the page of every title on your shelf. It saves itself while you type, also when you close the tab, and says so. If the server cannot be reached it keeps trying, and if the note was changed on another device it shows both texts and asks.
- **Tags**: your own labels on every title on your shelf, in eight colours, on the page of the title. Tags you use already are suggested while you type, and everything works with the keyboard alone. A tag has the same colour on every title.
- **Filter the library by tag**: a row with your tags, the most used ones first. Press a tag on the page of a title to see everything that has it. The tag is part of the address, so a view can be bookmarked.
- **Rewatches**: log that you watched something again, with its own date and rating. A small timeline on the page of the title shows every viewing and the time between them. It starts with the watch dates you have already.
- **Quick find searches your notes and tags**: a word from a note finds its title and shows the sentence, and a tag opens the library with its titles. The search page finds them too.
- **Backups include notes, tags and rewatches**, in the JSON and the CSV file. The JSON format is now version 2. Backups that you saved earlier can still be restored, and leave your notes, tags and rewatches as they are. Before a restore you see how many notes it would replace.

### Changed

- Quick find shows what is on your shelf at once. It used to wait until TMDB and AniList had answered, which can take seconds.
- The filter and sort buttons of the library react at once. In a library of 600 titles they needed a second or more, because they waited for the cards.
- Removing a title from your shelf asks first if you wrote a note, added tags or logged a rewatch, and lists what would be deleted with it.
- Restoring a backup changes the titles on your shelf in place. It used to delete each one and add it again, which would have taken its note, tags and rewatches along.
- Changing or clearing the date on which you finished a title can be undone.

### Fixed

- A backup that was saved while something changed could contain half of the change, such as a watched episode without the new status of its title.
- Marking a title as unwatched and then as watched again replaced the date of your first watch with today. So did starting it again, and resetting a season or a series. An old date now stays until you change it yourself.
- Typing a watch date with the keyboard could delete the date that was there, or save a year such as 0002. Half a date is no longer saved.
- Changing one watch date in a tab that was open for a while no longer puts back an older version of the other one.
- Marking a whole series as watched keeps the dates of the episodes you had ticked already.
- "Today" beside a watch date could be yesterday or tomorrow, depending on your time zone.
- **Undo** after marking or resetting an episode, a season or a series brings back exactly what was there: which episodes were ticked, when you watched them, and the status of the title. It used to untick or tick every episode, which the page only showed after a reload. If an undo cannot be saved, it says so and offers to try again.
- The menu of an episode, with "Mark episodes 1 to 4 as watched", opened behind the next episode and could not be clicked. Other parts of the page could cover the **Undo** button as well.
- **Undo** after marking a film as watched or unwatched brings back its status and dates. If it could not be saved, the page showed the old state although nothing was undone. Now it says so and offers to try again.
- On a small phone, the button of a film covered its name.
- Screen readers announce the status dots and the search results correctly, and the names of buttons match what is written on them, for voice control. Ratings in the search results are easier to read in the light theme.

## [1.2.0] - 2026-12-31

This release protects your account: two-factor sign-in, a page that shows every signed-in device, and limits that hold against break-in attempts.

**Before you update:** apply the new database migration `20261231150000_sign_in_security` (`npm run db:deploy`, or paste it into the Supabase SQL Editor, see `docs/DEPLOYMENT_GUIDE.md`). Without it nobody can sign in, and pages say that the shelf cannot be reached. Everyone has to sign in once more after the update.

### Security

- Every sign-in is recorded and checked on each request, so it can be ended. Logging out now also ends copies of the session cookie, which used to work for up to 30 days. Only a short name such as "Chrome on Windows" is stored with it.
- Changing the password signs out every other device at once. Before, a device that was signed in stayed so for up to 30 days, also with the old password. A copy of the cookie from the browser that makes the change stops working too.
- A single large request to the sign-in address could use up the server's memory and stop the app, without a password. Requests are now cut off at 16 KB there, and at 1 MB on pages.
- Everyone has to sign in again after 90 days, also on a device in daily use. Otherwise a copied cookie could be kept alive for years.
- Strangers who use up the shared limit of 100 wrong passwords no longer lock you out on a network from which you have signed in before.
- A new password can have at most 72 characters. The rest was ignored without a word.
- Search answers, which say what is on your shelf, are no longer kept by the browser.
- The limit of 5 wrong passwords in 15 minutes is kept in the database. It used to start over whenever the server restarted, and each server counted for itself. Addresses are stored only as a keyed hash.
- Settings accepts at most 5 wrong guesses of the current password in 15 minutes. Before, someone at a device that was signed in could guess without a limit.
- New tables for sessions, shared sign-in throttling, the security log and two-factor sign-in. They are closed to the Supabase Data API like the others.

### Added

- **Security page** (Settings, then Open security): see every device that is signed in and when it was last used, and sign out one or all others at once.
- An activity log on that page: every sign-in, every change to your password or two-factor sign-in, and every refused attempt, with the time and the kind of device. A right password without a code stands out, because someone may know your password.
- **Two-factor sign-in** (optional): after the password, signing in needs a code from an authenticator app. Set it up in Settings with a QR code. Each code works once, guessing stops after 20 wrong ones a day, and turning it on signs out every other device. The app's secret is stored encrypted with the new `ENCRYPTION_KEY`.
- Ten recovery codes for a lost phone. Each signs you in once, and Settings shows how many are left. They have to be saved before two-factor sign-in can be turned on.
- **Restore from backup** in Settings: choose a JSON backup, see its date and what it holds, then confirm. Nothing is deleted, and files from earlier versions still work.
- JSON backups also hold the number of episodes per season, and the titles that are only in your history. Without them, a restored show looked finished and that history was lost.

### Changed

- Other sites no longer learn the address of your app when you follow a link or load a picture (`Referrer-Policy: same-origin`). TMDB and AniList do see your IP address now, because your browser loads the pictures from them.
- A restore writes records in batches and leaves out what is there already. Restoring the same file twice used to double the watch history.

### Fixed

- The message after a password change is readable in the light theme.
- Search says that it is unavailable while the database cannot be reached, instead of answering as if you were signed out.
- Pictures load much faster. The browser gets them straight from TMDB and AniList in a small size. Before, the server converted each one first, which took minutes for a page on a small server, happened again after every update, and left some posters missing.
- Home no longer says "All Episodes Watched" for a show whose number of episodes is unknown.

## [1.1.0] - 2026-12-31

This release closes the security gaps found in version 1.0.0 and gives the app a new look.

**Before you update:** apply the new database migration (`npm run db:deploy`, or see `docs/DEPLOYMENT_GUIDE.md`). On Supabase, tables are publicly readable without it. Then change your password and replace `AUTH_SECRET`.

### Security

- **Supabase Data API closed** (`prisma/migrations/20261230120000_secure_public_schema`): row level security on every table, no grants for `anon` and `authenticated`, and explicit deny policies. Existing databases must apply this migration; see `docs/DEPLOYMENT_GUIDE.md`. A test fails when a new model lacks row level security, and `npm run deploy:check` verifies the live database.
- Sign-in is limited to 5 failed attempts per client in 15 minutes, on the form and on the Auth.js endpoint. On Render, visitors are told apart by the address Cloudflare reports, so a stranger's failed attempts do not lock you out.
- An old password no longer works for a moment when the database fails to answer during sign-in. The app tries again, then says that your shelf cannot be reached.
- `/api/search` and backup verification require a session. `/api/health` no longer returns database error details.
- A changed password now also replaces the environment password when `OWNER_EMAIL` contains capital letters. Unknown emails take as long to reject as wrong passwords.
- CSV exports neutralise cells that spreadsheets would run as formulas.
- The Content Security Policy runs only scripts that carry a nonce, which is new for every request. Injected inline scripts, event handlers and `javascript:` links no longer run. `unsafe-eval` and third-party connections are gone in production.
- Every address except `/login` needs a session by default, so a new page cannot be public by accident.
- Tracking actions refuse requests without a session. They used to answer "saved" and write nothing.
- Signing in while the database is unreachable is refused with a clear message. It used to open a session for an account that does not exist, which stayed empty and could not save.
- The app always encrypts its connection to a database on another computer (`src/lib/db/connection.ts`), and can check the server's certificate with `sslmode=verify-full`. The driver that comes with Prisma 7 would otherwise send everything unencrypted.
- Dependency updates: `npm audit` findings down from 20 to 0. CI now fails when an installed package has a high or critical one.

### Added

- **Quick find** (`Ctrl K` / `⌘ K`): search titles, open pages, switch theme or download a backup from any page.
- **Motion system** (`src/app/motion.css`): posters travel into the title page, cards glide when filtering and sorting, 3D poster tilt, a circular theme reveal, rolling numbers and an ambient backdrop. All of it respects reduced motion and reduced transparency.
- Collection DNA shows a format chart and a rating gauge.
- Change your password in Settings.
- Clear the watch history, after a confirmation.
- The Watchlist page shows the titles you plan to watch, with filters by type.
- All seasons of a show can be tracked, and marked as watched together.
- Instructions for deploying to Render (`docs/DEPLOYMENT_GUIDE.md`).
- `npm run db:deploy` and `npm run db:baseline`.
- Requirements for version 2.0 (`docs/SRS.md`) and an eight-week plan, day by day (`docs/ROADMAP.md`).

### Changed

- Cinematic archive design with a new logo and icon.
- Floating navigation rail and mobile dock, new sign-in screen, and settings grouped in panels.
- Library filters and sorting live in the URL, so they can be bookmarked and survive the back button.
- Route protection moved from `src/middleware.ts` to `src/proxy.ts`, the name Next.js 16 expects, and now runs on Node.js.
- Prisma 7 (`prisma.config.ts`). Existing databases, migrations and connection addresses keep working without changes. Prisma now talks to PostgreSQL through the `pg` driver.
- Vitest 5 runs the unit tests. Development needs Node.js 22.22.1, 24 or 26.
- Pages render on demand, because a nonce cannot be added to pages built in advance.
- When the database cannot be reached, pages say so and offer to try again (`src/app/error.tsx`), instead of showing an empty shelf or sample titles.

### Removed

- Sample titles no longer appear in the app. An empty shelf used to mark them as watched in search and on title pages, and Library and History showed them when the database failed. They remain in `npm run db:seed` and on `/dev/components`.

### Fixed

- A status or movie change that could not be saved now says why, instead of silently switching back.
- Restoring a backup had 5 seconds to finish, which was too short for most libraries. It now has 10 minutes, and a failed restore no longer reports titles as restored.
- Database code is no longer part of what the title page sends to the browser.
- A finished show moves to Watched in the library and in the episode list at the same time.
- Brief connection problems with the database are retried, also when its host has several addresses.
- Links from Home such as "Watched" or "View highest rated" opened the library unfiltered.
- The `users.password_hash` column was missing from the migration history.
- Pages were briefly rendered twice while loading, because reading the saved theme discarded content that was still arriving.
- Dialogs opened from code return focus to where it was, instead of losing it.
- With the theme on System, an open page follows when the system switches between light and dark.
- The history filter no longer shows a type that is not listed after loading fails.

---

## [1.0.0] - 2026-10-17

### Added

- **Production Deployment Configuration & Connection Pooling** (`src/lib/db/prisma.ts`, `vercel.json`): Serverless connection reuse via `globalForPrisma`, Supabase Transaction Pooler support (port 6543) with `pgbouncer=true&connection_limit=1`, and dedicated migration direct session routing (port 5432).
- **Production Health Monitoring Endpoint** (`/api/health`, `src/app/api/health/route.ts`): Real-time health check reporting application status, version (`1.0.0`), uptime, and active database connection pool latency.
- **Deployment Pre-Flight Check CLI** (`npm run deploy:check`, `scripts/verify-deployment.ts`): Automated 9-point pre-flight validation auditing environment variables, connection pool latency, and relational database schema tables.
- **Enterprise Security Headers Suite** (`next.config.ts`, `src/lib/security/headers.test.ts`): Enforced Content Security Policy (CSP), HTTP Strict Transport Security (HSTS with 2-year max-age, includeSubDomains, preload), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy`.
- **Multi-Device & Responsive Smoke Test Suite** (`e2e/smoke.spec.ts`): Automated cross-viewport Playwright smoke test covering Desktop Chromium, Mobile Safari (iPhone 14, 390x844), and Mobile Chrome (Pixel 7, 412x915) validating zero-horizontal-overflow, accessible touch targets (>=44x44px), and backup export links.
- **Production Owner Provisioning & Clean Seed Engine** (`src/lib/auth/provision.ts`, `scripts/provision-owner.ts`): Idempotent single-owner provisioning CLI (`npm run db:provision`), offline salted bcrypt hash generation (`--hash-only`), database zero-pollution auditing (`--audit-only`), and clean seed mode (`npm run db:seed:clean`).
- **Complete Operational Documentation Suite** (`docs/`):
  - `docs/ARCHITECTURE.md`: Complete system architecture, topology, serverless pooling, data model, and security invariants.
  - `docs/USER_MANUAL.md`: Operator manual covering search, tracking, decimal ratings, episode checklists, and multi-dimensional library filters.
  - `docs/BACKUP_AND_RECOVERY.md`: JSON snapshot backups, CSV exports, transactional restore, and disaster recovery procedures.
  - `docs/DEPLOYMENT_GUIDE.md`: Step-by-step Supabase connection pooling and Vercel production setup.
  - `docs/DOMAIN_SSL_GUIDE.md`: Custom domain DNS, Let's Encrypt TLS 1.3, and security headers guide.
  - `docs/SMOKE_TESTING_REPORT.md`: Responsive viewport audit across Desktop, iPhone 14, and Pixel 7.
  - `docs/PRODUCTION_PROVISIONING.md`: Clean seed routines, credential management, and zero-pollution guarantees.
  - `docs/FINAL_AUDIT_REPORT.md`: Comprehensive quality gates sign-off for the v1.0.0 production release.

### Changed

- Bumped official application release version to `1.0.0` in `package.json`, `package-lock.json`, `/api/health`, export service, and settings page.
- Updated Prisma seed script (`prisma/seed.ts`) to detect clean mode via `SEED_MODE=clean`, `--clean`, or `NODE_ENV=production`, ensuring zero mock titles are inserted in production environments.

---

## [1.0.0-rc.1] - 2026-10-16

### Added

- **Data Safety, Export & Restore Engine** (`src/lib/export/export-service.ts`, `src/lib/export/types.ts`): Comprehensive backup generator producing full structured JSON snapshots (titles, ratings, episodes, audit history) and RFC 4180 CSV library spreadsheets.
- **Dedicated Export Download Endpoints** (`/api/export/json`, `/api/export/csv`): Secure session-authenticated route handlers delivering downloadable backup attachments.
- **Settings Data Safety Panel Controls** (`src/app/settings/page.tsx`): One-click download buttons for JSON full backups and CSV spreadsheets.
- **Automated CLI Backup Script** (`npm run db:export` via `scripts/export-data.ts`): Command-line tool to dump offline database backups straight to `backups/`.
- **Inline Decimal Float Ratings** (`src/components/title/rating-control.tsx`): Direct decimal input (`step="0.1"`, `min="1"`, `max="10"`) with pill synchronization, gold highlighting, Enter key submission, and blur race protection.
- **Database Reset Tooling** (`npm run db:clean` via `scripts/wipe-dummy-data.ts`): Safe cleanup utility to wipe all mock and dummy records from PostgreSQL while keeping the owner account intact.
- **Testing & Security Hardening Pass**: Added 15 new test cases across export services and API routes, achieving 73 test suites and 541 passing tests. Audited all server actions for permission boundaries and server-derived identity.
- **Week 7 Review & Production Hardening Documentation** (`docs/WEEK_7_REVIEW.md`): Detailed milestone audit, security checklist, and transition roadmap to Week 8 v1.0.

### Changed

- Bumped application version to `1.0.0-rc.1` in `package.json` and `package-lock.json`.
- Removed demo fallback data in `src/lib/library/service.ts` and `src/lib/history/service.ts` so authenticated accounts with zero records render genuine, clean Empty States.
- Updated Settings page version indicator to `AkShelf Version 1.0.0-rc.1 (Week 7)`.

---

## [0.5.0] - 2026-10-15

### Added

- **TV & Anime Progress Stability Test Suite** (`src/actions/tv-anime-progress-flow.test.tsx`): 18 comprehensive automated integration scenarios covering interrupted viewing, non-linear skip-aheads, multi-season rollovers, database persistence across re-openings, 24+ episode anime series, and component integration.
- **Series Progress & Next-Up Engine** (`src/lib/progress/service.ts`, `src/lib/progress/index.ts`): Pure `computeSeriesProgress` algorithm calculating series and season watched counts, completion percentages, and chronological next-up unwatched episode detection ($\min(\text{season}, \text{episode})$ where unwatched and aired).
- **Database Progress Hydration** (`getTitleProgressFromDb`): Single-query set-based retrieval of title hierarchy (`Title`, `Season`, `Episode`) and authenticated `UserEpisode` records on the Title Details page.
- **Continue Watching & All Episodes Watched Controls**: Prominent dynamic primary action button (`Continue S{x} E{y}`) with automatic season tab switching and an `All Episodes Watched` completion badge.
- **Progress Bar UI**: Formatted season progress indicators (`12 / 24 episodes - 50%`) with accessible ARIA progressbar roles.
- **Interactive Episode Checklist & Catch-Up Actions**: Optimistic checkmark toggling, "Mark Season Watched / Unwatched", and "Watch up to Episode N" batch controls with 6-second floating `Toast` notifications with instant Undo rollbacks.
- **Lazy Metadata Persistence** (`src/lib/season/storage.ts`, `src/lib/episode/storage.ts`): On-demand synchronization of season summaries and episode details to prevent premature catalog bloat.
- **Normalized Season & Episode Data Flow** (`EpisodeItem`, `SeasonItem`): Extended TMDB and AniList translators with uniform structure, runtime, overview, and air date normalization.

### Changed

- Bumped application version to `0.5.0` in `package.json`.
- Updated `README.md` roadmap status to `Week 5 - Complete v0.5.0` and checked off all Week 5 deliverables.
- Enhanced Title Details page (`src/app/title/[id]/page.tsx`) to hydrate real user episode progress from database for authenticated sessions.
- Upgraded `SeasonEpisodesSection` to default to the season containing the next unwatched episode when re-opening a series mid-watch.

---

## [0.4.0] - 2026-10-15

### Added

- **Core MVP End-to-End Verification Test Suite** (`src/actions/core-mvp-flow.test.ts`): Comprehensive automated test covering the full user flow (Search $\rightarrow$ Status Check $\rightarrow$ Status Transition $\rightarrow$ Rate Title $\rightarrow$ Track Dates $\rightarrow$ Verify Presence & Consistency in Library & History Feed).
- **Watch History Feed Service** (`src/lib/history/service.ts`): Production service querying PostgreSQL `WatchHistory` with pagination, demo fallback, and media type filtering (`ALL`, `MOVIE`, `TV`, `ANIME`).
- **History Action Sentence & Day Grouping Engine** (`src/lib/history/format.ts`): Section 10.7-compliant natural language sentence generator (e.g. "Marked as Watched", "Rated 9/10", "Watched S1 E1", "Updated watch dates") and calendar day grouping (`TODAY`, `YESTERDAY`, `MMM D, YYYY`).
- **History UI Components** (`src/components/history/history-list.tsx`, `history-row.tsx`): Responsive glassmorphic timeline cards with media poster thumbnails, action badges, relative time stamps, and media filter tabs.
- **Dedicated History Page** (`src/app/history/page.tsx`): Standalone view for inspecting personal chronological viewing timeline with empty state and direct title links.
- **Date Tracking Mutation Engine & UI** (`src/actions/tracking.ts`, `src/components/title/date-tracker.tsx`): `updateTitleDatesAction` supporting custom `startedAt` and `watchedAt` timestamps with transactional persistence and audit logging.
- **Personal 1–10 Rating System** (`src/components/title/rating-control.tsx`, `src/actions/tracking.ts`): Type-safe `updateTitleRatingAction` with 1–10 rating bounds, half-point support, clear action, and instant optimistic badge updates.
- **Watch Status Controls & Mutation Engine** (`src/components/title/status-selector.tsx`, `src/actions/tracking.ts`): `updateTitleStatusAction` supporting `WATCHED`, `WATCHING`, `PLAN_TO_WATCH`, `ON_HOLD`, `DROPPED`, and shelf removal (`null`), with optimistic UI feedback and automatic date pre-fills.

### Changed

- Bumped application version to `0.4.0` in `package.json`.
- Updated `README.md` milestone status badge and completed Week 4 roadmap deliverables.
- Enhanced route revalidation across tracking server actions (`/title/[id]`, `/library`, `/watchlist`, `/history`, `/`).
- Enforced automatic timestamp derivation so transitioning to `WATCHED` automatically populates `watchedAt` if previously empty.

### Fixed

- Fixed unauthenticated demo mode fallbacks in tracking actions to allow seamless guest exploration without database errors.
- Secured all tracking actions by deriving `userId` strictly from server session (`auth()`), rejecting client-supplied user parameters.

---

## [0.3.0] - 2026-10-12

### Added

- **External Metadata Providers**: TMDB REST client and AniList GraphQL client with token bucket rate-limiting (35 req/10s for TMDB, 80 req/60s for AniList) and retry backoff.
- **Normalized Metadata Translator & Cache Layer**: Two-tier memory cache (`MetadataCache`) normalizing external catalogs into internal `MediaResult` models.
- **Global Multi-Source Search UI**: Debounced (300ms) search input (`SearchView`) with filter chips, keyboard shortcuts (`/`, `Ctrl+K`), and instant shelf memory badges (`[Watched • 9/10]`).
- **Title Detail View**: Dynamic `/title/[id]` page with responsive hero backdrop (`TitleHero`), formatted synopsis, cast preview (`CastPreview`), and metadata overview panel (`MetadataPanel`).
- **Season & Episode Breakdown**: Interactive season selector (`SeasonSelector`), episode checklist (`EpisodeRow`), next-up indicator, and "Continue S{x} E{y}" action.
- **Episode Progress Mutations**: `toggleEpisodeProgressAction` and `batchSeasonProgressAction` with database transactions and audit logging.

### Changed

- Migrated client-side recent searches store to React 19 `useSyncExternalStore` for zero SSR hydration mismatches.

---

## [0.2.0] - 2026-10-11

### Added

- **Personal Library UI**: Responsive media grid (`MediaGrid`) and media card (`MediaCard`) declaring fixed 2:3 aspect ratios, status badges, and hover state transitions.
- **Multi-Dimensional Filters**: Header filter controls for media types (`ALL`, `MOVIE`, `TV`, `ANIME`) and watch statuses (`WATCHING`, `WATCHED`, `PLAN_TO_WATCH`, `ON_HOLD`, `DROPPED`).
- **Deterministic Sorting Engine**: Library sort selector supporting `DATE_ADDED`, `TITLE`, `RATING`, and `RELEASE_YEAR` in ascending and descending directions.
- **Context-Aware Empty States**: Zero-state screens with single-click filter reset actions.
- **Seeded Demo Catalog**: Expanded 28-title database seed fixture for movies, television series, and anime.

---

## [0.1.0] - 2026-10-10

### Added

- **Project Foundation**: Next.js 16 (App Router), React 19, TypeScript, and Tailwind CSS.
- **Quality Tooling**: ESLint 9, Prettier, Husky git hooks, Commitlint, and GitHub Actions CI.
- **Database Architecture**: PostgreSQL schema managed via Prisma ORM (`User`, `Title`, `Season`, `Episode`, `UserTitle`, `UserEpisode`, `WatchHistory`).
- **Single-Owner Authentication**: Auth.js credentials provider with bcrypt password hashing and middleware route protection.
- **Glassmorphic Layout Shell**: Calm, obsidian-dark/light theme tokens, responsive navigation bar, and accessible layout containers.
