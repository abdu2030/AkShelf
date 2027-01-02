import { expect, test, type Page } from "playwright/test";
import { addFilm, waitUntilReady } from "./helpers";

const FIRST = "2024-05-03T00:00:00.000Z";
/** The server may need a while on a busy computer. */
const SAVED = { timeout: 15_000 };

const box = (page: Page) => page.getByRole("checkbox", { name: /^Mark Film/ });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const status = (page: Page) => page.getByRole("button", { name: /^Change watch status/ });
const removeFromShelf = async (page: Page) => {
  await status(page).click();
  await page.getByRole("menuitem", { name: "Remove from Shelf" }).click();
};

test("marking a film as unwatched can be undone, also after the connection was lost", async ({
  page,
  context,
}) => {
  const { url } = await addFilm(page, { watchedAt: FIRST });
  await page.goto(url);
  await waitUntilReady(page);

  await box(page).click();
  await undo(page).hover(SAVED);
  await expect(status(page)).toHaveAccessibleName(/Plan to Watch$/);

  await context.setOffline(true);
  await undo(page).click();
  await expect(page.getByText("Could not undo. Check your connection.")).toBeVisible();
  await expect(box(page)).not.toBeChecked();
  await context.setOffline(false);
  await page.getByRole("alert").getByRole("button", { name: "Try again" }).click();
  await expect(box(page)).toBeChecked();
  await expect(status(page)).toHaveAccessibleName(/Watched$/, SAVED);

  await page.reload();
  await expect(box(page)).toBeChecked();
  await expect(page.getByText("Watched: May 3, 2024")).toBeVisible();
});

test("the button beside the status can be undone too", async ({ page }) => {
  const { url, title } = await addFilm(page, { status: "ON_HOLD" });
  await page.goto(url);
  await waitUntilReady(page);

  await page.getByRole("button", { name: `Mark Watched: ${title}` }).click();
  await undo(page).click(SAVED);
  await expect(status(page)).toHaveAccessibleName(/On Hold$/, SAVED);
  await page.reload();
  await expect(status(page)).toHaveAccessibleName(/On Hold$/);
  await expect(page.getByText("No dates logged")).toBeVisible();
});

test("undo leaves a film on the shelf that was given a note since", async ({ page }) => {
  const { url } = await addFilm(page);
  await page.goto(url);
  await waitUntilReady(page);
  // Nothing was added to it, so it goes without a question.
  await removeFromShelf(page);
  await expect(page.getByText("Not on your shelf yet")).toBeVisible(SAVED);

  await box(page).click();
  await undo(page).hover(SAVED);
  await waitUntilReady(page);
  const note = page.getByRole("textbox", { name: /^Your note/ });
  await note.fill("Seen with Anna");
  await expect(page.getByTestId("note-state")).toHaveText("Saved", SAVED);
  await undo(page).click();
  await expect(status(page)).toHaveAccessibleName(/Plan to Watch$/, SAVED);
  await expect(box(page)).not.toBeChecked();
  await expect(note).toHaveValue("Seen with Anna");
});

test("removing a title asks before its tags and rewatches are deleted", async ({ page }) => {
  const { url, title } = await addFilm(page, {
    watchedAt: FIRST,
    tags: ["Cosy", "Rainy day"],
    rewatches: [{ watchedAt: "2025-12-12T00:00:00.000Z", rating: 9.5 }],
  });
  await page.goto(url);
  await waitUntilReady(page);

  await removeFromShelf(page);
  const dialog = page.getByRole("dialog", { name: "Remove it with everything you added?" });
  await expect(dialog).toContainText(
    `Removing ${title} from your shelf also deletes its 2 tags and 1 rewatch.`,
    SAVED,
  );
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByText("Watched 2 times")).toBeVisible();

  await removeFromShelf(page);
  await dialog.getByRole("button", { name: "Remove everything" }).click(SAVED);
  await expect(page.getByText("Not on your shelf yet")).toBeVisible(SAVED);
});
