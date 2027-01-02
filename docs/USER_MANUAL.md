# AkShelf User Manual & Operator Guide 📖

**Welcome to AkShelf**: Your private, distraction-free entertainment notebook.  
This guide explains how to track your viewing journey, log episodes, record decimal ratings, and export your personal collection.

---

## 1. Getting Started & Logging In

AkShelf operates in single-owner private mode. Only you have access to your shelf:

1. Open your AkShelf URL (e.g. `https://your-domain.vercel.app` or `http://localhost:3000`).
2. If not authenticated, you will be directed to the **Sign In** screen.
3. Enter your owner email and password, then click **Sign in**.
4. If two-factor sign-in is on, type the code from your authenticator app, or a recovery code.
5. You will arrive at your personal **Dashboard** (`/`).

A device stays signed in for up to 90 days, or until it was not used for 30 days.

### Keeping your account safe

In **Settings** you can:

- **Turn on two-factor sign-in**: scan a QR code with an authenticator app, and save the ten recovery codes somewhere outside your phone.
- **Open security**: see every device that is signed in, sign out one or all others, and read what happened to your account.
- **Change your password**: this signs out every other device.

If the activity log says "Right password, but no code" and it was not you, someone knows your password. Change it.

---

## 2. Searching & Adding Titles

AkShelf integrates with **The Movie Database (TMDB)** for movies and TV shows, and **AniList** for anime.

### Finding a Title

1. Click **Search** in the navigation header or press `/`.
2. Type any title name (e.g., _Frieren_, _Inception_, _Breaking Bad_).
3. Use the filter chips (**All**, **Movies**, **TV Shows**, **Anime**) to narrow down results.

### Quick Find

Press **Ctrl K** (**⌘ K** on a Mac) on any page, or choose **Quick find**, and start to type:

- **A title**: see at once if it is on your shelf.
- **A tag**: opens the library with all titles that have it.
- **A word from one of your notes**: shows the title and the sentence with the word. This is how you find "that film we saw at the lake".
- **A page or an action**, such as _history_, _theme_ or _backup_.

Choose with the arrow keys and **Enter**. What is on your shelf comes first, and results from TMDB and AniList follow below. Small and capital letters and accents make no difference. To find titles, what you type is sent to TMDB and AniList. Your notes and tags are not.

### Instant Memory Badges ("Did I watch this?")

When you search for a title, AkShelf cross-references your database cache in real time:

- **`Watched • ★ 9.5`**: You've seen this title and rated it 9.5/10.
- **`Watching • S2 E4`**: You are in the middle of this series on Season 2, Episode 4.
- **`Plan to Watch`**: This title is saved in your queue.
- **No Badge**: You have never tracked this title yet.

Click on any search result card to open its full **Title Details** page.

---

## 3. Tracking Watch Status & Dates

On any Title Details page, use the **Status Selector** dropdown:

| Status                  | When to Use                          | Automatic Behavior                                                      |
| :---------------------- | :----------------------------------- | :---------------------------------------------------------------------- |
| **`Watched`**           | You completed the movie or series    | Automatically sets completion date to today if empty.                   |
| **`Watching`**          | You are currently watching episodes  | Adds to the _Continue Watching_ shelf on your dashboard.                |
| **`Plan to Watch`**     | Titles you want to see in the future | Appears in your dedicated _Watchlist_ queue.                            |
| **`On Hold`**           | Started, but paused for now          | Retains your exact episode progress without cluttering active shelves.  |
| **`Dropped`**           | Decided not to finish                | Preserved in your history so you remember you didn't enjoy it.          |
| **`Remove from shelf`** | Completely remove tracking           | Deletes your note, tags and rewatches too, and asks first if any exist. |

### Editing Watch Dates

Click the **Watch Dates** accordion under the status dropdown to manually edit:

- **Started date**: The day you began watching.
- **Completed date**: The day you finished the title for the first time.

Pick a day from the calendar, or type the date and press **Enter**. If you change or clear a completed date by mistake, press **Undo** in the message that appears.

Your completed date stays when you mark a title as unwatched, start it again or tick its episodes again. Only these fields change it. The one exception is a date less than a day old: it goes away when you undo the click that set it.

### Logging a Rewatch

Did you watch something again? Press **Log a rewatch** on its page. It is there for every title that you have watched.

- **Date**: today is filled in. Clear it if you do not know the day. It cannot be before your first watch.
- **Rating this time**: optional, from 1 to 10. It belongs to this viewing and does not change your rating of the title.

The timeline then shows your first watch and every rewatch, with the time between them. The cross beside a rewatch removes it, and **Undo** brings it back. Your first watch date never changes when you log or remove a rewatch. Removing the title from your shelf deletes its rewatches too.

### Writing a Note

Every title on your shelf has a field **Your note** on its page, for up to 5,000 characters. Only you can see it. There is no save button: a second after you stop typing it says **Saved**.

- **Not saved yet. Trying again.** The connection or the server has a problem. Keep the tab open, and it is saved as soon as that works again.
- **This note was changed in another tab or on another device.** You see both texts and choose which one to keep.
- Removing the title from your shelf deletes its note. You are asked before that happens.
- Notes are part of the JSON and CSV files. Restoring a backup replaces a note only if the backup has another text for that title, and tells you how many notes that are before you confirm.

### Tagging a Title

Tags are your own labels, such as _Rainy day_ or _Watch with family_. Every title on your shelf has the field **Add a tag** on its page.

- **Add**: type a name of up to 40 characters and press **Enter**. Tags you use already are suggested while you type: choose one with the arrow keys or a click. "cosy" and "Cosy" are the same tag.
- **Colour**: press the dot in front of a tag and pick one of eight colours. The tag has this colour on every title.
- **See all titles with a tag**: press the name of the tag. The library opens with only these titles.
- **Remove**: press the cross behind a tag. This takes it off this title only. A tag that is on no title any more is no longer suggested.

All of it works without a mouse: **Tab** moves between the dot, the name and the cross of every tag and the field, the arrow keys choose, **Enter** confirms, and **Escape** closes. Tags and rewatches are part of the JSON and CSV files. A restore adds those of the backup and removes none.

---

## 4. Rating Your Media (Decimal Floats)

AkShelf allows you to rate titles on a **1 to 10** scale, with full decimal precision:

1. **Pill Buttons**: Click any integer pill from **1** to **10** for instant rating.
2. **Decimal Float Input**: Type your exact decimal score in the box alongside the pills (e.g., `8.7`, `9.2`, `7.5`):
   - Supports `0.1` increments with bounds from `1.0` to `10.0`.
   - Press **Enter** or click outside the box to save.
   - The corresponding base pill automatically highlights in gold.
3. **Clear Rating**: Click the **Clear** link or press Escape in the input to remove your rating.

---

## 5. TV & Anime Episode Tracking

For episodic series, AkShelf remembers the exact episode you left off on:

### The Episode Checklist

1. Select the season using the **Season Selector** tabs (e.g., _Season 1_, _Season 2_).
2. Check the box next to any episode to mark it watched.
3. The progress bar updates instantly (e.g., `12 / 24 episodes - 50%`).

### Next-Up & Continue Watching

- The prominent **`Continue S{x} E{y}`** button at the top of the details page and on your Dashboard immediately identifies the next unwatched episode.
- Clicking it marks that episode watched and highlights the subsequent one.
- When all episodes are completed, the button transitions to an **`All Episodes Watched`** badge.

### Batch Season Actions

- **Mark Season Watched**: Click the button in the season header to mark all episodes in that season completed in 1 click.
- **Watch up to Episode N**: Click the context menu on any episode to mark all preceding episodes watched up to that point.
- **Undo Toast**: A floating notification appears for 6 seconds after any episode action, with a 1-click **Undo**. It brings back exactly what was there: the ticked episodes, the dates on which you watched them, and the status of the title. Marking a film as watched or unwatched can be undone in the same way.

---

## 6. Seeing What Comes Out

AkShelf looks up once a day when the next episodes and films come out, for everything you are watching or plan to watch.

### The Calendar

Open **Calendar** (`/calendar`) and choose between two views:

- **List**: every day with what comes out on it, starting with today.
- **Month**: a whole month with posters. Choose a day to see what comes out. This also works with the arrow keys, and **Page Up** and **Page Down** change the month.

Times are in the time zone of the device that you use, which is named at the top. If TMDB or AniList only know the day, no time is shown. A title that you have just added gets its dates with the next daily update.

### Out Now

On the **Dashboard**, this strip has every series that you are watching with episodes you have not watched yet, the newest first. Press the button on a card to mark its next episode as watched, and **Undo** to take it back.

If you once marked a whole series as watched without ticking its episodes, the strip starts with what came out after that day.

### Back with New Episodes

When a new season of a series that you finished comes out, the Dashboard asks what to do:

- **Resume** moves the series back to _Watching_.
- **Skip** leaves it as it is. You are asked again when the season after that comes out, or if you go on with the series yourself.

Nothing changes until you choose, and both can be undone. AniList has a title of its own for every season of an anime, so search for the new season and add it.

### Calendar on Your Phone

In **Settings**, under **Calendar on your phone**, press **Make a link**. With this link, the calendar of your phone, Google Calendar or Outlook shows your releases and keeps them up to date. The page says what to press in each of them.

- The link is shown only once. Copy it right away, or make a new one later.
- Whoever has the link can see what comes out for you, and nothing else. **Make a new link** ends the old one, and **Turn off** ends it without a new one.
- Google can take a day to show a change.

### When TMDB or AniList Is Away

Your shelf is in your own database, so it works without them. The calendar, the Dashboard, the library and your history open as always, and you can tick episodes, rate and write notes.

- A title on your shelf shows what AkShelf knows, and a line at the top names the catalogue that does not answer. **Try again** asks it once more.
- Search says which catalogue is away, and what may be missing because of that.
- A title that is not on your shelf cannot open until the catalogue is back.
- The dates in the calendar stay as they were at the last update.

---

## 7. Organizing Your Library

The **Library** view (`/library`) displays your complete personal collection:

- **Filter by Status**: `All`, `Watching`, `Watched`, `Plan to Watch`, `On Hold`, `Dropped`.
- **Filter by Format**: `All`, `Movies`, `TV Shows`, `Anime`.
- **Filter by Tag**: press a tag to see only its titles, and press it again to see all. The number says how many titles have it. The row starts with the tags you use most: **All … tags** at its end shows the rest. There is no row until you add your first tag.
- **Sort By**:
  - `Recently Updated`: Titles you interacted with most recently.
  - `Date Added`: Chronological order of when you added the title.
  - `Title (A–Z)`: Alphanumeric title order.
  - `Rating`: Highest rated to lowest rated.
  - `Release Year`: Newest to oldest release.

Filters work together, for example _Movies_ + _Plan to Watch_ + _Rainy day_. They and the sort order are part of the address, so you can bookmark a view or open it on another device: `/library?tag=Rainy+day`. **Reset filters** clears them all.

---

## 8. Reviewing Watch History

Visit **History** (`/history`) to inspect your personal activity feed:

- Chronologically grouped by day (_Today_, _Yesterday_, _October 15_).
- Natural language audit logs: _"Watched Season 1 Episode 4"_, _"Rated 8.7/10"_, _"Marked as Watched"_.
- Filter history by media format (**All**, **Movies**, **TV**, **Anime**).

This feed is ordered by the time at which you did something in AkShelf. To see what you watched on a day, whenever you added it, choose the day in **Activity** on **Insights** (see below).

---

## 9. Seeing Your Numbers

Open **Insights** (`/insights`) to see how much you watched. On a phone, it is at the top of the page, next to Settings.

- **Time watched**: hours and minutes of all films and episodes of which the length is known. A line below says how many are missing. AkShelf keeps looking for their lengths.
- **Films** and **Episodes**: a film counts every time you watched it. An episode counts when it is ticked, and again when you log a rewatch of its series.
- **Longest streak**: the most days in a row on which you watched something.
- **Current streak**: the one that goes on now. It is not lost until a whole day has passed without watching anything.

Choose **All time** or a year above the numbers, also with the arrow keys. The year is part of the address, so you can bookmark it: `/insights?year=2026`.

**Activity** shows a square for every day, larger and stronger the more films and episodes you watched. **All time** shows the last twelve months, and a year shows all its days.

- With a mouse, point at a day to see its date and how much you watched. Click to open the list of that day.
- On a touch screen, tap a day to choose it, and then **Show**. Swipe to see the rest of the year. The two arrows lead to the day before and after on which you watched something.
- With the keyboard, the arrow keys move by a day or a week, Page Up and Page Down by a month, and Home and End to the first and the last day. Enter opens the list.

Below are three charts. **Table** shows the numbers of a chart as a table, and press it again for the chart.

- **Films and episodes per month**: the months of the year, or the last twelve months for **All time**. Films and episodes each have a scale of their own, so compare the numbers and not the heights of the two.
- **Genres**: how many of the titles you watched have a genre. A title can have several, so the shares add up to more than 100%. The chart shows the eight most frequent ones, and the table all of them.
- **Your ratings**: how often you gave each rating. A rating of 8.9 is part of 8. A year has the ratings of what you watched in it, and **All time** has all of them.

### Year in Review

The card **Your 2026 in review** on Insights opens the story of that year on the whole screen. Choose another year above to get its story. **All time** offers the last year that is over, and from December on the current one.

The slides turn by themselves every eight seconds. You can also turn them:

| To                         | Touch                              | Mouse                                 | Keyboard               |
| :------------------------- | :--------------------------------- | :------------------------------------ | :--------------------- |
| Go on                      | Swipe left, or tap the right side  | Click the right side, or **Next**     | Right arrow, Page Down |
| Go back                    | Swipe right, or tap the left third | Click the left third, or **Previous** | Left arrow, Page Up    |
| Stop for a moment          | Hold your finger on the slide      | Hold the button                       |                        |
| Pause and play             | The button below                   | The button below                      | Space                  |
| Go to the start or the end |                                    |                                       | Home, End              |
| Close                      | The cross                          | The cross                             | Esc                    |

The picture button beside the cross makes an image of the slide, as high as a phone. **Save image** puts it into your downloads. **Share** gives it to another app, if your device can do that. On an iPhone, choose **Share** and then **Save Image** to have it in your photos. The image is made on your device, and AkShelf sends it to nobody.

What there is nothing to say about has no slide. A year with up to four titles has a story of its own, which shows them all together instead of comparing them. The hours are compared with the year before only if the length of everything in both years is known.

With **Reduce Motion** in Settings or on your device, nothing moves and nothing turns by itself.

### What is left out

**Good to know** lists what the numbers leave out:

- What has no date counts for all time, but in no year and no streak. Add a date on the page of the title.
- A series that is marked as watched without a ticked episode counts nowhere. Press **Show them**, open the series, and tick what you saw.

---

## 10. Customizing Appearance & Backups

Navigate to **Settings** (`/settings`):

- **Theme**: Choose between **System** (matches OS), **Dark**, or **Light**.
- **Reduce Transparency**: Replaces translucent frosted glass with solid surfaces for maximum contrast.
- **Reduce Motion**: Disables smooth animations and backdrop shimmers.
- **Export JSON**: One-click download of a full structured backup, with your notes, tags and rewatches (`akshelf-backup-YYYY-MM-DD.json`).
- **Restore from backup**: Choose a file from **Export JSON**. You see what it holds and confirm before anything changes. Titles in the file go back to how they were, and nothing you added since is deleted.
- **Export CSV**: One-click download of your library formatted for Excel or Google Sheets (`akshelf-library-YYYY-MM-DD.csv`).
