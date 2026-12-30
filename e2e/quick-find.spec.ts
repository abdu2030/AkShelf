import { expect, test } from "playwright/test";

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
    // A key pressed in the instant before the page starts listening is lost, so try again
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });

    await page.keyboard.type("watchlist");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/watchlist$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
