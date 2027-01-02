import { expect, test, type Page } from "playwright/test";
import { addSeries, waitUntilReady } from "./helpers";

const at = (day: string) => `${day}T20:15:30.123Z`;
const PARTLY = { "1:1": at("2024-04-01"), "1:3": at("2024-04-20"), "2:2": at("2024-06-02") };
const ALL = {
  ...PARTLY,
  "1:2": at("2024-04-09"),
  "2:1": at("2024-06-01"),
  "2:3": at("2024-06-03"),
};

/** The server may need a while on a busy computer. */
const SAVED = { timeout: 15_000 };

/** Everything that is saved about the progress of a series. */
async function readSaved(page: Page, externalId: string) {
  const backup = await (await page.request.get("/api/export/json")).json();
  const isSeries = (item: { externalId: string }) => item.externalId === externalId;
  const { status, startedAt, watchedAt } = backup.titles.find(isSeries) ?? {};
  const ticked = backup.episodes
    .filter(isSeries)
    .map((e: { seasonNumber: number; episodeNumber: number; watchedAt: string }) =>
      [`${e.seasonNumber}:${e.episodeNumber}`, e.watchedAt].join(" "),
    )
    .sort();
  return { status, startedAt, watchedAt, ticked };
}

for (const { name, entry, ticked, press } of [
  ...["Mark Season Watched", "Mark Series Watched", "Mark Episode 2 as watched"].map((press) => ({
    name: `"${press}" in a series that is partly watched`,
    entry: { status: "ON_HOLD", startedAt: at("2024-04-01") },
    ticked: PARTLY,
    press,
  })),
  ...["Reset Season", "Reset Series", "Mark Episode 2 as unwatched"].map((press) => ({
    name: `"${press}" in a series that is finished`,
    entry: { status: "WATCHED", startedAt: at("2024-04-01"), watchedAt: at("2024-06-03") },
    ticked: ALL,
    press,
  })),
]) {
  test(`undo of ${name} brings everything back`, async ({ page }) => {
    const { url, externalId } = await addSeries(page, entry, ticked);
    const before = await readSaved(page, externalId);
    expect(before.ticked).toHaveLength(Object.keys(ticked).length);

    await page.goto(url);
    await waitUntilReady(page);
    const button = page
      .getByRole("button", { name: press })
      .or(page.getByRole("checkbox", { name: press }));
    await button.click();
    await expect(button).toBeHidden();
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toBeVisible(SAVED);
    // The message stays while the mouse is on it.
    await undo.hover();
    expect(await readSaved(page, externalId)).not.toEqual(before);

    await undo.click();
    await expect(button).toBeVisible();
    await expect.poll(() => readSaved(page, externalId), SAVED).toEqual(before);
    await page.reload();
    await expect(button).toBeVisible();
  });
}

test("a series of 1,100 episodes can be marked as watched, and back", async ({ page }) => {
  const entry = { status: "WATCHING", startedAt: at("2024-04-01") };
  const { url, externalId } = await addSeries(page, entry, PARTLY, 550);
  const before = await readSaved(page, externalId);
  await page.goto(url);
  await waitUntilReady(page);

  await page.getByRole("button", { name: "Mark Series Watched" }).click();
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.hover(SAVED);
  const after = await readSaved(page, externalId);
  expect(after.status).toBe("WATCHED");
  expect(after.ticked).toHaveLength(1100);
  expect(after.ticked).toEqual(expect.arrayContaining(before.ticked));

  await undo.click();
  await expect.poll(() => readSaved(page, externalId), SAVED).toEqual(before);
});

test("an undo that cannot be saved says so, and works when it is tried again", async ({
  page,
  context,
}) => {
  const { url, externalId } = await addSeries(
    page,
    { status: "WATCHED", startedAt: at("2024-04-01"), watchedAt: at("2024-06-03") },
    ALL,
  );
  const before = await readSaved(page, externalId);
  await page.goto(url);
  await waitUntilReady(page);
  const reset = page.getByRole("button", { name: "Reset Series" });
  await reset.click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible(SAVED);

  await context.setOffline(true);
  await undo.click();
  await expect(page.getByText("Could not undo. Check your connection.")).toBeVisible();
  // The page shows what is saved, not what was hoped for.
  await expect(reset).toBeHidden();

  await context.setOffline(false);
  await page.getByRole("alert").getByRole("button", { name: "Try again" }).click();
  await expect(reset).toBeVisible();
  await expect.poll(() => readSaved(page, externalId), SAVED).toEqual(before);
});

test("the menu of an episode and the undo are never covered by other parts of the page", async ({
  page,
}) => {
  const { url, externalId } = await addSeries(page, { status: "WATCHING" }, PARTLY);
  const before = await readSaved(page, externalId);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(url);
  await waitUntilReady(page);
  await page.getByRole("button", { name: "More options for Episode 2" }).click();
  await page.getByRole("menuitem", { name: "Mark episodes 1 to 2 as watched" }).click();
  await expect(page.getByText("Watched episodes 1 to 2.")).toBeVisible(SAVED);

  const undo = page.getByRole("button", { name: "Undo" });
  await undo.hover();
  const isCovered = () =>
    undo.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return !button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let top = 0; top < pageHeight; top += 150) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
    expect(await isCovered(), `scrolled to ${top}`).toBe(false);
  }
  await undo.click();
  await expect.poll(() => readSaved(page, externalId), SAVED).toEqual(before);
});
