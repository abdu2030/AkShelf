import { expect, test } from "playwright/test";
import { codeAt } from "../src/lib/auth/totp";
import { OWNER_PASSWORD } from "./helpers";

/** The bytes of a secret as an authenticator app reads it. */
function fromBase32(text: string): Buffer {
  const bits = [...text]
    .map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter))
    .map((value) => value.toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

test("connects an authenticator app in Settings and removes it again", async ({ page }) => {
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
  const key = (await dialog.locator("code").innerText()).replace(/\s/g, "");
  const code = codeAt(fromBase32(key), Math.floor(Date.now() / 30_000));

  const wrongCode = code.replace(/\d/g, (digit) => String(9 - Number(digit)));
  await dialog.getByLabel("Code from the app").fill(wrongCode);
  await dialog.getByRole("button", { name: "Connect" }).click();
  await expect(dialog.getByRole("alert")).toContainText("did not work");

  await dialog.getByLabel("Code from the app").fill(code);
  await dialog.getByRole("button", { name: "Connect" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("App connected")).toBeVisible();

  await page.getByRole("button", { name: "Remove app" }).click();
  await password.fill(OWNER_PASSWORD);
  await dialog.getByRole("button", { name: "Remove app" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Set up" })).toBeVisible();
});
