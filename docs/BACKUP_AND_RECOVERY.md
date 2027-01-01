# AkShelf Backup & Disaster Recovery Procedures 🛡️

**Application**: AkShelf (My Watch Tracker)  
**Edition**: v1.2.0 / December 2026

---

## 1. Overview & Data Ownership Philosophy

In AkShelf, **you own 100% of your data**. Because viewing habits, personal ratings, and episode completions represent years of personal history, AkShelf incorporates multi-tiered data safety:

1. **Portable Formats**: Human-readable JSON and industry-standard CSV.
2. **Transactional Restore**: Schema-validated importer that guarantees database consistency.
3. **Zero Vendor Lock-in**: Backups contain standard external identifiers (TMDB IDs, AniList IDs) so your data can be migrated anywhere at any time.

---

## 2. Backup Formats & Schema Specification

### 2.1 Full JSON Backup (`akshelf-backup-YYYY-MM-DD.json`)

The JSON backup represents a complete snapshot of your entire account:

```json
{
  "app": "AkShelf",
  "version": "2.0.0",
  "schemaVersion": 2,
  "exportedAt": "2026-10-17T12:00:00.000Z",
  "user": {
    "email": "owner@akshelf.local"
  },
  "stats": {
    "totalTitles": 45,
    "totalEpisodes": 128,
    "totalHistory": 180,
    "totalNotes": 12,
    "totalTags": 5,
    "totalRewatches": 3
  },
  "titles": [
    {
      "title": "Frieren: Beyond Journey's End",
      "type": "ANIME",
      "year": 2023,
      "externalSource": "anilist",
      "externalId": "154587",
      "seasons": [{ "seasonNumber": 1, "name": "Season 1", "episodeCount": 28 }],
      "status": "WATCHING",
      "rating": 9.5,
      "startedAt": "2026-09-01T00:00:00.000Z",
      "watchedAt": null,
      "note": "Watch with Anna",
      "tags": ["Cosy"],
      "rewatches": [{ "watchedAt": "2026-12-01T00:00:00.000Z", "rating": 9 }]
    }
  ],
  "otherTitles": [],
  "tags": [{ "name": "Cosy", "color": "blue" }],
  "episodes": [
    {
      "externalSource": "anilist",
      "externalId": "154587",
      "titleName": "Frieren: Beyond Journey's End",
      "seasonNumber": 1,
      "episodeNumber": 4,
      "watchedAt": "2026-10-15T18:30:00.000Z"
    }
  ],
  "history": [
    {
      "externalSource": "anilist",
      "externalId": "154587",
      "titleName": "Frieren: Beyond Journey's End",
      "action": "EPISODE_WATCHED",
      "occurredAt": "2026-10-15T18:30:00.000Z"
    }
  ]
}
```

`otherTitles` describes titles that you removed from your shelf but that still appear in your history. `seasons` and `otherTitles` are missing in files saved by version 1.1.0 and earlier. `note`, `tags` and `rewatches` are missing in files of format version 1. All of those files can still be restored.

The file shows your shelf at one moment, also when something changes while it is being saved. The first watch of a title is its `watchedAt`, so `rewatches` has only the later ones. A rewatch without a known day has `null` as its date.

### 2.2 CSV Spreadsheet Export (`akshelf-library-YYYY-MM-DD.csv`)

An RFC 4180-compliant CSV file containing your library titles, status, decimal ratings, dates, tags, rewatches and notes:

```csv
Title,Type,Status,Rating,StartedAt,WatchedAt,ReleaseYear,ExternalSource,ExternalId,AddedAt,Tags,Rewatches,Note
Inception,MOVIE,WATCHED,9.5,2026-10-01,2026-10-02,2010,tmdb,27205,2026-10-01,Cosy; Rainy day,2026-12-01,"Best on a big screen, with sound"
Frieren: Beyond Journey's End,ANIME,WATCHING,9.5,2026-09-01,,2023,anilist,154587,2026-09-01,,,
```

---

## 3. How to Create Backups

### Method 1: One-Click Web Interface (Recommended)

1. Open AkShelf and go to **Settings** (`/settings`).
2. Scroll to **Your Data & Backups**.
3. Click:
   - **`Export JSON (Full Backup)`** &rarr; Downloads complete JSON snapshot.
   - **`Export CSV (Spreadsheet)`** &rarr; Downloads spreadsheet for Excel or Google Sheets.

### Method 2: Command-Line Interface (CLI)

From your workstation or a scheduled cron job:

```bash
npm run db:export
```

This connects to your database, reads all tracking tables, and saves timestamped files into the local `backups/` directory:

- `backups/akshelf-backup-YYYY-MM-DD.json`
- `backups/akshelf-library-YYYY-MM-DD.csv`

### Method 3: PostgreSQL Native Dump (pg_dump)

For low-level database disaster recovery, use Supabase's direct connection string:

```bash
pg_dump "$DIRECT_URL" --format=custom --file=akshelf-postgres.dump
```

---

## 4. Disaster Recovery & Restoration Procedures

### Scenario A: Restoring from a JSON Backup

Use this after losing data, after a mistake, or to move to a new database:

1. Sign in and open **Settings** (`/settings`). In a new database, apply the migrations first (`npm run db:deploy`). Signing in creates your account.
2. Under **Your Data & Backups**, choose **Restore from backup** and pick a file that you saved with **Export JSON**. The CSV file cannot be restored.
3. Check the date and the number of titles, episodes, history entries, notes, tags and rewatches. Nothing has changed yet.
4. If your shelf is not empty, save a copy of it with the link in the same window.
5. Choose **Restore**.

What a restore does:

- Titles in the backup get back the status, rating and dates they had, and their watched episodes and history return.
- Nothing is deleted. Titles, episodes and history that you added after the backup stay.
- A note gets back the text from the backup. If you changed it since then, the new text is replaced: the window tells you how many notes that are before you confirm. A title without a note in the backup keeps the one it has now.
- Tags and rewatches from the backup return, and those that you added later stay. A tag gets back the colour it has in the backup.
- A file of format version 1 leaves notes, tags and rewatches as they are.
- Either everything is saved or nothing is. If it fails, or the connection is lost, try again: restoring the same file twice adds nothing twice.
- Damaged files and files from other apps are refused before anything changes. Files can be up to 20 MB.

A file saved by version 1.1.0 or earlier does not say how many episodes a season has. After restoring one into an empty database, Home shows "Episode information unavailable" for a show until you open it once. History of titles that were not on your shelf when the file was saved cannot be restored from such a file, and the result says how many records were left out.

### Scenario B: Resetting Database Clean State

If you ever need to purge test data or reset the database cleanly:

```bash
npm run db:clean
```

This wipes all titles, seasons, episodes, and watch history records while safely preserving your owner account credentials.

### Scenario C: PostgreSQL Native Restore

To restore a native `pg_dump` file into Supabase:

```bash
pg_restore --clean --if-exists --no-owner --dbname="$DIRECT_URL" akshelf-postgres.dump
```

---

## 5. Recommended Backup Routine

- **Monthly**: Download a full JSON backup from the **Settings** page and store it in your personal cloud drive (Google Drive, iCloud, Dropbox).
- **Major Milestone**: Run `npm run db:export` after tracking a major binge or logging multiple seasons.
- **Pre-Update**: Always download a fresh backup before applying major database migrations or framework upgrades.
