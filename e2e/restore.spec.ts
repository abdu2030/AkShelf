import { expect, test, type FileChooser, type Page } from "playwright/test";

/** A backup with one film that no catalogue has, so that the other tests are not affected. */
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
