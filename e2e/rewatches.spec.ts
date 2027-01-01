import { expect, test, type Page } from "playwright/test";
import { addFilm } from "./helpers";

const FIRST = { watchedAt: "2024-05-03T00:00:00.000Z" };

const timeline = (page: Page) => page.getByRole("list", { name: /^When you watched/ });
const opener = (page: Page) => page.getByRole("button", { name: "Log a rewatch" });
const form = (page: Page) => page.getByRole("form", { name: /^Log a rewatch of/ });

/** Runs something that changes the shelf, and waits until the server has saved it. */
async function save(page: Page, act: () => Promise<unknown>) {
  const saved = page.waitForResponse((response) => response.request().method() === "POST");
  await act();
  await (await saved).finished();
}

async function open(page: Page, url: string) {
  await page.goto(url);
  // Until the page has taken over, a click does nothing.
  await expect(async () => {
    await opener(page).click();
    await expect(form(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test("a rewatch is logged by keyboard, survives a reload and can be taken back", async ({
  page,
}) => {
  const { url } = await addFilm(page, FIRST);
  await open(page, url);
  await expect(page.getByText("Watched once")).toBeVisible();

  const date = form(page).getByLabel("Date");
  await expect(date).toBeFocused();
  await expect(date).not.toHaveValue("");
  await date.fill("2025-12-12");
  await form(page).getByLabel("Rating this time").fill("9.5");
  await save(page, () => page.keyboard.press("Enter"));

  await expect(form(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  const expectBoth = async () => {
    await expect(page.getByText("Watched 2 times")).toBeVisible();
    await expect(timeline(page).getByRole("listitem")).toHaveText([
      /May 3, 2024\s*First watch/,
      /1 year 7 months later\s*Dec 12, 2025\s*Rewatch\s*9\.5/,
    ]);
  };
  await expectBoth();
  await page.reload();
  await expectBoth();

  const remove = page.getByRole("button", { name: "Remove the rewatch: Dec 12, 2025" });
  await expect(async () => {
    await remove.click({ timeout: 1000 });
    await expect(page.getByText("Watched once")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await save(page, () => page.getByRole("button", { name: "Undo" }).click());
  await expectBoth();

  await page.goto("/history");
  await expect(page.getByText("Logged a rewatch").first()).toBeVisible();
});

test("a rewatch cannot be before the first watch or in the future", async ({ page }) => {
  const { url } = await addFilm(page, FIRST);
  await open(page, url);
  const submit = form(page).getByRole("button", { name: "Save rewatch" });

  await form(page).getByLabel("Date").fill("2024-05-02");
  await submit.click();
  await expect(form(page).getByRole("alert")).toContainText("before your first watch on May 3");
  await form(page).getByLabel("Date").fill("9998-01-01");
  await submit.click();
  await expect(form(page).getByRole("alert")).toContainText("in the future");
  await form(page).getByLabel("Date").fill("");
  await form(page).getByLabel("Rating this time").fill("11");
  await submit.click();
  await expect(form(page).getByRole("alert")).toContainText("from 1 to 10");

  await form(page).getByLabel("Rating this time").fill("");
  await save(page, () => submit.click());
  await expect(timeline(page).getByRole("listitem").last()).toHaveText(/Date unknown\s*Rewatch/);
});

test("the first watch date stays unless it is changed by hand", async ({ page }) => {
  const { url, title } = await addFilm(page, FIRST);
  await open(page, url);
  await page.keyboard.press("Escape");
  const finished = (date: string) => page.getByText(`Finished: ${date}`);

  // Marked as unwatched to see it again, and then as watched
  for (const now of ["unwatched", "watched"]) {
    const button = page.getByRole("button", { name: `Mark ${title} as ${now}` }).first();
    await save(page, () => button.click());
    await expect(button).toBeHidden();
  }
  await page.reload();
  await expect(finished("May 3, 2024")).toBeVisible();

  // Typed digit by digit. Half a date, or a year such as 0002, is never saved.
  const edit = page.getByRole("button", { name: "Edit watch dates" });
  const field = page.getByLabel("Completed / Finished");
  await expect(async () => {
    await edit.click();
    await expect(field).toBeVisible({ timeout: 1000 });
  }).toPass();
  await field.focus();
  await page.keyboard.type("0615", { delay: 50 });
  await page.reload();
  await expect(finished("May 3, 2024")).toBeVisible();
  await expect(async () => {
    await edit.click();
    await expect(field).toBeVisible({ timeout: 1000 });
  }).toPass();
  await field.focus();
  await page.keyboard.type("06152023", { delay: 50 });
  await save(page, () => page.keyboard.press("Enter"));
  await expect(finished("Jun 15, 2023")).toBeVisible();

  // And it can be taken back
  await save(page, () => page.getByRole("button", { name: "Undo" }).click());
  await expect(finished("May 3, 2024")).toBeVisible();
  await page.reload();
  await expect(finished("May 3, 2024")).toBeVisible();
});
