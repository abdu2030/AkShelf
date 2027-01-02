import { expect, test, type Locator, type Page } from "playwright/test";

const regionOf = (page: Page, name: string) => page.getByRole("region", { name });
const offerOf = (page: Page) =>
  regionOf(page, "Back with new episodes").getByRole("listitem").filter({ hasText: "Arcane" });

/** What is pressed before the page can react is lost, so it is tried again until the button goes. */
async function pressUntilGone(button: Locator) {
  await expect(async () => {
    if (await button.isVisible()) await button.press("Enter", { timeout: 2000 });
    await expect(button).toBeHidden({ timeout: 8000 });
  }).toPass({ timeout: 40_000 });
}

const readStatus = async (page: Page) => {
  const backup = await (await page.request.get("/api/export/json")).json();
  return backup.titles.find(({ title }: { title: string }) => title === "Arcane").status;
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(offerOf(page)).toContainText(/Season 2 has started.*3 episodes out/);
});

test("a finished series goes on only after a click, and Undo brings the offer back", async ({
  page,
}) => {
  expect(await readStatus(page)).toBe("WATCHED");
  await pressUntilGone(offerOf(page).getByRole("button", { name: "Resume Arcane" }));
  expect(await readStatus(page)).toBe("WATCHING");
  const outNow = regionOf(page, "Out now").getByRole("listitem").filter({ hasText: "Arcane" });
  await expect(outNow).toContainText("S2 E1");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(offerOf(page)).toBeVisible({ timeout: 15_000 });
  await expect(outNow).toHaveCount(0);
  expect(await readStatus(page)).toBe("WATCHED");
});

test("a skipped season is not offered again, and the series stays watched", async ({ page }) => {
  const asksForArcane = async () =>
    (await (await page.request.get("/")).text()).includes("Resume Arcane");
  expect(await asksForArcane()).toBe(true);

  await pressUntilGone(offerOf(page).getByRole("button", { name: "Skip season 2 of Arcane" }));
  expect(await asksForArcane()).toBe(false);
  expect(await readStatus(page)).toBe("WATCHED");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(offerOf(page)).toBeVisible({ timeout: 15_000 });
});
