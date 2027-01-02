import { expect, type Page } from "playwright/test";

export const OWNER_EMAIL = "owner@akshelf.local";
export const OWNER_PASSWORD = "password123";

/** The owner's cookie, with which every test starts. */
export const AUTH_FILE = "playwright/.auth/user.json";

/**
 * Authenticates as the single owner and ensures navigation to dashboard.
 */
export async function loginAsOwner(page: Page) {
  await page.goto("/login");

  // Check if already logged in (redirected to /)
  if (page.url().endsWith("/") && !page.url().includes("/login")) {
    return;
  }

  await page.fill('input[name="email"]', OWNER_EMAIL);
  await page.fill('input[name="password"]', OWNER_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();

  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
}

/** Restores a backup with one title that no catalogue has, so the other tests are not affected. */
async function restoreTitle(page: Page, entry: object, rest: object = {}) {
  const response = await page.request.post("/api/restore", {
    data: {
      app: "AkShelf",
      version: "2.0.0",
      schemaVersion: 2,
      exportedAt: "2026-12-31T12:00:00.000Z",
      user: { email: "someone-else@example.com" },
      stats: { totalTitles: 1, totalEpisodes: 0, totalHistory: 0 },
      titles: [{ externalSource: "tmdb", genres: [], status: "WATCHED", ...entry }],
      episodes: [],
      history: [],
      ...rest,
    },
  });
  expect(response.ok()).toBe(true);
}

/** Waits until the page of a title on the shelf reacts to clicks: a tag can be typed from then on. */
export const waitUntilReady = (page: Page) =>
  expect(page.getByRole("combobox", { name: /tag/i })).toBeEditable();

/**
 * Opens a dialog. What is done before the page can react is lost, so it is tried again, but not once
 * the dialog is there: on a slow computer that would close it, or click on what it covers.
 */
export async function openDialog(page: Page, open: () => Promise<void>) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible())) await open();
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  return dialog;
}

const newId = () => `8${Date.now()}${Math.floor(Math.random() * 1000)}`;

/** Puts a film on the shelf. */
export async function addFilm(
  page: Page,
  entry: {
    status?: string;
    watchedAt?: string;
    runtime?: number;
    genres?: string[];
    rating?: number;
    note?: string;
    tags?: string[];
    rewatches?: { watchedAt: string | null; rating: number | null }[];
  } = {},
) {
  const externalId = newId();
  const title = `Film ${externalId}`;
  await restoreTitle(page, { externalId, title, type: "MOVIE", ...entry });
  return { url: `/title/tmdb-${externalId}`, title };
}

/** Puts a series with two seasons on the shelf. Only the first three episodes of each are saved. */
export async function addSeries(
  page: Page,
  entry: { status: string; startedAt?: string; watchedAt?: string },
  /** When each episode was watched, e.g. { "1:2": "2024-04-02T20:00:00.000Z" } */
  ticked: Record<string, string>,
  episodeCount = 3,
) {
  const externalId = newId();
  const title = `Series ${externalId}`;
  const episodes = [1, 2].flatMap((seasonNumber) =>
    [1, 2, 3].map((episodeNumber) => ({
      externalSource: "tmdb",
      externalId,
      titleName: title,
      seasonNumber,
      episodeNumber,
    })),
  );
  const seasons = [1, 2].map((seasonNumber) => ({ seasonNumber, episodeCount }));
  await restoreTitle(
    page,
    { externalId, title, type: "TV", seasons, ...entry },
    {
      episodes: episodes.flatMap((episode) => {
        const watchedAt = ticked[`${episode.seasonNumber}:${episode.episodeNumber}`];
        return watchedAt ? [{ ...episode, watchedAt }] : [];
      }),
      // So that the episodes that are not ticked exist as well
      history: episodes.map((episode) => ({
        ...episode,
        action: "EPISODE_UNWATCHED",
        occurredAt: "2024-01-01T00:00:00.000Z",
      })),
    },
  );
  return { url: `/title/tmdb-${externalId}?type=TV`, externalId };
}
