import { expect, Page, test } from "playwright/test";
import { addFilm, openDialog } from "./helpers";

/** Opens Quick find from the keyboard. */
async function openWithKeyboard(page: Page) {
  const dialog = await openDialog(page, () => page.keyboard.press("Control+k"));
  await expect(dialog.getByRole("combobox")).toBeFocused();
}

const found = (title: string) => ({
  id: `db-${title}`,
  title,
  type: "ANIME",
  status: "WATCHED",
  posterUrl: null,
});

test.describe("Quick find", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/library");
    await expect(page.getByTestId("library-header")).toBeVisible();
  });

  test("returns focus to the button that opened it", async ({ page }) => {
    const button = page.getByRole("button", { name: /quick find/i }).first();
    const dialog = await openDialog(page, () => button.click({ timeout: 2000 }));
    await expect(dialog.getByRole("combobox")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("opens from the keyboard and goes to the chosen page", async ({ page }) => {
    await openWithKeyboard(page);

    await page.keyboard.type("watchlist");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/watchlist$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("Enter never opens a title that belongs to an earlier text", async ({ page }) => {
    await page.route("**/api/search?**", async (route) => {
      const query = new URL(route.request().url()).searchParams.get("q");
      if (query === "na") {
        await route.fulfill({ json: { onShelf: [found("DNA")], results: [] } });
      }
      // Any other search is still running when Enter is pressed
    });
    await openWithKeyboard(page);

    await page.keyboard.type("na");
    await expect(page.getByRole("option", { name: "DNA" })).toBeVisible();
    await page.keyboard.type("ruto");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=naruto$/);
  });

  test("keeps the chosen entry when results arrive, and the arrow keys after a click", async ({
    page,
  }) => {
    let answer = () => {};
    const canAnswer = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/search?**", async (route) => {
      await canAnswer;
      await route.fulfill({ json: { onShelf: [found("Prehistoric")], results: [] } });
    });
    await openWithKeyboard(page);
    const chosen = page.getByRole("dialog").getByRole("option", { selected: true });

    await page.keyboard.type("histo");
    await expect(chosen).toContainText("History");
    await page.keyboard.press("ArrowDown");
    await expect(chosen).toContainText("See all results");
    answer();
    await expect(page.getByRole("option", { name: "Prehistoric" })).toBeVisible();
    await expect(chosen).toContainText("See all results");

    await page.getByRole("dialog").getByText("Best match").click();
    await page.keyboard.press("ArrowUp");
    await expect(chosen).toContainText("Prehistoric");
  });

  test("finds a title by a word of its note, and a tag", async ({ page }) => {
    const word = `zoë${Date.now()}`;
    const { title } = await addFilm(page, {
      note: `Seen at the lake,\nwith ${word} & <b>friends</b>`,
      tags: [`Lake ${word}`],
    });
    await openWithKeyboard(page);
    const dialog = page.getByRole("dialog");

    await page.keyboard.type(word.replace("ë", "E"));
    const note = dialog.getByRole("group", { name: "In your notes" }).getByRole("option");
    await expect(note).toContainText(title);
    await expect(note).toContainText(`…the lake, with ${word} & <b>friends</b>`);
    await expect(note.locator("mark")).toHaveText(word);
    await expect(dialog.getByText("No titles match")).toBeHidden();

    // The tag comes first, and both can be reached with the keyboard.
    const tag = dialog.getByRole("group", { name: "Your tags" }).getByRole("option");
    await expect(tag).toHaveAttribute("aria-selected", "true");
    await expect(tag).toContainText("1 title");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();

    await openWithKeyboard(page);
    await page.keyboard.type(`lake ${word}`);
    await expect(tag).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/library\?tag=Lake/);
    await expect(page.getByRole("main").getByText(title).first()).toBeVisible();
  });

  test("shows what is on the shelf before the catalogues answer, and keeps it on top", async ({
    page,
  }) => {
    let answer = () => {};
    const canAnswer = new Promise<void>((resolve) => (answer = resolve));
    const item = (title: string, more: object) => ({ ...found(title), externalId: title, ...more });
    const onShelf = [
      item("Spirited Away", { noteMatch: { before: "at the ", match: "lake", after: " house" } }),
    ];
    await page.route("**/api/search?**", async (route) => {
      if (route.request().url().endsWith("&scope=shelf")) {
        await route.fulfill({ json: { onShelf, tags: [], results: [] } });
        return;
      }
      await canAnswer;
      const results = [item("Lake", { id: "tmdb-1", status: null })];
      await route.fulfill({ json: { onShelf, tags: [], results } });
    });
    await openWithKeyboard(page);
    const chosen = page.getByRole("dialog").getByRole("option", { selected: true });

    await page.keyboard.type("lake");
    await expect(chosen).toContainText("Spirited Away");
    await expect(page.getByText("No titles match")).toBeHidden();
    answer();
    await expect(page.getByRole("group", { name: "Titles" }).getByText("Lake")).toBeVisible();
    await expect(chosen).toContainText("Spirited Away");
  });

  test("shows notes also when the catalogues fail, whichever answer is first", async ({ page }) => {
    // A new word every time: only the first few notes with a word are listed.
    const word = `ostrich${Date.now()}`;
    const { title } = await addFilm(page, { note: `The one with the ${word}` });
    let isShelfFirst = true;
    await page.route("**/api/search?**", async (route) => {
      const isShelf = route.request().url().endsWith("&scope=shelf");
      if (isShelf !== isShelfFirst) await new Promise((resolve) => setTimeout(resolve, 1000));
      await (isShelf ? route.continue() : route.abort());
    });
    await openWithKeyboard(page);
    const note = page.getByRole("group", { name: "In your notes" }).getByText(title);
    const problem = page.getByText("Title search is unavailable right now.");

    await page.keyboard.type(word);
    await expect(note).toBeVisible();
    await expect(problem).toBeVisible();
    isShelfFirst = false;
    await page.getByRole("dialog").getByRole("combobox").fill(`the ${word}`);
    await expect(problem).toBeHidden();
    await expect(problem).toBeVisible();
    await expect(note).toBeVisible();
  });

  test("does not open on top of another dialog", async ({ page }) => {
    await page.goto("/history");
    await openWithKeyboard(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /clear history/i }).click();
    await expect(page.getByRole("dialog")).toHaveCount(1);

    await page.keyboard.press("Control+k");
    await page.waitForTimeout(500);
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  });
});
