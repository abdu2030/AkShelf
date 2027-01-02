# AkShelf System Architecture & Technical Specification 🏛️

**Application**: AkShelf (Personal Watch Tracker)  
**Edition**: v1.4.0 / January 2027  
**License**: MIT

---

## 1. High-Level Architectural Vision

AkShelf is designed from first principles as a **private, single-user personal entertainment notebook**. Unlike social cataloging platforms (Letterboxd, Trakt, MyAnimeList), AkShelf prioritizes:

1. **Instant Memory**: Answering _"Did I watch this?"_ and _"What episode am I on?"_ in $< 1$ second.
2. **Separation of Concerns**: External media metadata (synopses, posters, episode names) is fetched from TMDB and AniList, while personal tracking state (status, float ratings, watch timestamps, episode progress) is stored strictly in a private PostgreSQL database.
3. **Frictionless Capture**: Zero mandatory text reviews; marking a movie watched or logging an episode takes 1 click.
4. **Data Ownership**: One-click offline export (JSON / CSV) ensuring complete user sovereignty over personal watch logs.

```
                           [Client Web Browser]
                                     │
                    HTTPS / TLS 1.3  │  (HSTS, CSP, X-Frame-Options)
                                     ▼
                        [Render web service]
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
       [Next.js App Router]                    [Route Handlers / API]
     (RSC, Layouts, Skeletons)               (/api/health, /api/export)
                 │                                       │
                 ├───────────────────┬───────────────────┤
                 ▼                   ▼                   ▼
        [Server Actions]      [Auth.js v5]      [Metadata Services]
      (Tracking, Progress)  (Checked session)   (TMDB v4, AniList)
                 │                                       │
                 └───────────────────┬───────────────────┘
                                     ▼
                            [Prisma ORM Client]
                                     │
           Transaction Pooler        │  Port 6543 (pgbouncer=true, encrypted)
                                     ▼
                        [Supabase PostgreSQL DB]
                         (Personal Watch Records)
```

---

## 2. Directory Structure & Modular Decomposition

The project follows the standard Next.js App Router conventions with strong domain boundaries:

```
AkShelf/
├── .github/workflows/          # CI/CD automated test workflows
├── docs/                       # Architectural specs, reviews, and operational manuals
├── e2e/                        # Playwright end-to-end browser & cross-device smoke suites
├── prisma/                     # Database schema definition and versioned migrations
├── prisma.config.ts            # Settings for Prisma commands (the app uses src/lib/db/connection.ts)
├── public/                     # Static media and favicons
├── scripts/                    # Operational tooling (deploy:check, db:clean, db:export)
└── src/
    ├── proxy.ts                # Redirects signed-out visitors to /login before a page renders
    ├── actions/                # Server Actions (auth, tracking, episodes, history, export)
    ├── app/                    # Next.js App Router pages, layouts, and route handlers
    │   ├── api/                # Health check, search proxy, and backup export endpoints
    │   ├── calendar/           # What comes out, day by day
    │   ├── history/            # Chronological viewing timeline
    │   ├── insights/           # Hours, films, episodes and streaks, for a year or all time
    │   ├── library/            # Filterable and sortable personal collection
    │   ├── login/              # Owner authentication form
    │   ├── search/             # Global metadata search with instant library status badges
    │   ├── settings/           # Theme preferences and data safety download controls
    │   └── title/[id]/         # Title detail view with season selector and episode checklist
    ├── components/             # Reusable UI component library (glassmorphism design system)
    │   ├── calendar/           # List and month view of releases, and telling the server the time zone
    │   ├── dashboard/          # What is out now, Continue Watching shelf, stat tiles, recently watched
    │   ├── history/            # Activity rows and day-grouped timeline
    │   ├── insights/           # Cards with the numbers, the switch between years, the heatmap, the charts and the Year in Review
    │   ├── layout/             # App shell, navigation, ambient backdrop, theme preferences
    │   ├── library/            # Media card grid, filter chips, and sorting controls
    │   ├── search/             # Debounced search bar, filter tabs, and result cards
    │   ├── title/              # Title hero, status selector, decimal rating, episode checklist
    │   └── ui/                 # Atomic design tokens (button, chip, dialog, toast, empty-state)
    └── lib/                    # Domain logic and infrastructure clients
        ├── anilist/            # GraphQL queries and client with rate limiting
        ├── auth/               # Auth.js configuration, credentials provider, password hashing
        ├── db/                 # Prisma client instance and health checking utilities
        ├── export/             # JSON backup generator, RFC 4180 CSV serializer, restore engine
        ├── history/            # Watch history feed generator and action sentence formatting
        ├── insights/           # Hours, films, episodes and streaks of a year or of all time
        ├── metadata/           # Provider normalization, TMDB/AniList translators, memory cache
        ├── notes/              # Autosave of notes in the browser, and saving them in the database
        ├── progress/           # Series episode math and next-up continuation algorithms
        ├── releases/           # Saving when episodes and films come out, the daily refresh, the calendar, and what is out now
        ├── security/           # Sanitization routines and credential redaction
        ├── tags/               # Rules for tag names, suggestions, and saving tags in the database
        ├── tmdb/               # TMDB REST client with token bucket rate-limiting
        ├── utils/              # Sorting, class merging (cn), formatting, and date helpers
        └── watches/            # Rules for watch dates, and saving rewatches in the database
```

---

## 3. Relational Schema & Data Model

The PostgreSQL database is managed via Prisma ORM (`prisma/schema.prisma`):

| Model               | Table Name        | Purpose & Cardinality                                                                                                                                                                                                                                           |
| :------------------ | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`User`**          | `users`           | Single owner identity record with email, hashed credentials, and timestamps.                                                                                                                                                                                    |
| **`Title`**         | `titles`          | Normalized external media metadata (movies, TV, anime) keyed by unique `[externalSource, externalId]`. `runtime` has the minutes of a film, or of every episode of an anime. `is_film` says whether an anime is a film. Both are empty as long as nobody knows. |
| **`Season`**        | `seasons`         | TV and anime season groupings keyed by `[titleId, seasonNumber]`.                                                                                                                                                                                               |
| **`Episode`**       | `episodes`        | Granular episode metadata keyed by `[seasonId, episodeNumber]`.                                                                                                                                                                                                 |
| **`Release`**       | `releases`        | The day an episode or film comes out, for the release calendar. `airs_at` has the time if the provider knows it, and is empty otherwise. Keyed by `[titleId, season, episode]`; a film has season 0 and episode 0.                                              |
| **`UserTitle`**     | `user_titles`     | Core tracking state: user status (`WATCHED`, `WATCHING`, `PLAN_TO_WATCH`, `ON_HOLD`, `DROPPED`), decimal float rating (`1.0–10.0`), watch dates, and a private note. Unique on `[userId, titleId]`.                                                             |
| **`Watch`**         | `watches`         | One row per time a title was watched, with an optional date and rating. Every watched title has exactly one first watch, see below. The others are rewatches.                                                                                                   |
| **`Tag`**           | `tags`            | Personal labels with an optional colour. Names are unique per user, also when only the case differs.                                                                                                                                                            |
| **`TitleTag`**      | `title_tags`      | Which shelf entry has which tag.                                                                                                                                                                                                                                |
| **`UserEpisode`**   | `user_episodes`   | Episode-level completion progress and watch timestamps. Unique on `[userId, episodeId]`.                                                                                                                                                                        |
| **`WatchHistory`**  | `watch_history`   | Append-only chronological audit trail of all status transitions, ratings, and episode completions.                                                                                                                                                              |
| **`AuthSession`**   | `auth_sessions`   | One row per sign-in, with the device and when it was last seen. A cookie works only while its row exists and is not revoked.                                                                                                                                    |
| **`LoginAttempt`**  | `login_attempts`  | Wrong passwords per visitor, per signed-in device in Settings, and overall. Addresses are only stored as a keyed hash.                                                                                                                                          |
| **`SecurityEvent`** | `security_events` | Log of sign-ins, refused attempts and changes to the account's protection. Holds a short device name and a keyed hash of the address.                                                                                                                           |
| **`TwoFactor`**     | `two_factor`      | Encrypted authenticator secret and hashed recovery codes, one per user. `last_used_step` is set once an app is connected, `enabled_at` once signing in needs a code.                                                                                            |

### Statistics

`readActivity` (`src/lib/insights/activity.ts`) counts what was watched on which day, and `computeStatistics` adds a year or all time up. The rules:

- A film counts once if it is marked as watched or has a watch date, and again for every rewatch. An anime film is a film.
- An episode counts if it is ticked, also if its title is no longer on the shelf. Rewatching a series counts its ticked episodes again, except for those that came out later.
- A film or an episode of unknown length is counted, but adds no minutes. The result says how many there are, so nothing is guessed and nothing is silently zero.
- What has no date only counts for all time. A series that is marked as watched without a ticked episode counts nowhere, because nobody knows how much of it was watched. The result names both.
- A streak is a number of days in a row on which something was watched. It is not over while yesterday belongs to it. In the numbers of a year, it ends with that year.

The database adds up by day, which keeps a shelf of 2,000 titles and 38,000 episodes at about 0.2 seconds. It may not know a time zone by the name that the browser gives it, so `offsetsOf` tells it when the clocks of the owner changed.

`/insights` gets the numbers of every year at once, so another year is there without asking the server. The year is in the address. `RollingNumber` rolls from the old number to the new one in CSS, and a screen reader reads only the final number.

The heatmap is a table with a row for each weekday and a column for each week, and every day has its date and its counts as its name. A day leads to `/history?day=2026-12-31`, which lists what was watched then, not what was logged then. `withViewings` holds the rules above as SQL for both, so the list always agrees with its square. The steps of the squares differ in size as well as in colour, and are the same in every year.

The charts are plain HTML and CSS (`charts.tsx`). Every bar has its number beside it, and every chart has a table that a screen reader always finds, while the chart is hidden from it. Films and episodes have two scales in two charts, never two scales in one. A chart with one series has one colour, and the two colours of films and episodes can be told apart with every kind of colour blindness, in both themes. TMDB and AniList name genres differently, so `nameGenres` takes "Sci-Fi & Fantasy" apart and gives each genre one name. A genre counts titles that were watched. For all time, ratings count every rated title, so that the average is the one on Home.

The Year in Review (`/insights/2026`) is made on the server. `readReview` turns the same numbers, and the titles of that year, into a list of slides. A slide is only there if there is something to say. `tellSlide` holds every sentence, for the eye and for a screen reader.

`Story` is a row that scrolls and snaps into place, so the browser does the swiping, also before React is there. Keys, buttons and the timer scroll the same row. The timer is the CSS animation of the bar at the top: it stands still while the page is in the background, and with reduced motion there is none. Slides out of view are `inert`. A slide gets `data-in` when it comes into view, which plays its entrance. Without it, everything is simply there. The styles are in `story.css`, which only this page loads.

`slide-image.ts` makes the image of a slide in the browser, and `draw-slide.ts` draws it on a canvas with the same words, colours and numbers as the page. Both are loaded when somebody saves a slide. Posters come from TMDB and AniList under another address than on the page (`?save=1`), because a browser does not let a canvas use the copy that it fetched without asking for permission. A poster that does not come within eight seconds is replaced by the name of the title.

A year with up to four titles (`FEW`) has one slide with all of them, instead of several that would show the same ones again and again.

`shelf.db.test.ts` compares the numbers with a shelf that was counted by hand, in a real PostgreSQL. It runs when `TEST_DATABASE_URL` is set, as in the checks on GitHub. Never set it to the database of your shelf.

### Release dates

A job refreshes `releases` in batches of five titles (`src/lib/releases/refresh.ts`). Every answer says where the next batch starts, so a title that fails does not hold up the others, and the next run tries it again. Titles that are being watched, or that have a date still to come, are checked every day. The rest of the watchlist, and series that are finished, are checked once a week. Pages only read what was saved.

TMDB is asked for the season that airs and, once the next one is announced, for that one too. Saved dates of earlier seasons stay, so the history of a series grows. AniList has no airing times of older anime. They get their first and their last day, so that "Out now" knows how many episodes are out.

The same answers say how long films and episodes are. For watched episodes without a length, the job also asks for their season, at most 20 seasons of a series at a time. What the catalogue does not know is asked for again once a week, or every day if it was watched within the last week. A title also gets its length when its page is opened.

AniList allows 30 requests a minute, and the job leaves ten of them free. Of the 35 requests to TMDB in ten seconds it leaves 15 free. So searching stays quick while it runs.

`/calendar` sorts the saved dates into days on the server (`src/lib/releases/calendar.ts`). A release with a time belongs to the day on which the owner's clock shows it, so an episode at 1:30 at night in Tokyo is on the evening before in Addis Ababa. A date without a time is that day everywhere, and no time is shown. Only the browser knows the time zone: `TimeZoneSync` saves it in `users.time_zone` when it differs from what the page was made for, and the page is made again. Until the first visit it is UTC, which the page says.

Both views get everything from the start of this month on, so turning a page in the month view asks nothing from the server. The view and the chosen day are in the address (`?view=month&day=2027-02-10`), so the way back from a title leads to the same day. A page that stays open overnight asks for the new day itself (`TimeZoneSync`). The month is an ARIA grid in which only the chosen day is in the tab order; `src/lib/releases/month.ts` says where a key leads. Until the owner chooses a day, it is today, also when the time zone changes what today is.

"Out now" on Home (`src/lib/releases/out-now.ts`) has every series that is being watched and has episodes out after the last watched one. Where the owner is follows from what they did last: tick an episode, or finish the whole series. Who finished it has seen all that was out on that day, also what they did not tick. The saved dates may not reach back to the first season, so they give the newest episode that is out, and everything between the two follows from the lengths of the seasons. An episode that was skipped earlier does not count as new. If the length of a season is not known, no number is shown. Home also opens when this cannot be read.

"Back with new episodes" (`src/lib/releases/new-seasons.ts`) has the finished series with episodes that came out after the owner was done with them and are not ticked. When that was is the latest of the watch date, the day on which the title was added, and the last "Watched" in the history: the watch date alone stays the same when a series is finished again. Nothing changes until the owner chooses. Resume is the same change of status as on the page of the title. Skip saves the season in `user_titles.skipped_season`, and the next one is offered again. A backup does not contain it.

A calendar app cannot sign in, so `/api/calendar/<secret>.ics` is protected by its address alone. Settings shows the secret once, and only its hash is saved in `calendar_links`. There is one link for each owner: a new one ends the old one. It shows what comes out for the titles that are being watched or planned, 60 days back, and nothing else of the shelf. `src/lib/releases/calendar-file.ts` writes the file (RFC 5545). If the database is away the answer is 503 and not 404, because some apps would throw the calendar away.

### The first watch

`user_titles.watched_at` is the date of the first watch, and the only place where the app sets it. The database trigger `sync_first_watch` (migration `20261231180000_notes_tags_watches`) copies it into `watches`: the first watch exists while the title is watched or has a date, and always has the same date. A unique index allows only one per title. The app writes nothing but rewatches (`is_rewatch`), and the trigger never touches those. This way the many actions that set a date, a restore, and an older version of the app that is still running cannot leave the two out of step.

Watches, tags and the note belong to the shelf entry and are deleted with it. Code that changes an entry must therefore update it, never delete and add it again.

---

## 4. State Transitions & Mutation Lifecycle

Every mutation in AkShelf executes through type-safe Next.js Server Actions:

```
[User Action] (e.g. Rate 8.7 or Check Episode)
      │
      ▼
[Optimistic Client Update] ──> Instant UI update with zero perceived latency
      │
      ▼
[Server Action Call] (e.g. updateTitleRatingAction)
      │
      ├─► 1. Verify session token (derive userId strictly from server session)
      ├─► 2. Validate input schema using Zod
      ├─► 3. Execute database mutation (Prisma update + WatchHistory audit entry)
      ├─► 4. Revalidate Next.js cache paths (/library, /title/[id], /history, /)
      ▼
[Success Confirmation] ──> Show 6-second floating Toast with Undo rollback
```

### Notes

A note saves itself while it is written, so it does not use an action: an action renders the page again after every pause in typing, and is cancelled when the page closes. `src/lib/notes/note-saver.ts` sends the text to `PUT /api/notes` one second after the last key, and at once when the field or the page is left (`keepalive`). It lives outside React, so it also continues when another page is opened. A text that has not arrived is tried again, and is kept in `sessionStorage` for the next page of the tab.

Each request names the texts it may replace. If the note says something else, another tab or device changed it, and the owner chooses. Requests are also kept in an order in which an old one that arrives late cannot replace a newer one. `note-saver.test.ts` plays hundreds of random rounds of typing, slow answers and lost connections, in which "Saved" must always be true.

Saving a note does not touch `user_titles.updated_at`, because the library sorts by it. Removing a title that has a note, tags or rewatches is refused until the request says that they go too (`discardExtras`). The refusal lists them, because the page may not know what another device added.

### Tags

A tag belongs to the user, not to a title, so its colour is the same everywhere. The database finds it by its name without regard to upper and lower case. Adding is a single SQL statement: two tabs that add the same new tag at once end up with one. A tag that is on no title any more is not listed, but stays in `tags`, and has its colour back when it is added again.

`src/lib/tags/tag.ts` has the rules that the browser and the server share: how a name is cleaned up, and what a change makes of the list (`applyTagChange`). The field shows a change at once with these rules, replaces the list with the server's answer, and takes the change back if it fails. It does not use a transition for this, because React would then hold back a click on a link until the change is saved.

The library reads its tags in one query (`readLibraryTags`) next to its titles, and filters in the browser. The filter is part of the address, as `tag=<name>`: `tagHref` in `src/lib/library/filters.ts` makes such a link. It has the name, not the id, so that it can be read and typed, and it is compared without regard to upper and lower case. A tag that is on no title any more shows an explanation instead of an empty page. `LibraryControls` shows a changed filter at once (`useOptimistic`), while the cards follow in a transition.

### Watch dates and rewatches

Changing the status or ticking an episode never loses a first watch date. All of these actions go through `keepOldDate` in `src/lib/watches/watch.ts`: a date that is older than a day stays, whatever the page sends. A newer one still follows the change, so that a click by mistake can be undone. Only the date fields change an old date (`updateTitleDatesAction`). They send just the date that was changed, because the other one may be newer than the page, and offer to undo it.

A date field reports half a typed date as empty, and a year digit by digit. What is typed is therefore saved on **Enter** or on leaving the field, and a day that is picked from the calendar at once.

`ViewingTimeline` shows the first watch from `user_titles.watched_at` and the rewatches from `watches`. The browser makes the id of a new rewatch, so a request that is sent twice logs one, and the undo of a removal brings back the same one. A rewatch cannot be before the first watch or in the future. The server allows some hours more than the browser, because it does not know the reader's time zone. Logging one sets neither the status nor the rating of the title.

A date without a time is stored as midnight UTC and is the same day everywhere. Any other date is shown as the day where the reader is, which the server does not know: `LocalDate` starts with the day in UTC and changes once the page runs.

### Undoing a change

The page does not know when an episode was watched, or which status a title had on another device. So each action that ticks or unticks episodes, or marks a film, returns a `change`: the episodes that it unticked with their dates, and the status and dates of the title before and after. Episodes that it ticked all have the time of the change as their date, which no other episode of the title has. **Undo** sends the `change` back to `undoProgressAction`, and `undoProgress` in `src/lib/progress/undo.ts` reverses it in one transaction.

An undo touches nothing else. Episodes that were ticked elsewhere in the meantime stay, and the status only goes back if it is still the one that the change left. A title that the change put on the shelf is taken off again, unless it has been given a note, tags, a rating or a rewatch. Doing it twice has no further effect, so an undo whose answer got lost can be tried again.

### When a catalogue is away

Everything that the owner has saved is in the database, so TMDB and AniList can only add to a page. `src/lib/metadata/outage.ts` says how long a page or a click waits for them: three seconds, and one second while a catalogue is known to be away. The request goes on in the background, and its answer is in the cache for whoever asks next.

- A title on the shelf opens with what is saved and a line that names the catalogue. Only a 404 means that a title does not exist. Everything else means that nobody knows, and the page says that.
- `/api/search` answers with the catalogues that did not (`away`), and waits five seconds at most.
- The release job counts a title whose catalogue is away as failed and keeps its dates.

### Quick find

`/api/search` looks for the text in the names, notes and tags of the shelf and asks TMDB and AniList. `CommandPalette` asks it twice at the same time: with `scope=shelf` it answers from the database alone, so the owner's titles, tags and notes are there at once, and the full answer replaces them when it arrives. What is on the shelf stays on top, so that **Enter** does not suddenly open something else. Neither notes nor tags are ever sent to a catalogue.

`findExcerpt` in `src/lib/utils/excerpt.ts` finds the place in a note without regard to case, accents and line breaks, and cuts out the words around it. The page shows them as plain text.

### Backups

`generateJsonExport` reads everything in one `RepeatableRead` transaction, so the file never has half of a change. `src/lib/export/types.ts` describes the file, and checks it before a restore with the same rules for notes and tags as the rest of the app. What a later version adds has to be optional there, because older files must still restore.

`restoreBackup` only adds and replaces. Rewatches have no id in the file: they are compared by title, day and rating and counted, like the history, so that the same file adds nothing twice. Which tag names are equal is left to the database, as everywhere else.

### Artwork

Pictures do not pass through the server. `src/lib/images/loader.ts` points every `next/image` straight to TMDB or AniList, in the size that fits. The image optimizer of Next.js downloaded and converted each picture first, which took a small server several seconds per poster and started over after every deployment.

---

## 5. Security & Defensive Invariants

1. **Server-Derived Identity**: The client never passes `userId` in any payload. All mutations extract `userId = session.user.id` on the server.
2. **Defensive Headers**: `src/proxy.ts` sends every page a `Content-Security-Policy` with a new nonce, and only scripts carrying it run. Next.js adds the nonce to its own scripts; an inline script of ours must take it from the `x-nonce` request header, as `src/app/layout.tsx` does. The policy limits styles and network calls to the app's own origin and images to the poster hosts (`image.tmdb.org`, `s4.anilist.co` and similar). It is built in `src/lib/security/content-policy.ts`. `Strict-Transport-Security` enforces HTTPS for 2 years.
3. **Secret Redaction**: `sanitizeErrorForClient` suppresses raw database connection strings, passwords, and file paths from ever reaching browser logs.
4. **SQL Injection Immunity**: 100% of database queries execute through Prisma's parameterized engine.
5. **Closed Data API**: Row level security is on for every table and the Supabase `anon` and `authenticated` roles hold no privileges. Prisma connects as the table owner, so the app is unaffected. `src/lib/db/rls-coverage.test.ts` fails when a new model lacks this, and `npm run deploy:check` verifies the live database.
6. **Sign-in Throttling**: 5 failed attempts per client (100 overall) in 15 minutes lock sign-in, on both the form and `/api/auth/callback/credentials`. An IPv6 network (/64) counts as one client. The overall limit does not apply to a network from which the owner has signed in before, so strangers cannot use it to lock the owner out there. Settings allows 5 wrong guesses of the current password per session, so someone at a forgotten device cannot stop the owner from changing the password elsewhere. The counters are rows in `login_attempts` (`src/lib/security/login-throttle.ts`), so all server instances share them. An attempt is counted before the password is compared, and taken back if it was right or if the database failed.
7. **Private by Default**: Search, exports and backup verification require a session, so the deployment cannot be used as an open proxy to the metadata providers. `src/proxy.ts` sends signed-out visitors to `/login` from every other address, including pages added later, and answers a change sent without a session with 401 and a message the page shows. Each server action checks the session again.
8. **Sessions That Can Be Ended**: Signing in adds a row to `auth_sessions`, and the encrypted cookie holds its id. The `jwt` callback in `src/lib/auth/index.ts` looks the row up on every request (`src/lib/auth/session-store.ts`). A cookie whose row is missing, revoked or someone else's is signed out. The answer is reused for 5 seconds, so a click costs one query. If the database cannot answer, the cookie is kept, but `auth()` throws: nothing is shown or saved on a guess. A session ends 90 days after signing in, however often it is used. A password change ends every other session in the same transaction (`replacePassword`). The session that made the change gets a new id and this browser a new cookie (`src/lib/auth/session-cookie.ts`), so a copy of the old cookie is useless too. The same happens when two-factor sign-in is turned on and with "Sign out all others". Signing in and changing the password lock the user's row, so a sign-in with the old password cannot slip through at the same moment.
9. **No Invented Data**: The app never fills a gap with sample titles or a made-up account. If the database cannot be reached, sign-in is refused and pages that need the shelf show `src/app/error.tsx`, never an empty shelf.
10. **Two-Factor Sign-in**: Optional. Settings connects an authenticator app and shows ten recovery codes, which have to be saved before it can be turned on (`src/lib/auth/two-factor.ts`). The secret is encrypted with AES-256-GCM under `ENCRYPTION_KEY`, which is only in the environment. Every code and every recovery code is accepted once, on all server instances together. Wrong codes are limited per owner, whatever the address: 5 in 15 minutes and 20 a day. Recovery codes have 75 random bits and are not part of that limit, so someone who knows the password cannot lock the owner out. Turning it on ends every other session, in one transaction that sign-ins wait for, so nobody stays in with the password alone. Connecting and removing an app and making new recovery codes need the current password again.
11. **Security Log**: `/settings/security` lists the devices that are signed in and what happened to the account (`src/lib/auth/security-log.ts`). A change is written in the same transaction as the change itself (`recordChange`), so neither exists without the other. A refused attempt is written on its own (`recordRefusal`) and never changes the answer to the visitor. Anyone can cause refusals, so only the newest 100 of each type are kept, and a right password without a code counts once in 15 minutes per device. Everything else is kept for a year. A new kind of change needs a type there and a text in `activity-log.tsx`, which the compiler checks.
12. **Limited Request Bodies**: `/api/auth` accepts 16 KB, pages and actions 1 MB, and from the signed-in owner only a note 256 KB and a restore 20 MB. A larger body is refused while it arrives, because Auth.js and Next.js otherwise keep all of it in memory.

13. **Scheduled Jobs**: `/api/jobs/releases` needs `CRON_SECRET`, which is compared in constant time (`src/lib/security/job-secret.ts`). A session does not open it, and while the secret is missing or short nobody can. Its answer and the public log of `.github/workflows/daily-jobs.yml` say nothing about the shelf.

### Break-in attempts

Every attempt below has a test that fails if it works again. Those in `e2e/` need a running app and a database.

| Attempt                                                          | What stops it                            | Test                                                               |
| :--------------------------------------------------------------- | :--------------------------------------- | :----------------------------------------------------------------- |
| Send many passwords at the same time                             | Counted before the password is compared  | `e2e/break-in.spec.ts`, `login-throttle.test.ts`                   |
| Guess from many addresses, or from one IPv6 network              | Overall limit, /64 as one client         | `login-throttle.test.ts`                                           |
| Lock the owner out with wrong passwords                          | Known networks skip the overall limit    | `login-throttle.test.ts`, `index.test.ts`                          |
| Send a code or a recovery code twice, also at the same time      | Spent in the same query that checks it   | `e2e/two-factor.spec.ts`, `two-factor.test.ts`                     |
| Guess codes slowly for months, knowing the password              | 20 wrong codes a day                     | `login-throttle.test.ts`                                           |
| Use a copied cookie after a log out                              | Sessions are looked up on every request  | `e2e/login.spec.ts`, `session-store.test.ts`                       |
| Use a copied cookie after a password change or "Sign out others" | The session gets a new id                | `e2e/break-in.spec.ts`, `session-store.test.ts`                    |
| Keep a copied cookie alive by using it                           | Sessions end after 90 days               | `session-store.test.ts`                                            |
| Forge, change or shorten a cookie                                | Encrypted with `AUTH_SECRET`             | `session-cookie.test.ts`                                           |
| Sign in with the old password while it is being changed          | Both lock the row of the user            | `session-store.test.ts`                                            |
| Open a page by writing its address or the headers differently    | `src/proxy.ts` covers every address      | `e2e/break-in.spec.ts`, `proxy.test.ts`                            |
| Call an action or the API without a session                      | Each one checks it again                 | `security-permissions.test.ts`, `devices.test.ts`, the route tests |
| Start a daily job without the secret                             | Compared in constant time                | `e2e/break-in.spec.ts`, `job-secret.test.ts`                       |
| Guess the calendar link, or use one that was ended               | 256 random bits, looked up by their hash | `e2e/calendar-link.spec.ts`, `calendar-link.test.ts`               |
| Send a huge request to fill the memory                           | Limited bodies                           | `e2e/break-in.spec.ts`, the `route.test.ts` of `/api/auth`         |
| Lead the owner to another site after signing in                  | Only addresses of this app are accepted  | `e2e/security.spec.ts`                                             |
| Restore a backup or change a note from another site              | Only JSON, which other sites cannot send | the `route.test.ts` of `/api/restore` and `/api/notes`             |
| Hide a script in a note                                          | A note is only ever shown as text        | `e2e/notes.spec.ts`, `note-editor.test.tsx`                        |

Known limits: strangers with 20 networks can block sign-in from networks that the owner has not used yet, for 15 minutes at a time. Someone who knows the password can block codes from the app for a day, but not recovery codes. The remedy for that is a new password. A new password does not end the calendar link, which Settings does.
