import { expect, test, type Page } from "playwright/test";

// The sample data has an episode at 16:30 in UTC in two days, and one with only a date in four.
// It is not made in the minute in which the day changes, so this is the same day there.
const openIn = async (page: Page, city: string) => {
  await page.goto("/calendar");
  await expect(page.getByText(`Times in ${city}`)).toBeVisible();
};

/** The day that a title is listed under first, such as "2026-12-31". */
const firstDayOf = (page: Page, title: string) =>
  page
    .getByRole("region")
    .filter({ has: page.getByRole("link", { name: new RegExp(title) }) })
    .first()
    .getByRole("heading")
    .locator("time")
    .getAttribute("datetime");

const daysBetween = (from: string | null, to: string | null) =>
  (Date.parse(to!) - Date.parse(from!)) / (24 * 60 * 60 * 1000);

test.describe("in Addis Ababa", () => {
  test.use({ timezoneId: "Africa/Addis_Ababa" });

  test("the calendar lists what comes out, and opens it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Calendar" }).first().click();
    await expect(page.getByRole("heading", { name: "Calendar", level: 1 })).toBeVisible();
    await expect(page.getByText("Times in Addis Ababa (GMT+3)")).toBeVisible();

    const episode = page.getByRole("link", { name: /Jujutsu Kaisen/ }).first();
    await expect(episode).toContainText(/S1 E25.*7:30\sPM/);
    // Only the day is known, so there is no time
    const season = page.getByRole("link", { name: /Severance/ }).first();
    await expect(season).toContainText("S3 E1–2 (2 episodes)");
    await expect(season).not.toContainText(/[AP]M/);

    await episode.click();
    await expect(page.getByRole("heading", { name: "Jujutsu Kaisen", level: 1 })).toBeVisible();
  });
});

test.describe("in Tokyo", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("an episode of the night is on the next day", async ({ page, browser }) => {
    await openIn(page, "Tokyo");
    await expect(page.getByRole("link", { name: /Jujutsu Kaisen/ }).first()).toContainText(
      /1:30\sAM/,
    );
    const episodeInTokyo = await firstDayOf(page, "Jujutsu Kaisen");
    const seasonInTokyo = await firstDayOf(page, "Severance");

    // The page follows the device that opens it
    const context = await browser.newContext({
      timezoneId: "America/Los_Angeles",
      storageState: await page.context().storageState(),
    });
    const other = await context.newPage();
    await openIn(other, "Los Angeles");
    expect(daysBetween(await firstDayOf(other, "Jujutsu Kaisen"), episodeInTokyo)).toBe(1);
    expect(daysBetween(await firstDayOf(other, "Severance"), seasonInTokyo)).toBe(0);
    await context.close();
  });
});
