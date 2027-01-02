import { expect, test, type Locator, type Page } from "playwright/test";

const strip = (page: Page) => page.getByRole("region", { name: "Out now" });
const cardOf = (page: Page, title: string) =>
  strip(page).getByRole("listitem").filter({ hasText: title });

/** What is pressed before the page can react is lost, so it is tried again until the button goes. */
async function pressUntilGone(button: Locator) {
  await expect(async () => {
    if (await button.isVisible()) await button.press("Enter", { timeout: 2000 });
    await expect(button).toBeHidden({ timeout: 8000 });
  }).toPass({ timeout: 40_000 });
}

test.beforeEach(({ page }) => page.goto("/"));

test("one click marks the next episode, and Undo brings it back", async ({ page }) => {
  const card = cardOf(page, "Shōgun");
  await expect(card).toContainText(/S1 E7.*2 episodes out/);

  await pressUntilGone(card.getByRole("button", { name: "Mark S1 E7 of Shōgun as watched" }));
  await expect(card).toContainText(/S1 E8.*Yesterday.*1 episode out/);
  // The next one is a key away.
  await expect(card.getByRole("button", { name: /S1 E8/ })).toBeFocused();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText(/S1 E7.*2 episodes out/, { timeout: 15_000 });
  await page.reload();
  await expect(card).toContainText("S1 E7");
});

test("a series goes with its last episode that is out, and can come back", async ({ page }) => {
  const card = cardOf(page, "Demon Slayer");
  await expect(card).toContainText("1 episode out");
  await pressUntilGone(card.getByRole("button", { name: /^Mark/ }));
  await expect(card).toHaveCount(0);
  // Nobody has to start again at the top of the page.
  await expect(cardOf(page, "Shōgun").getByRole("button")).toBeFocused();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("S1 E1", { timeout: 15_000 });
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("the strip scrolls by itself, and a card opens its title", async ({ page }) => {
    await expect(strip(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const list = strip(page).getByRole("list");
    expect(await list.evaluate((rail) => rail.scrollWidth - rail.clientWidth)).toBeGreaterThan(100);

    await cardOf(page, "Shōgun").getByRole("link").tap();
    await expect(page.getByRole("heading", { name: "Shōgun", level: 1 })).toBeVisible();
  });
});
