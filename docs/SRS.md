# AkShelf Software Requirements Specification

**Product version covered:** 1.1 (current code) and 2.0 (planned)
**Status:** Draft for owner approval
**Date:** 30 December 2026
**Companion:** [ROADMAP.md](ROADMAP.md) schedules every requirement below by week and day.

---

## 1. Introduction

### 1.1 Purpose

This document states what AkShelf does today, what version 2.0 adds, and how to tell when each part is finished. It is the reference for building and testing. If code and this document disagree, one of them has a bug.

### 1.2 Product scope

AkShelf is a private web app in which one person tracks the movies, TV shows and anime they watch. Its core promise is a fast, reliable answer to "Did I watch this?".

Version 2.0 keeps that promise and adds four things: knowing **what is out next**, choosing **what to watch tonight**, seeing **what your watching looks like over time**, and keeping the account **hard to break into**.

### 1.3 Definitions

| Term      | Meaning                                                               |
| :-------- | :-------------------------------------------------------------------- |
| Owner     | The only user. Every tracked record belongs to this account.          |
| Shelf     | All titles the owner tracks, in any status.                           |
| Title     | A movie, TV show or anime, identified by provider and provider id.    |
| Status    | `WATCHED`, `WATCHING`, `PLAN_TO_WATCH`, `ON_HOLD` or `DROPPED`.       |
| Provider  | TMDB (movies and TV) or AniList (anime).                              |
| Data API  | Supabase's public REST and GraphQL endpoint. AkShelf does not use it. |
| RLS       | PostgreSQL row level security.                                        |
| Demo data | Sample titles for development. The app itself never shows them.       |

### 1.4 How requirements are written

Each requirement has an id, a priority and a testable statement. **Must** blocks the release, **Should** is expected but can slip one release, **Could** is optional.

---

## 2. Overall description

### 2.1 User

One owner on a phone, tablet or desktop. There is no registration, no second role and no public page.

### 2.2 Operating environment

| Part     | Choice                                                                          |
| :------- | :------------------------------------------------------------------------------ |
| App      | Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4   |
| Database | PostgreSQL on Supabase through Prisma 7                                         |
| Sign-in  | Auth.js 5, email and password, encrypted cookie checked against `auth_sessions` |
| Hosting  | Render web service. Vercel and Railway also work                                |
| Browsers | Current Chrome, Edge, Safari and Firefox, from 360px wide                       |

### 2.3 Constraints

- **C-1** Single owner. Features that need other users are out of scope (section 9).
- **C-2** Provider keys stay on the server. The browser talks only to AkShelf.
- **C-3** The shelf stays usable when TMDB or AniList is down.
- **C-4** Every new table ships with RLS in the same migration. A test enforces this.
- **C-5** Schema changes go through `prisma migrate`, never `prisma db push`.
- **C-6** TMDB and JustWatch attribution is shown wherever their data appears.

---

## 3. Current functions (version 1.1)

These exist and are covered by automated tests.

| Id    | Function                                                                                            |
| :---- | :-------------------------------------------------------------------------------------------------- |
| FR-01 | Sign in, sign out and change password. All pages except sign-in require a session.                  |
| FR-02 | Search TMDB and AniList together. Titles on the shelf show their status and rating at once.         |
| FR-03 | Quick find (`Ctrl K` / `⌘ K`) searches titles and runs commands from any page.                      |
| FR-04 | Title page with artwork, synopsis, seasons and episodes.                                            |
| FR-05 | Set or remove a status, with undo.                                                                  |
| FR-06 | Rate from 1 to 10 in decimals.                                                                      |
| FR-07 | Track single episodes, a season or a whole series. Completing the last episode completes the title. |
| FR-08 | Home: continue watching, recently watched, totals, format chart, average rating.                    |
| FR-09 | Library with type and status filters and sorting. The filters are part of the link.                 |
| FR-10 | Watchlist and chronological history.                                                                |
| FR-11 | Export to JSON and CSV, verify and restore a backup.                                                |
| FR-12 | Light, dark and system theme, reduced motion, reduced transparency.                                 |

---

## 4. New functions (version 2.0)

### 4.1 Release calendar

_Know when the next episode of something you are watching comes out._

| Id    | Priority | Requirement                                                                                                           |
| :---- | :------: | :-------------------------------------------------------------------------------------------------------------------- |
| CAL-1 |   Must   | `/calendar` lists upcoming episodes and movie releases for titles that are Watching or Plan to Watch, grouped by day. |
| CAL-2 |   Must   | Times are shown in the owner's time zone. When a provider gives only a date, no time is invented.                     |
| CAL-3 |   Must   | Home shows an "Out now" strip: episodes that have aired since the last watched one.                                   |
| CAL-4 |   Must   | Release data is refreshed once a day by a scheduled job, not on page load.                                            |
| CAL-5 |  Should  | A title returns to Watching when a new season airs for a series marked Watched, after the owner confirms.             |
| CAL-6 |  Could   | A private calendar feed (`.ics`) with a secret, revocable link.                                                       |

**Done when** a series with a known next episode appears on the right day, and the page renders from stored data with both providers unreachable.

### 4.2 Insights and Year in Review

_See your watching as a whole, not only as a list._

| Id    | Priority | Requirement                                                                                                     |
| :---- | :------: | :-------------------------------------------------------------------------------------------------------------- |
| INS-1 |   Must   | `/insights` shows hours watched, episodes, films, and current and longest streak for a chosen year or all time. |
| INS-2 |   Must   | A calendar heatmap shows activity per day. Each day opens the matching history.                                 |
| INS-3 |   Must   | Charts for genre share, rating distribution, and films versus episodes per month.                               |
| INS-4 |   Must   | Every chart has a text or table equivalent, and never relies on colour alone.                                   |
| INS-5 |  Should  | Year in Review: a full-screen animated story of the year, with reduced motion respected.                        |
| INS-6 |  Could   | Save any Year in Review slide as an image. Nothing is uploaded.                                                 |

**Done when** the totals match a hand count on a fixture shelf, and unknown runtimes are reported as unknown instead of counted as zero.

### 4.3 Tonight picker

_Go from "nothing to watch" to pressing play in under 20 seconds._

| Id    | Priority | Requirement                                                                                          |
| :---- | :------: | :--------------------------------------------------------------------------------------------------- |
| TON-1 |   Must   | The owner chooses available time, format and genre, and gets three suggestions from their own shelf. |
| TON-2 |   Must   | Each suggestion says why it was picked, such as "42 min, next up in a series you rated 9".           |
| TON-3 |   Must   | "Not tonight" replaces one suggestion and does not repeat it that day.                               |
| TON-4 |  Should  | Scoring is a plain, documented formula. No external AI service is involved.                          |
| TON-5 |  Could   | A shuffle animation reveals the picks.                                                               |

**Done when** the same inputs on the same day give the same picks, and none is longer than the chosen time.

### 4.4 Custom lists

| Id    | Priority | Requirement                                                                   |
| :---- | :------: | :---------------------------------------------------------------------------- |
| LST-1 |   Must   | Create, rename, reorder and delete lists. A title can be on many lists.       |
| LST-2 |   Must   | Reorder titles by dragging, and with the keyboard.                            |
| LST-3 |  Should  | Automatic lists from a saved library filter, such as "Anime rated 9 or more". |
| LST-4 |   Must   | Lists are part of the JSON backup and restore.                                |

### 4.5 Notes, tags and rewatches

| Id    | Priority | Requirement                                                                                     |
| :---- | :------: | :---------------------------------------------------------------------------------------------- |
| NOT-1 |   Must   | A private note per title, up to 5,000 characters, saved automatically.                          |
| NOT-2 |   Must   | Free tags on a title. The library can filter by tag.                                            |
| NOT-3 |   Must   | Log a rewatch with its own date and optional rating. The first watch date is never overwritten. |
| NOT-4 |  Should  | Quick find also searches notes and tags.                                                        |

**Done when** a note containing HTML or a script is shown as plain text, and no text is lost without a word: not when the page is closed, the server fails, the session ends, two tabs write at once, or the title is removed.

### 4.6 Import

_Bring your history with you._

| Id    | Priority | Requirement                                                                                              |
| :---- | :------: | :------------------------------------------------------------------------------------------------------- |
| IMP-1 |   Must   | Import Letterboxd CSV, IMDb CSV and MyAnimeList XML exports.                                             |
| IMP-2 |   Must   | Show a preview before anything is written: matched, uncertain, not found, already on shelf.              |
| IMP-3 |   Must   | The owner resolves uncertain matches. Existing ratings and dates win unless the owner chooses otherwise. |
| IMP-4 |   Must   | An import can be undone as a whole for 24 hours.                                                         |
| IMP-5 |   Must   | Files over 5 MB or 10,000 rows are refused. XML external entities are never resolved.                    |

**Done when** importing the same file twice changes nothing the second time.

### 4.7 Where to watch and watch order

| Id    | Priority | Requirement                                                                                 |
| :---- | :------: | :------------------------------------------------------------------------------------------ |
| WTW-1 |  Should  | The title page lists streaming services for the owner's region, with JustWatch attribution. |
| WTW-2 |  Should  | The owner marks the services they subscribe to. The Tonight picker can prefer them.         |
| WTW-3 |  Could   | A franchise section shows prequels, sequels and films in order, with what has been watched. |

### 4.8 Installable app and notifications

| Id    | Priority | Requirement                                                                                |
| :---- | :------: | :----------------------------------------------------------------------------------------- |
| PWA-1 |   Must   | AkShelf can be installed on phone and desktop with its own icon and splash screen.         |
| PWA-2 |   Must   | Library, watchlist and calendar open offline from the last synced copy, marked as offline. |
| PWA-3 |  Should  | Episodes ticked offline are sent when the connection returns, exactly once.                |
| PWA-4 |  Should  | Optional push notification when a tracked episode airs. Off by default, with quiet hours.  |
| PWA-5 |   Must   | Signing out deletes the offline copy.                                                      |

### 4.9 Automatic backups

| Id    | Priority | Requirement                                                                       |
| :---- | :------: | :-------------------------------------------------------------------------------- |
| BAK-1 |  Should  | A weekly encrypted backup to private storage. The last eight are kept.            |
| BAK-2 |  Should  | Settings shows when the last backup ran and warns when it is older than ten days. |

---

## 5. Security requirements

### 5.1 The Supabase warning

Supabase serves every table in the `public` schema over its Data API. Prisma creates tables without RLS, so anyone with the project's `anon` key could read and change all seven AkShelf tables, including `users.password_hash`. This was reproduced on a test database, and so was the fix.

| Id     | Requirement                                                                         | State |
| :----- | :---------------------------------------------------------------------------------- | :---- |
| SEC-01 | RLS on every table, no privileges for `anon` and `authenticated`.                   | Done  |
| SEC-02 | A test fails when a new table lacks RLS. `deploy:check` verifies the live database. | Done  |

### 5.2 Everything else

| Id     | Requirement                                                                                           | State              |
| :----- | :---------------------------------------------------------------------------------------------------- | :----------------- |
| SEC-03 | At most 5 failed sign-ins per client in 15 minutes, on every sign-in endpoint.                        | Done               |
| SEC-04 | Search, export, restore and backup checks require a session.                                          | Done               |
| SEC-05 | Public responses never contain database errors, paths or secrets.                                     | Done               |
| SEC-06 | CSV exports cannot run formulas in a spreadsheet.                                                     | Done               |
| SEC-07 | The production content policy allows no `eval` and no third-party connections.                        | Done               |
| SEC-08 | Sign-in throttling is shared by all server instances, and covers the current password in Settings.    | Done               |
| SEC-09 | Changing the password signs out every other device, and copies of this browser's cookie.              | Done               |
| SEC-10 | Optional two-factor sign-in with an authenticator app, plus ten single-use recovery codes.            | Done               |
| SEC-11 | Settings lists active sessions, with sign-out for each, and a log of security events.                 | Done               |
| SEC-12 | Scripts run only with a per-request nonce, which removes `unsafe-inline`.                             | Done               |
| SEC-13 | Tracking actions reject requests without a session, and the app never shows demo data as the owner's. | Done               |
| SEC-14 | No known high or critical advisory in installed packages. CI fails when one appears.                  | Done               |
| SEC-15 | Two-factor secrets and backups are encrypted with a key that is not in the database.                  | Week 7 for backups |
| SEC-16 | Scheduled job endpoints require a secret and compare it in constant time.                             | Done               |
| SEC-17 | A session that is unknown or was ended is signed out, on pages, changes and the API.                  | Done               |
| SEC-18 | A visitor who is not signed in cannot make the server run out of memory with one request.             | Done               |
| SEC-19 | Every known way to break in has a test (Architecture, "Break-in attempts").                           | Done               |
| SEC-20 | The calendar link is a random secret of 256 bits, saved only as a hash, and can be ended at any time. | Done               |

---

## 6. Data model changes

All new tables carry `user_id` with cascade delete, and RLS.

| Table                 | Purpose                | Main columns                                                                              |
| :-------------------- | :--------------------- | :---------------------------------------------------------------------------------------- |
| `auth_sessions`       | SEC-09, SEC-11, SEC-17 | `id`, `created_at`, `last_seen_at`, `device`, `revoked_at`                                |
| `login_attempts`      | SEC-08                 | `client_hash`, `failed_count`, `window_started_at` (no `user_id`: attempts are anonymous) |
| `security_events`     | SEC-11                 | `type`, `device`, `client_hash`, `occurred_at`                                            |
| `two_factor`          | SEC-10                 | `secret_encrypted`, `enabled_at`, `last_used_step`, `recovery_code_hashes`                |
| `releases`            | CAL-1 to CAL-4         | `title_id`, `season`, `episode`, `airs_on`, `airs_at` (nullable) (no `user_id`)           |
| `calendar_links`      | CAL-6, SEC-20          | `token_hash`, `created_at`, `last_read_at`                                                |
| `watches`             | NOT-3                  | `title_id`, `watched_at` (nullable), `rating`, `is_rewatch`                               |
| `tags`, `title_tags`  | NOT-2                  | `name`, `color`; `title_id`, `tag_id`                                                     |
| `lists`, `list_items` | LST-1 to LST-4         | `name`, `position`, `filter` (JSON, automatic lists); `title_id`, `position`              |
| `import_batches`      | IMP-4                  | `source`, `created_at`, `undone_at`, `changes` (JSON)                                     |
| `push_subscriptions`  | PWA-4                  | `endpoint`, `keys`, `created_at`                                                          |

New columns: `user_titles.note`, `user_titles.skipped_season`, `titles.releases_checked_at`, `titles.runtime`, `titles.is_film`, `titles.collection_id`, `users.time_zone`, `users.region`, `users.streaming_services`.

The JSON backup format moved from version `1.0.0` to `2.0.0` with the notes, tags and rewatches. Version 1 backups must still restore.

---

## 7. External interfaces

| Interface       | Used for                                                               | If it fails                             |
| :-------------- | :--------------------------------------------------------------------- | :-------------------------------------- |
| TMDB            | Search, details, next episode, collections, watch providers            | Stored data is shown                    |
| AniList GraphQL | Search, details, next airing episode, relations, MyAnimeList id lookup | Stored data is shown                    |
| Web Push        | PWA-4                                                                  | Notification is skipped, never repeated |
| Scheduler       | Daily release refresh, weekly backup                                   | Next run catches up                     |

---

## 8. Quality requirements

### 8.1 Performance

| Id    | Requirement                                                                                  |
| :---- | :------------------------------------------------------------------------------------------- |
| PER-1 | Largest Contentful Paint under 2.5 s and layout shift under 0.1 on a mid-range phone on 4G.  |
| PER-2 | Library, calendar and insights respond in under 500 ms with 2,000 titles.                    |
| PER-3 | Animation holds 60 frames per second and uses only transform, opacity, filter and clip-path. |

### 8.2 Interface and motion

| Id   | Requirement                                                                                                      |
| :--- | :--------------------------------------------------------------------------------------------------------------- |
| UX-1 | Marking a title as watched takes at most two clicks after finding it.                                            |
| UX-2 | Motion explains a change: a poster travels to its page, cards glide to their new place, numbers roll to a total. |
| UX-3 | Content never waits for an animation, and nothing is hidden when JavaScript is slow.                             |
| UX-4 | With reduced motion, all looping and decorative animation stops and every function still works.                  |
| UX-5 | No horizontal scrolling of the page from 360px up. Touch targets are at least 44px.                              |

### 8.3 Accessibility

WCAG 2.2 level AA: full keyboard use, visible focus, 4.5:1 text contrast in both themes, and announced status changes.

### 8.4 Reliability and maintainability

| Id    | Requirement                                                                               |
| :---- | :---------------------------------------------------------------------------------------- |
| REL-1 | No action loses tracking data. Destructive actions can be undone or need confirmation.    |
| REL-2 | Type check, lint, format, unit tests, end-to-end tests and build pass before every merge. |
| REL-3 | Each new function has unit tests for its rules and one end-to-end test for its main path. |

---

## 9. Out of scope

Registration and multiple users, public profiles and social features, streaming or download links, community ratings, native apps, and AI recommendations. These follow the original [project brief](PROJECT_BRIEF.md).

---

## 10. Traceability

| Requirements                                   | Roadmap |
| :--------------------------------------------- | :------ |
| SEC-01, SEC-12 to SEC-14                       | Week 1  |
| SEC-08 to SEC-11, SEC-15, SEC-17 to SEC-19     | Week 2  |
| NOT-1 to NOT-4                                 | Week 3  |
| CAL-1 to CAL-6, SEC-16, SEC-20                 | Week 4  |
| INS-1 to INS-6                                 | Week 5  |
| TON-1 to TON-5, LST-1 to LST-4, WTW-1 to WTW-3 | Week 6  |
| IMP-1 to IMP-5, BAK-1, BAK-2, SEC-15           | Week 7  |
| PWA-1 to PWA-5, all of section 8               | Week 8  |

---

## 11. Decisions for the owner

The plan uses the default in each row until you say otherwise.

| Question                                              | Default                                                          |
| :---------------------------------------------------- | :--------------------------------------------------------------- |
| Which import source matters most?                     | Letterboxd, then IMDb, then MyAnimeList                          |
| Which region for "Where to watch"?                    | Asked once in Settings. The section stays hidden until it is set |
| Are push notifications worth it?                      | Yes, but they are the first thing cut if week 8 runs late        |
| Keep the demo titles for visitors without a database? | No. They exist only in the development seed (`npm run db:seed`)  |
