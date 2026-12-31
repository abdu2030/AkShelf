import { expect, test, type Browser } from "playwright/test";
import { OWNER_EMAIL, OWNER_PASSWORD } from "./helpers";

const PHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1";

/** Signs in on another device. */
async function signInOnPhone(browser: Browser) {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    userAgent: PHONE,
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', OWNER_EMAIL);
  await page.fill('input[name="password"]', OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  return page;
}

// Not "Sign out all others": that would also sign out tests that run at the same time.
test("a device can be signed out from the security page, and the log says so", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const phone = await signInOnPhone(browser);

  await page.goto("/settings");
  await page.getByRole("link", { name: "Open security" }).click();
  await expect(page).toHaveURL(/\/settings\/security$/);
  await expect(page.getByText("This device", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();

  const signOut = page.getByRole("button", { name: /^Sign out Safari on iPhone/ }).first();
  await signOut.click();
  const message = page.getByText("Safari on iPhone has been signed out.");
  await expect(message).toBeVisible({ timeout: 15_000 });
  const entry = page.getByRole("listitem").filter({ hasText: "Device signed out from this page" });
  await expect(entry.first()).toContainText("Safari on iPhone");

  await phone.goto("/library");
  await expect(phone).toHaveURL(/\/login\?callbackUrl=%2Flibrary$/);
  await phone.context().close();
});
