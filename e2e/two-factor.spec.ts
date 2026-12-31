import { expect, test, type Browser } from "playwright/test";
import { codeAt } from "../src/lib/auth/totp";
import { AUTH_FILE, OWNER_EMAIL, OWNER_PASSWORD } from "./helpers";

/** The bytes of a secret as an authenticator app reads it. */
function fromBase32(text: string): Buffer {
  const bits = [...text]
    .map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter))
    .map((value) => value.toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

/** Another browser, which has typed the right password and is asked for a code. */
async function typePassword(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', OWNER_EMAIL);
  await page.fill('input[name="password"]', OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "One more step" })).toBeVisible();
  return page;
}

// Goes through everything at once: while it is on, no other test could sign in.
test("two-factor sign-in, from setting it up to turning it off", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Two-factor sign-in" })).toBeVisible();
  const needsKey = page.getByText("add ENCRYPTION_KEY to the settings of your server");
  test.skip(await needsKey.isVisible(), "The server under test has no ENCRYPTION_KEY");

  const dialog = page.getByRole("dialog");
  const password = dialog.getByLabel("Current password");
  // Repeated, because the button does nothing until the page is interactive
  await expect(async () => {
    await page.getByRole("button", { name: "Set up" }).click({ timeout: 2000 });
    await expect(password).toBeFocused({ timeout: 2000 });
  }).toPass();
  await password.fill(OWNER_PASSWORD);
  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByRole("img", { name: /QR code/ })).toBeVisible();
  await dialog.getByText("I cannot scan it").click();
  const secret = fromBase32((await dialog.locator("code").innerText()).replace(/\s/g, ""));
  const step = Math.floor(Date.now() / 30_000);
  const code = codeAt(secret, step);

  const wrongCode = code.replace(/\d/g, (digit) => String(9 - Number(digit)));
  await dialog.getByLabel("Code from the app").fill(wrongCode);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("alert")).toContainText("did not work");
  await dialog.getByLabel("Code from the app").fill(code);
  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByRole("listitem")).toHaveCount(10);
  const recoveryCode = await dialog.getByRole("listitem").first().innerText();
  const turnOn = dialog.getByRole("button", { name: "Turn on" });
  await expect(turnOn).toBeDisabled();
  await dialog.getByLabel("I have saved these codes").check();
  await turnOn.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("10 recovery codes are left.")).toBeVisible();
  // Turning it on replaced the cookie, which the tests after this one need.
  await page.context().storageState({ path: AUTH_FILE });

  const withApp = await typePassword(browser);
  const codeField = withApp.getByLabel("Code from your authenticator app");
  await expect(codeField).toBeFocused();
  await codeField.fill(code);
  await withApp.keyboard.press("Enter");
  await expect(withApp.getByText("Each code works only once")).toBeVisible();
  // The next one is accepted already, so there is no need to wait for it.
  await codeField.fill(codeAt(secret, step + 1));
  await withApp.keyboard.press("Enter");
  await expect(withApp).not.toHaveURL(/login/);

  const withoutPhone = await typePassword(browser);
  await withoutPhone.getByRole("button", { name: "Use a recovery code" }).click();
  await withoutPhone.getByLabel("Recovery code").fill(recoveryCode);
  await withoutPhone.keyboard.press("Enter");
  await expect(withoutPhone).not.toHaveURL(/login/);

  const again = await typePassword(browser);
  await again.getByRole("button", { name: "Use a recovery code" }).click();
  await again.getByLabel("Recovery code").fill(recoveryCode);
  await again.keyboard.press("Enter");
  await expect(again.getByText("That recovery code did not work.")).toBeVisible();

  await page.reload();
  await expect(page.getByText("9 recovery codes are left.")).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "Turn off" }).click({ timeout: 2000 });
    await expect(password).toBeFocused({ timeout: 2000 });
  }).toPass();
  await password.fill(OWNER_PASSWORD);
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Set up" })).toBeVisible();
});
