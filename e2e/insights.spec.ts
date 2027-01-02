import { expect, test, type Page } from "playwright/test";
import { addFilm } from "./helpers";

const card = (page: Page, name: string) => page.getByRole("region", { name });

/** A year in which no other test watches anything */
const newYear = () => 1900 + Math.floor(Math.random() * 99);

/** Two films on two days, one of them of unknown length */
async function addYear(page: Page) {
  const year = newYear();
  await addFilm(page, { watchedAt: `${year}-12-30T00:00:00.000Z`, runtime: 125 });
  await addFilm(page, { watchedAt: `${year}-12-31T00:00:00.000Z` });
  return year;
}

async function expectYear(page: Page, year: number) {
  await expect(page).toHaveURL(`/insights?year=${year}`);
  await expect(page.getByRole("radio", { name: String(year) })).toBeChecked();
  await expect(card(page, "Time watched")).toContainText(/2\s*hours\s*5\s*min/);
  await expect(card(page, "Time watched")).toContainText("1 film is missing from this time");
  await expect(card(page, "Films")).toContainText("2");
  await expect(card(page, "Longest streak")).toContainText(`Dec 30, ${year} – Dec 31, ${year}`);
  await expect(card(page, "Current streak")).toContainText(`${year} is over.`);
}

/** What is pressed before the page can react is lost, so it is tried again. */
async function choose(page: Page, year: number | "All time") {
  const choice = page.getByRole("radio", { name: String(year) });
  await expect(async () => {
    await choice.focus();
    await page.keyboard.press("Space");
    await expect(choice).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}

test("a year is chosen with the keyboard, without asking the server, and stays after a reload", async ({
  page,
}) => {
  const year = await addYear(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Insights" }).first().click();
  await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
  await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
  await page.waitForLoadState("networkidle");

  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await choose(page, year);
  await expectYear(page, year);
  await expect(page.getByRole("status").filter({ hasText: `${year}:` })).toHaveText(
    `${year}: 2 hours, 2 films, 0 episodes`,
  );
  expect(asked.filter((url) => url.includes("/insights"))).toEqual([]);

  // The arrow keys move on, and back.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: String(year) })).not.toBeChecked();
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expectYear(page, year);

  await page.reload();
  await expectYear(page, year);
  // The link in the menu leads to all time again.
  await page.getByRole("link", { name: "Insights" }).first().click();
  await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
});

test("the digits that can be seen are the number that is read", async ({ page }) => {
  const year = await addYear(page);
  await page.goto("/insights");
  await choose(page, year);
  await expectYear(page, year);
  const seen = () =>
    card(page, "Time watched").evaluate((element) =>
      [...element.querySelectorAll(".rolling-digit")]
        .map((digit) => {
          const strip = digit.firstElementChild!;
          const moved = digit.getBoundingClientRect().top - strip.getBoundingClientRect().top;
          return (moved / digit.getBoundingClientRect().height).toFixed(1);
        })
        .join(" "),
    );
  await expect.poll(seen).toBe("2.0 5.0");
});

test("a film that is marked as watched counts at once", async ({ page }) => {
  await addFilm(page, { watchedAt: new Date().toISOString(), runtime: 90 });
  await page.goto("/insights");
  await expect(card(page, "Current streak")).toContainText(
    "You have watched something today already.",
  );
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("everything fits, and a year far away is in view", async ({ page }) => {
    const year = await addYear(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Insights", exact: true }).tap();
    await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
    await page.goto(`/insights?year=${year}`);
    await expectYear(page, year);
    await expect(page.locator("label").filter({ hasText: String(year) })).toBeInViewport({
      ratio: 1,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBe(0);
  });
});
