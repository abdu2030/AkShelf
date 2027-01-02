import { expect, test } from "playwright/test";
import { openDialog } from "./helpers";

test("a calendar app gets the releases until the link is renewed or turned off", async ({
  page,
  playwright,
}) => {
  // A calendar app, which knows nothing but the link
  const app = await playwright.request.newContext({ storageState: { cookies: [], origins: [] } });
  const statusOf = async (link: string) => (await app.get(link)).status();

  await page.goto("/settings");
  const make = page.getByRole("button", { name: "Make a link" });
  const field = page.getByRole("textbox", { name: "Your link" });
  await expect(async () => {
    if (await make.isVisible()) await make.click({ timeout: 2000 });
    await expect(field).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  const first = await field.inputValue();

  const response = await app.get(first);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
  expect(response.headers()["cache-control"]).toBe("no-store");
  const file = await response.text();
  expect(file).toContain("SUMMARY:Severance S3 E1–2");
  // Arcane is on the shelf, but the owner has finished it.
  expect(file).not.toContain("Arcane");

  // Someone who tries to guess it
  const last = first.at(-5) === "A" ? "B" : "A";
  expect(await statusOf(`${first.slice(0, -5)}${last}.ics`)).toBe(404);

  // It is not shown a second time, only whether it is used.
  await page.reload();
  await expect(page.getByText("A calendar app last used it")).toBeVisible();
  await expect(field).toHaveCount(0);

  const renew = await openDialog(page, () =>
    page.getByRole("button", { name: "Make a new link" }).click({ timeout: 2000 }),
  );
  await renew.getByRole("button", { name: "Make a new link" }).click();
  await expect(field).toBeVisible();
  const second = await field.inputValue();
  expect(await statusOf(first)).toBe(404);
  expect(await statusOf(second)).toBe(200);

  const off = await openDialog(page, () =>
    page.getByRole("button", { name: "Turn off" }).click({ timeout: 2000 }),
  );
  await off.getByRole("button", { name: "Turn off" }).click();
  await expect(make).toBeVisible();
  expect(await statusOf(second)).toBe(404);

  await page.goto("/settings/security");
  await expect(page.getByText("Calendar link turned off").first()).toBeVisible();
  await app.dispose();
});
