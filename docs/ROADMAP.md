# AkShelf 2.0 Roadmap

Eight weeks, seven days each, from version 1.1 to version 2.0. Ids such as `CAL-1` refer to the [SRS](SRS.md).

**Dates** assume a start on Monday 4 January 2027 and a finish on Sunday 28 February 2027. If you start later, move everything by the same amount.

| Week | Dates            | Theme                                 | Release        |
| :--: | :--------------- | :------------------------------------ | :------------- |
|  1   | 4 – 10 January   | Close the security gaps               | `1.1.0`        |
|  2   | 11 – 17 January  | Two-factor sign-in and sessions       | `1.2.0`        |
|  3   | 18 – 24 January  | Notes, tags and rewatches             | `1.3.0`        |
|  4   | 25 – 31 January  | Release calendar                      | `1.4.0`        |
|  5   | 1 – 7 February   | Insights and Year in Review           | `1.5.0`        |
|  6   | 8 – 14 February  | Tonight picker, lists, where to watch | `1.6.0`        |
|  7   | 15 – 21 February | Import and automatic backups          | `2.0.0-beta.1` |
|  8   | 22 – 28 February | Installable app, polish, launch       | `2.0.0`        |

**How each day works:** one branch, one pull request, tests with the code. A day is finished when its "Done when" is true and the checks pass:

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
```

**Every new table** gets row level security in the same migration. The test in `src/lib/db/rls-coverage.test.ts` fails if you forget.

---

## Already built (version 1.1)

- [x] Migration that closes the Supabase Data API, with a test and a live check
- [x] Sign-in throttling, private search, stricter content policy, safer CSV export
- [x] Motion system: poster transitions, gliding cards, 3D tilt, ambient backdrop, theme reveal
- [x] Quick find, floating navigation, new sign-in screen, format chart and rating gauge
- [x] Library filters in the link

---

## Week 1: Close the security gaps

| Day  | Do                                                                                                                                                                                                                           | Done when                                                                            |
| :--: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
|  1   | **Apply the fix to your real database.** Take a JSON backup, run `npm run db:deploy` (after `npm run db:baseline` if the database came from `db push`), deploy, then change your password and rotate `AUTH_SECRET`. `SEC-01` | `npm run deploy:check` passes and the Supabase Security Advisor shows no RLS errors  |
| 2 ✅ | Rename `middleware.ts` to `proxy.ts` as Next.js 16 asks. It then runs on Node.js, which week 2 needs                                                                                                                         | The build shows no deprecation warning, and signed-out visitors are still redirected |
|  3   | Send a content policy with a new nonce per request and drop `unsafe-inline` for scripts. `SEC-12`                                                                                                                            | Every page works in a production build with no policy errors in the console          |
|  4   | Remove the demo fallbacks from production. Tracking actions reject requests without a session, and an empty shelf no longer marks sample titles as "on your shelf". `SEC-13`                                                 | A new owner's search shows no title as already watched                               |
|  5   | Upgrade Prisma to its next major version. `SEC-14`                                                                                                                                                                           | All tests pass, and tracking works against a copy of your data                       |
|  6   | Upgrade Vitest to its next major version. Add `npm audit --audit-level=high` to CI. `SEC-14`                                                                                                                                 | `npm audit` reports no high or critical advisory                                     |
|  7   | Review the week, update the changelog, release                                                                                                                                                                               | `1.1.0` is live                                                                      |

> Day 1 is the only urgent day in this plan. Do it now, even if the rest waits.

## Week 2: Two-factor sign-in and sessions

| Day | Do                                                                                                                                  | Done when                                                                   |
| :-: | :---------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------- |
|  1  | Add `auth_sessions`, `login_attempts`, `security_events` and `two_factor`. Record a session on sign-in and check it on each request | An unknown or revoked session is signed out                                 |
|  2  | Changing the password revokes every other session. `SEC-09`                                                                         | A second browser is signed out on its next click                            |
|  3  | Move sign-in throttling from memory to `login_attempts`. `SEC-08`                                                                   | Two server instances share one counter                                      |
|  4  | Two-factor setup: QR code, confirmation code, encrypted secret. `SEC-10` `SEC-15`                                                   | A code from an authenticator app is accepted once and refused when replayed |
|  5  | Two-factor step at sign-in, and ten single-use recovery codes. `SEC-10`                                                             | Sign-in works with a code, and with a recovery code exactly once            |
|  6  | Security page in Settings: sessions, sign out one or all, event log. `SEC-11`                                                       | Every security action appears in the log                                    |
|  7  | Try to break in: replay codes, reuse cookies, guess in parallel. Release                                                            | Each attempt has a test. `1.2.0` is live                                    |

## Week 3: Notes, tags and rewatches

| Day | Do                                                                                                | Done when                                                      |
| :-: | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------- |
|  1  | Add `watches`, `tags`, `title_tags` and the note column. Copy existing watch dates into `watches` | Every watched title has exactly one first watch                |
|  2  | Note editor on the title page with autosave and a clear saved state. `NOT-1`                      | A note survives a reload, and a script in a note shows as text |
|  3  | Tags: add, colour and remove, with suggestions while typing. `NOT-2`                              | Tags work by keyboard alone                                    |
|  4  | Filter the library by tag, also in the link. `NOT-2`                                              | A tag link opens the filtered library                          |
|  5  | Log a rewatch with date and rating, and show a small viewing timeline on the title page. `NOT-3`  | The first watch date never changes                             |
|  6  | Quick find searches notes and tags. Backup version 2 includes all of it. `NOT-4`                  | Old and new backups both restore                               |
|  7  | Review and release                                                                                | `1.3.0` is live                                                |

## Week 4: Release calendar

| Day | Do                                                                                                   | Done when                                                            |
| :-: | :--------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
|  1  | Add `releases`. Fetch next episodes from TMDB and airing times from AniList                          | A date without a time is stored without a time                       |
|  2  | Daily job with a secret that refreshes releases in small batches. `CAL-4` `SEC-16`                   | A wrong secret gets 401, and one failing title does not stop the job |
|  3  | `/calendar` as a list by day, in the owner's time zone. `CAL-1` `CAL-2`                              | Late-night episodes land on the right day                            |
|  4  | Month view with poster thumbnails and animated month changes. `CAL-1`                                | Works by keyboard and at 360px                                       |
|  5  | "Out now" strip on Home with a one-click watched button. `CAL-3`                                     | The strip matches the unwatched aired episodes                       |
|  6  | Offer to resume a series when a new season airs. Private `.ics` feed if time allows. `CAL-5` `CAL-6` | Nothing changes status without a click                               |
|  7  | Turn both providers off and test. Release                                                            | The calendar still opens. `1.4.0` is live                            |

## Week 5: Insights and Year in Review

| Day | Do                                                                                                     | Done when                                              |
| :-: | :----------------------------------------------------------------------------------------------------- | :----------------------------------------------------- |
|  1  | Store film runtimes. Write the statistics queries and check them against a hand-counted shelf. `INS-1` | Unknown runtimes are reported, not guessed             |
|  2  | `/insights` with totals and streaks as rolling numbers, and a year switch. `INS-1`                     | Responds in under 500 ms with 2,000 titles             |
|  3  | Activity heatmap. A day opens its history. `INS-2`                                                     | Each day can be read by a screen reader                |
|  4  | Genre, rating and monthly charts, each with a table view. `INS-3` `INS-4`                              | Colours pass the colour-blindness check in both themes |
|  5  | Year in Review: full-screen story with progress bar, keys and swipes. `INS-5`                          | With reduced motion it becomes a calm slideshow        |
|  6  | Save a slide as an image on the device. Friendly version for a quiet year. `INS-6`                     | A year with three titles still looks good              |
|  7  | Review and release                                                                                     | `1.5.0` is live                                        |

## Week 6: Tonight picker, lists and where to watch

| Day | Do                                                                                                                  | Done when                                         |
| :-: | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------ |
|  1  | Scoring formula with tests, documented in the code. `TON-1` `TON-4`                                                 | Same inputs, same day, same picks                 |
|  2  | Tonight page: time, format and genre, then three cards with reasons and "Not tonight". `TON-1` to `TON-3`           | No pick is longer than the chosen time            |
|  3  | Shuffle and reveal animation, and a Quick find command. `TON-5`                                                     | A pick is on screen in under 20 seconds from Home |
|  4  | Lists: create, rename, delete, and add from any title. `LST-1`                                                      | A deleted list can be restored with undo          |
|  5  | Reorder by drag and by keyboard. Automatic lists from a library filter. `LST-2` `LST-3`                             | The order survives a reload                       |
|  6  | Streaming services by region with attribution, and franchise order. Lists in the backup. `WTW-1` to `WTW-3` `LST-4` | The picker prefers your services                  |
|  7  | Review and release                                                                                                  | `1.6.0` is live                                   |

## Week 7: Import and automatic backups

| Day | Do                                                                                  | Done when                                                          |
| :-: | :---------------------------------------------------------------------------------- | :----------------------------------------------------------------- |
|  1  | Readers for Letterboxd and IMDb CSV, with size limits. `IMP-1` `IMP-5`              | Broken and oversized files give a clear message                    |
|  2  | Reader for MyAnimeList XML with external entities disabled. `IMP-1` `IMP-5`         | An attack file in the tests is refused                             |
|  3  | Match rows to titles by id first, then by name and year. `IMP-2`                    | At least 95% of a real export matches without help                 |
|  4  | Preview screen in four groups, with quick fixing of uncertain rows. `IMP-2` `IMP-3` | Nothing is written before you confirm                              |
|  5  | Write in batches with live progress. Undo the whole import for 24 hours. `IMP-4`    | Importing twice changes nothing, and undo restores the exact state |
|  6  | Weekly encrypted backup, and its status in Settings. `BAK-1` `BAK-2` `SEC-15`       | A stored backup is restored into an empty database                 |
|  7  | Import your own history. Release the beta                                           | `2.0.0-beta.1` is live                                             |

## Week 8: Installable app, polish and launch

| Day | Do                                                                                                    | Done when                                         |
| :-: | :---------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
|  1  | Manifest, icons and install prompt. `PWA-1`                                                           | Installs on Android, iPhone and desktop           |
|  2  | Offline library, watchlist and calendar, deleted on sign-out. `PWA-2` `PWA-5`                         | Opens in flight mode, and is empty after sign-out |
|  3  | Queue episodes ticked offline. `PWA-3`                                                                | Ten offline ticks arrive exactly once             |
|  4  | Notifications for new episodes, with quiet hours. **First thing to cut if late.** `PWA-4`             | Off by default, one tap to turn off               |
|  5  | Performance pass on a mid-range phone and with 2,000 titles. `PER-1` to `PER-3`                       | All three targets are met                         |
|  6  | Accessibility pass by keyboard and screen reader, both themes, reduced motion. Security review of 2.0 | No serious finding is open                        |
|  7  | Final backup, user manual, changelog, tag, launch                                                     | `2.0.0` is live and `deploy:check` passes         |

---

## If you fall behind

Cut in this order. Nothing here breaks the rest of the plan.

1. Push notifications (`PWA-4`)
2. Calendar feed and slide images (`CAL-6`, `INS-6`)
3. Franchise order (`WTW-3`)
4. Automatic lists (`LST-3`)

Never cut week 1, the import preview (`IMP-2`) or the offline sign-out rule (`PWA-5`).

## Main risks

| Risk                                                | Plan                                                                                        |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| A major Prisma upgrade changes how the app connects | It has its own day and branch, and is tested on a copy of your data first                   |
| Two-factor locks you out                            | Recovery codes are shown before it turns on, and `npm run db:provision` stays as a way back |
| Providers limit or change their data                | One daily job, stored copies, and pages that never depend on a live request                 |
| Importing damages existing ratings                  | Preview first, existing data wins, whole import can be undone                               |
| Effects slow down older phones                      | The frame rate target is checked in week 8, and reduced motion is always available          |
