import { expect, test, type Page } from "playwright/test";

/** Puts a film on the shelf that no catalogue has, so that the other tests are not affected. */
async function addFilm(page: Page) {
  const id = `8${Date.now()}`;
  const film = { externalSource: "tmdb", externalId: id, title: `Film ${id}`, type: "MOVIE" };
  const response = await page.request.post("/api/restore", {
    data: {
      app: "AkShelf",
      version: "1.0.0",
      schemaVersion: 1,
      exportedAt: "2026-12-31T12:00:00.000Z",
      user: { email: "someone-else@example.com" },
      stats: { totalTitles: 1, totalEpisodes: 0, totalHistory: 0 },
      titles: [{ ...film, genres: [], status: "WATCHED" }],
      episodes: [],
      history: [],
    },
  });
  expect(response.ok()).toBe(true);
  return { url: `/title/tmdb-${id}`, title: film.title };
}

const note = (page: Page) => page.getByRole("textbox", { name: "Your note" });
const state = (page: Page) => page.getByTestId("note-state");

test("a note saves itself, survives a reload, and shows a script as text", async ({ page }) => {
  const { url } = await addFilm(page);
  const text = `<script>document.title = "x"</script><img src="x" onerror="document.title='x'">\nሰላም 👍`;
  await page.goto(url);
  await note(page).fill(text);
  await expect(state(page)).toHaveText("Saved");

  await page.reload();
  await expect(note(page)).toHaveValue(text);
  await expect(page).not.toHaveTitle("x");
});

test("the last words are kept when the page is left at once", async ({ page }) => {
  const { url } = await addFilm(page);
  await page.goto(url);
  await note(page).fill("First");
  await expect(state(page)).toHaveText("Saved");

  await note(page).fill("First and second");
  await page.reload();
  await expect(note(page)).toHaveValue("First and second");

  // The page from the browser's history shows the note as it was when it was read
  await note(page).fill("First, second and third");
  await page.getByRole("link", { name: "Back to Library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.goBack();
  await expect(note(page)).toHaveValue("First, second and third");
  await expect(state(page)).toHaveText("Saved");
});

test("two tabs do not overwrite each other", async ({ page, context }) => {
  const { url } = await addFilm(page);
  const other = await context.newPage();
  await Promise.all([page.goto(url), other.goto(url)]);
  await note(page).fill("From the first tab");
  await expect(state(page)).toHaveText("Saved");

  await note(other).fill("From the second tab");
  await expect(other.getByRole("alert").filter({ hasText: "changed in another" })).toContainText(
    "From the first tab",
  );
  await other.getByRole("button", { name: "Keep mine" }).click();
  await expect(state(other)).toHaveText("Saved");
  await page.reload();
  await expect(note(page)).toHaveValue("From the second tab");
});

test("a note is saved when the connection is back", async ({ page, context }) => {
  const { url } = await addFilm(page);
  await page.goto(url);
  await note(page).fill("Online");
  await expect(state(page)).toHaveText("Saved");
  await context.setOffline(true);
  await note(page).fill("Written on a train");
  await expect(state(page)).toHaveText("Not saved yet. Trying again.");
  await context.setOffline(false);
  await expect(state(page)).toHaveText("Saved");
});

test("removing a title asks before its note is deleted", async ({ page }) => {
  const { url, title } = await addFilm(page);
  await page.goto(url);
  await note(page).fill("Do not lose this");
  await expect(state(page)).toHaveText("Saved");

  const remove = async () => {
    await page.getByRole("button", { name: /^Change watch status/ }).click();
    await page.getByRole("menuitem", { name: "Remove from Shelf" }).click();
  };
  await remove();
  const dialog = page.getByRole("dialog", { name: "Delete your note as well?" });
  await expect(dialog).toContainText(title);
  await dialog.getByRole("button", { name: "Keep both" }).click();
  await expect(note(page)).toHaveValue("Do not lose this");
  await expect(page.getByRole("button", { name: /^Change watch status/ })).toBeFocused();

  await remove();
  await dialog.getByRole("button", { name: "Remove and delete note" }).click();
  await expect(page.getByText("Not on your shelf yet")).toBeVisible();
  await expect(note(page)).toBeHidden();
});
