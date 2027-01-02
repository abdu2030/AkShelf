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

/** What is pressed before the page can react is lost, so it is tried again. */
async function openMonth(page: Page) {
  await openIn(page, "Addis Ababa");
  await expect(async () => {
    await page.getByRole("button", { name: "Month", exact: true }).press("Enter");
    await expect(page.getByRole("grid")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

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

  test("the month works with the keyboard alone", async ({ page }) => {
    await openMonth(page);
    const day = page.getByRole("gridcell", { selected: true }).getByRole("button");
    const monthName = page.getByRole("heading", { level: 2 });
    await expect(day).toHaveAttribute("aria-current", "date");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();

    // The episode is in two days, in the next month if need be
    await day.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(day).toBeFocused();
    await expect(day).toHaveAccessibleName(/Jujutsu Kaisen/);
    const link = page.getByRole("link", { name: /Jujutsu Kaisen/ });
    await expect(link).toContainText(/S1 E25.*7:30\sPM/);

    const before = await monthName.innerText();
    await page.keyboard.press("PageDown");
    await expect(monthName).not.toHaveText(before);
    await expect(day).toBeFocused();
    await page.reload();
    await expect(monthName).not.toHaveText(before);

    await page.getByRole("button", { name: "Today" }).press("Enter");
    await expect(day).toBeFocused();
    await expect(day).toHaveAttribute("aria-current", "date");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Jujutsu Kaisen", level: 1 })).toBeVisible();

    // The way back leads to the same day.
    await page.goBack();
    await expect(day).toHaveAccessibleName(/Jujutsu Kaisen/);
  });

  test("a page that stays open overnight asks for the new day, once", async ({ page }) => {
    await page.clock.install({ time: new Date() });
    await openIn(page, "Addis Ababa");
    await page.waitForLoadState("networkidle");
    let asked = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/calendar")) asked += 1;
    });
    await page.clock.runFor("24:00:00");
    await expect.poll(() => asked).toBe(1);
    await page.clock.runFor("10:00");
    expect(asked).toBe(1);
  });

  test("the way to the calendar of the phone leads to the right place", async ({ page }) => {
    await openIn(page, "Addis Ababa");
    await page.getByRole("link", { name: "in the calendar of your phone" }).click();
    await expect(page.getByRole("heading", { name: "Calendar on your phone" })).toBeInViewport();
  });

  test.describe("on a small phone", () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

    test("the month fits, and a day shows its releases", async ({ page }) => {
      await openMonth(page);
      const wider = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await wider()).toBe(0);

      const today = page.getByRole("gridcell").locator("[aria-current=date]");
      if (!(await page.getByRole("button", { name: /: .*Jujutsu Kaisen/ }).count())) {
        // It is in the next month
        await page.getByRole("button", { name: "Next month" }).tap();
        await expect(today).toHaveCount(0);
      }
      await page
        .getByRole("button", { name: /: .*Jujutsu Kaisen/ })
        .first()
        .tap();
      await expect(page.getByRole("link", { name: /Jujutsu Kaisen/ })).toBeInViewport();
      expect(await wider()).toBe(0);
    });
  });
});

test.describe("in Kiritimati", () => {
  // 25 hours ahead of Pago Pago, so it is never the same day in both
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("the month starts with today after a journey", async ({ page, browser }) => {
    const context = await browser.newContext({
      timezoneId: "Pacific/Pago_Pago",
      storageState: await page.context().storageState(),
    });
    await openIn(await context.newPage(), "Pago Pago");
    await context.close();

    await page.goto("/calendar?view=month");
    await expect(page.getByText("Times in Kiritimati")).toBeVisible();
    await expect(
      page.getByRole("gridcell", { selected: true }).getByRole("button"),
    ).toHaveAttribute("aria-current", "date");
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
