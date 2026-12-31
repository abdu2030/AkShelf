import { expect, Page, test } from "playwright/test";

/** Opens Quick find from the keyboard. A key pressed before the page listens is lost: try again. */
async function openWithKeyboard(page: Page) {
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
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
    await button.click();
    await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused();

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
