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

/** Puts a film on the shelf that no catalogue has, so that the other tests are not affected. */
export async function addFilm(page: Page, entry: { watchedAt?: string } = {}) {
  const id = `8${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const film = { externalSource: "tmdb", externalId: id, title: `Film ${id}`, type: "MOVIE" };
  const response = await page.request.post("/api/restore", {
    data: {
      app: "AkShelf",
      version: "1.0.0",
      schemaVersion: 1,
      exportedAt: "2026-12-31T12:00:00.000Z",
      user: { email: "someone-else@example.com" },
      stats: { totalTitles: 1, totalEpisodes: 0, totalHistory: 0 },
      titles: [{ ...film, genres: [], status: "WATCHED", ...entry }],
      episodes: [],
      history: [],
    },
  });
  expect(response.ok()).toBe(true);
  return { url: `/title/tmdb-${id}`, title: film.title };
}
