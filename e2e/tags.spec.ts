import { expect, test, type Page } from "playwright/test";
import { addFilm, waitUntilReady } from "./helpers";

const field = (page: Page) => page.getByRole("combobox", { name: /^Tags on/ });
const chip = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

/** Opens a page once a tag added to it is saved, which the answer to the action tells. */
async function save(page: Page, act: () => Promise<void>) {
  const answer = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && "next-action" in response.request().headers(),
  );
  await act();
  expect((await answer).ok()).toBe(true);
}

test("tags are added, coloured and removed by keyboard alone", async ({ page }) => {
  // Tags are shared by all titles, so this run gets its own.
  const cosy = `Cosy ${Date.now()}`;
  const { url } = await addFilm(page);
  await page.goto(url);
  await expect(field(page)).toBeEditable();

  // From the top of the page to the field
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(field(page)).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0] });

  await page.keyboard.type(cosy.toLowerCase());
  await expect(page.getByRole("option", { name: `Add “${cosy.toLowerCase()}”` })).toBeVisible();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveValue("");

  await page.keyboard.type(cosy);
  await save(page, () => page.keyboard.press("Enter"));
  await expect(chip(page, cosy)).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");

  // Colour: back past the cross and the name to the dot, open, two steps to the right
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("link", { name: cosy })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  const dot = page.getByRole("button", { name: `Colour of ${cosy}` });
  await expect(dot).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "No colour" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await save(page, () => page.keyboard.press("Enter"));
  await expect(dot).toBeFocused();
  await expect(chip(page, cosy)).toHaveAttribute("data-tag-color", "orange");

  await page.reload();
  await expect(chip(page, cosy)).toHaveAttribute("data-tag-color", "orange");

  await page.getByRole("button", { name: `Remove tag ${cosy}` }).focus();
  await save(page, () => page.keyboard.press("Enter"));
  await expect(chip(page, cosy)).toBeHidden();
  await expect(field(page)).toBeFocused();
  await page.reload();
  await expect(field(page)).toBeVisible();
  await expect(chip(page, cosy)).toBeHidden();
});

test("tags of other titles are suggested while typing", async ({ page }) => {
  const run = Date.now();
  const [first, second] = [await addFilm(page), await addFilm(page)];
  await page.goto(first.url);
  for (const name of [`${run} Rainy day`, `${run} Rainbow`]) {
    await field(page).fill(name);
    await save(page, () => field(page).press("Enter"));
  }

  await page.goto(second.url);
  await waitUntilReady(page);
  await field(page).pressSequentially(`${run} rain`);
  // What was typed comes first, so that Enter never adds something else
  await expect(page.getByRole("option")).toHaveText([
    `Add “${run} rain”`,
    `${run} Rainbow1 title`,
    `${run} Rainy day1 title`,
  ]);
  await field(page).press("ArrowDown");
  await field(page).press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toContainText("Rainy day");
  await save(page, () => field(page).press("Enter"));
  await expect(chip(page, `${run} Rainy day`)).toBeVisible();

  // The same tag in another spelling is not a second one
  await field(page).fill(`${run} RAINY day`);
  await expect(page.getByText("is already on this title")).toBeVisible();
  await field(page).press("Enter");
  await expect(chip(page, String(run))).toHaveCount(1);
});

test("a tag opens the library with only its titles", async ({ page }) => {
  const name = `C++ & co ${Date.now()}`;
  const [tagged, other] = [await addFilm(page), await addFilm(page)];
  await page.goto(tagged.url);
  await field(page).fill(name);
  await save(page, () => field(page).press("Enter"));

  await page.getByRole("link", { name }).click();
  const cards = page.getByTestId("media-card");
  const filter = page.getByRole("group", { name: "Filter by tag" }).getByRole("button", { name });
  const expectFiltered = async () => {
    await expect(filter).toHaveAttribute("aria-pressed", "true");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(tagged.title);
  };
  await expectFiltered();
  expect(new URL(page.url()).searchParams.get("tag")).toBe(name);

  // The link alone is enough, such as a bookmark
  await page.goto(page.url());
  await expectFiltered();

  await filter.click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(cards.filter({ hasText: other.title })).toBeVisible();

  // Back from the title page to the same view
  await page.goto(`/library?tag=${encodeURIComponent(name)}`);
  await cards.getByRole("link", { name: tagged.title }).first().click();
  await expect(field(page)).toBeEditable();
  await save(page, () => page.getByRole("button", { name: `Remove tag ${name}` }).click());
  await page.goBack();
  await expect(page.getByText(`No title is tagged “${name}”`)).toBeVisible();
  await page.getByTestId("empty-reset-all-button").click();
  await expect(cards.filter({ hasText: tagged.title })).toBeVisible();
});

test("a tag that cannot be saved is taken back", async ({ page, context }) => {
  const { url } = await addFilm(page);
  await page.goto(url);
  await expect(field(page)).toBeEditable();
  await context.setOffline(true);
  await field(page).fill("Not saved");
  await field(page).press("Enter");
  await expect(page.getByText("Could not save the tag")).toBeVisible();
  await expect(chip(page, "Not saved")).toBeHidden();
  await expect(field(page)).toHaveValue("Not saved");

  // The session ended in the meantime
  await context.setOffline(false);
  await context.clearCookies();
  await field(page).press("Enter");
  await expect(page.getByText("You are signed out. Sign in to save your changes.")).toBeVisible();
  await expect(chip(page, "Not saved")).toBeHidden();
});
