import { randomInt } from "node:crypto";
import { expect, test, type APIRequestContext } from "playwright/test";
import { LOGIN_THROTTLED_CODE } from "../src/lib/auth/errors";
import { AUTH_FILE, openDialog, OWNER_EMAIL, OWNER_PASSWORD } from "./helpers";

// Attempts to get in, against the running app. docs/ARCHITECTURE.md lists them all, with the tests
// of those that need no server.

const NOBODY = { cookies: [], origins: [] };

/**
 * An address that nobody used before. Failed sign-ins count for 15 minutes, so with a fixed one the
 * tests would block each other, and themselves when they run again.
 */
const newAddress = () => `10.${Array.from({ length: 3 }, () => randomInt(256)).join(".")}`;

/** Belongs to a cookie that comes with it, so requests at the same time have to share one. */
const getToken = async (request: APIRequestContext): Promise<string> =>
  (await (await request.get("/api/auth/csrf")).json()).csrfToken;

/** Sends a sign-in without the page, as a script would. Returns where the answer leads to. */
async function signIn(
  request: APIRequestContext,
  address: string,
  password: string,
  token?: string,
) {
  const csrfToken = token ?? (await getToken(request));
  const response = await request.post("/api/auth/callback/credentials", {
    form: { csrfToken, email: OWNER_EMAIL, password },
    headers: { "x-forwarded-for": address },
    maxRedirects: 0,
  });
  return { status: response.status(), to: response.headers()["location"] ?? "" };
}

test.describe("a stranger", () => {
  test.use({ storageState: NOBODY });

  test("cannot try more passwords by sending many at once", async ({ request }) => {
    const address = newAddress();
    const token = await getToken(request);
    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) => signIn(request, address, `no-${i}`, token)),
    );
    const throttled = answers.filter(({ to }) => to.includes(LOGIN_THROTTLED_CODE));
    expect(answers.every(({ to }) => to.includes("/login?error="))).toBe(true);
    expect(throttled).toHaveLength(25);

    // Now even the right one has to wait, but not for the owner at another address.
    expect((await signIn(request, address, OWNER_PASSWORD)).to).toContain(LOGIN_THROTTLED_CODE);
    expect((await signIn(request, newAddress(), OWNER_PASSWORD)).to).not.toContain("/login");
  });

  test("cannot fill the memory with a huge password", async ({ request }) => {
    expect((await signIn(request, newAddress(), "a".repeat(5_000_000))).status).toBe(413);
  });

  test("cannot open a page by asking in another way", async ({ request }) => {
    const paths = [
      "/settings",
      "/%73ettings",
      "/settings.png",
      "/settings/security.txt",
      "/x/..%2Fsettings",
    ];
    const tricks: Record<string, string>[] = [
      {},
      { RSC: "1" },
      { RSC: "1", "Next-Router-Prefetch": "1" },
      { "x-middleware-subrequest": Array(5).fill("src/proxy").join(":") },
      { "x-nextjs-data": "1" },
      { "x-original-url": "/settings", "x-rewrite-url": "/settings" },
    ];
    for (const path of paths) {
      for (const headers of tricks) {
        const response = await request.get(path, { headers, maxRedirects: 0 });
        expect(response.status(), `${path} ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(300);
      }
    }
  });
});

test("only the scheduler can start a daily job, not even the owner can", async ({ request }) => {
  for (const authorization of ["", "Bearer", "Bearer wrong"]) {
    const response = await request.post("/api/jobs/releases", { headers: { authorization } });
    expect(response.status()).toBe(401);
  }
  expect((await request.get("/api/jobs/releases")).status()).toBe(405);
});

test("a copied cookie stops working when the owner signs out all others", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const cookies = await page.context().cookies();
  const thief = await browser.newContext({ storageState: { cookies, origins: [] } });
  const phone = await browser.newContext({ storageState: NOBODY });
  await signIn(phone.request, newAddress(), OWNER_PASSWORD);
  const open = async ({ request }: typeof thief) =>
    (await request.get("/library", { maxRedirects: 0 })).status();
  expect(await open(thief)).toBe(200);
  expect(await open(phone)).toBe(200);

  await page.goto("/settings/security");
  const dialog = await openDialog(page, () =>
    page.getByRole("button", { name: "Sign out all others" }).click({ timeout: 2000 }),
  );
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByText("Every other device has been signed out.")).toBeVisible();

  // The copy is the same as the cookie that this browser had until now.
  expect(await open(thief)).toBe(307);
  expect(await open(phone)).toBe(307);
  await expect(page.getByText("This device", { exact: true })).toBeVisible();
  await page.goto("/library");
  await expect(page).toHaveURL(/\/library$/);

  // This browser has a new cookie, which the tests after this one need.
  await page.context().storageState({ path: AUTH_FILE });
  await Promise.all([thief.close(), phone.close()]);
});
