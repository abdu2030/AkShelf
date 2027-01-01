import { expect, test, type FileChooser, type Page } from "playwright/test";
import { waitUntilReady } from "./helpers";

/** A backup of version 1 with one film that no catalogue has, so that the other tests are not affected. */
function makeBackup() {
  const film = { externalSource: "tmdb", externalId: `9${Date.now()}` };
  const date = "2001-02-03T10:00:00.000Z";
  return {
    app: "AkShelf",
    version: "1.0.0",
    schemaVersion: 1,
    exportedAt: "2026-12-31T12:00:00.000Z",
    user: { email: "someone-else@example.com" },
    stats: { totalTitles: 1, totalEpisodes: 0, totalHistory: 1 },
    titles: [
      {
        ...film,
        title: `Restored film ${film.externalId}`,
        type: "MOVIE",
        year: 2001,
        genres: [],
        status: "WATCHED",
        rating: 7.5,
        watchedAt: date,
        createdAt: date,
        updatedAt: date,
      },
    ],
    episodes: [],
    history: [{ ...film, titleName: "Restored film", action: "STATUS_WATCHED", occurredAt: date }],
  };
}

const restoreButton = (page: Page) => page.getByRole("button", { name: "Restore from backup" });

/** Opens the file dialog with the given action and picks a file with this content. */
async function choose(page: Page, content: string, open = () => restoreButton(page).click()) {
  let chooser: FileChooser | undefined;
  // Repeated, because the button does nothing until the page is interactive
  await expect(async () => {
    [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 2000 }), open()]);
  }).toPass();
  await chooser?.setFiles({
    name: "akshelf-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(content),
  });
}

test.describe("Restore from backup", () => {
  test("shows what a file holds, restores it, and adds nothing the second time", async ({
    page,
  }) => {
    const backup = makeBackup();
    await page.goto("/settings");

    await choose(page, JSON.stringify(backup));
    const dialog = page.getByRole("dialog", { name: "Restore this backup?" });
    await expect(dialog).toContainText("December 31, 2026");
    await expect(dialog).toContainText("Nothing is deleted");
    await dialog.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Restored 1 title and 1 history entry.")).toBeVisible();
    await expect(dialog).toBeHidden();

    await choose(page, JSON.stringify(backup));
    await expect(dialog).toContainText("1 title is on your shelf already");
    await dialog.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Your shelf already matches this backup.")).toBeVisible();

    await page.getByRole("link", { name: "Open your library" }).click();
    await expect(page.getByText(backup.titles[0].title).first()).toBeVisible();
  });

  test("brings back notes, tags and rewatches, and says which notes it replaces", async ({
    page,
  }) => {
    const old = makeBackup();
    const [film] = old.titles;
    const tag = `Cosy ${film.externalId}`;
    const saved = {
      ...film,
      note: "First line\nSecond <b>line</b>",
      tags: [tag],
      rewatches: [
        {
          watchedAt: "2020-05-06T00:00:00.000Z",
          rating: 8,
          createdAt: "2020-05-07T10:00:00.000Z",
        },
      ],
    };
    const backup = {
      ...old,
      version: "2.0.0",
      schemaVersion: 2,
      titles: [saved],
      tags: [{ name: tag, color: "teal", createdAt: "2020-05-07T10:00:00.000Z" }],
    };
    /** What a backup that is made now says about the film. */
    const readFilm = async () => {
      const now = await (await page.request.get("/api/export/json")).json();
      const isFilm = ({ externalId }: { externalId: string }) => externalId === film.externalId;
      return {
        version: now.version,
        film: now.titles.find(isFilm),
        tag: now.tags.find(({ name }: { name: string }) => name === tag),
      };
    };
    const dialog = page.getByRole("dialog", { name: "Restore this backup?" });
    const restore = () => dialog.getByRole("button", { name: "Restore" }).click();

    await page.goto("/settings");
    await choose(page, JSON.stringify(backup));
    for (const label of ["Notes", "Tags", "Rewatches"]) {
      await expect(dialog.locator("dl > div", { hasText: label })).toHaveText(`${label}1`);
    }
    await restore();
    await expect(
      page.getByText("Restored 1 title, 1 history entry, 1 tag, and 1 rewatch."),
    ).toBeVisible();
    const first = await readFilm();
    expect(first).toMatchObject({ version: "2.0.0", film: saved, tag: backup.tags[0] });

    await page.goto(`/title/tmdb-${film.externalId}`);
    await waitUntilReady(page);
    const note = page.getByRole("textbox", { name: "Your note" });
    await expect(note).toHaveValue(saved.note);
    await expect(page.getByText("May 6, 2020")).toBeVisible();
    await note.fill("Written later");
    await expect.poll(async () => (await readFilm()).film.note).toBe("Written later");

    // A file from before notes existed leaves the note alone.
    await page.goto("/settings");
    await choose(page, JSON.stringify(old));
    await expect(dialog).toContainText("so yours stay as they are");
    await restore();
    await expect(page.getByText(/^Restored|already matches/)).toBeVisible();
    expect((await readFilm()).film).toMatchObject({ note: "Written later", tags: [tag] });

    await choose(page, JSON.stringify(backup));
    await expect(dialog).toContainText("1 note has changed since this backup");
    await restore();
    await expect(page.getByText("Restored 1 title.")).toBeVisible();
    expect(await readFilm()).toEqual(first);
  });

  test("changes nothing when the file is cancelled, damaged or foreign", async ({ page }) => {
    const restores: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/restore")) restores.push(request.url());
    });
    await page.goto("/settings");
    const text = JSON.stringify(makeBackup());
    const alert = page.getByRole("main").getByRole("alert");

    await choose(page, text.slice(0, 300));
    await expect(alert).toContainText("cannot be read");
    await choose(page, '{"app":"Something else"}');
    await expect(alert).toContainText("not an AkShelf backup");
    await choose(page, text.replace('"WATCHED"', '"SEEN"'));
    await expect(alert).toContainText("damaged");
    await expect(page.getByRole("dialog")).toBeHidden();

    await choose(page, text);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    expect(restores).toEqual([]);
  });

  test("works with the keyboard and fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto("/settings");
    await choose(page, JSON.stringify(makeBackup()), async () => {
      await restoreButton(page).focus();
      await page.keyboard.press("Enter");
    });

    const dialog = page.getByRole("dialog", { name: "Restore this backup?" });
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await expect(dialog.locator(":focus")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(restoreButton(page)).toBeFocused();
  });

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("refuses to restore", async ({ request }) => {
      const response = await request.post("/api/restore", { data: makeBackup() });
      expect(response.status()).toBe(401);
    });
  });
});
