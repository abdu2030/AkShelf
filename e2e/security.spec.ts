import { test, expect } from "playwright/test";
import { OWNER_EMAIL, OWNER_PASSWORD } from "./helpers";

test.describe("Security Boundaries & Permission Controls (Day 45)", () => {
  test.describe("Unauthenticated Visitor Boundary", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("defends against open redirect attacks by sanitizing external callbackUrl on login", async ({
      page,
    }) => {
      // Attacker constructs a phishing link with external destination
      await page.goto("/login?callbackUrl=https://evil.com/phishing-target");

      await page.fill('input[name="email"]', OWNER_EMAIL);
      await page.fill('input[name="password"]', OWNER_PASSWORD);

      const submitBtn = page.getByRole("button", { name: /sign in/i });
      await submitBtn.click();

      // Ensure user is redirected to local application dashboard and never external domain
      await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 30000 });
      const currentUrl = page.url();
      expect(currentUrl).not.toContain("evil.com");
      expect(new URL(currentUrl).origin).toBe("http://127.0.0.1:3000");
    });

    test("defends against protocol-relative open redirect attacks", async ({ page }) => {
      await page.goto("/login?callbackUrl=//evil-attacker.org/steal");

      await page.fill('input[name="email"]', OWNER_EMAIL);
      await page.fill('input[name="password"]', OWNER_PASSWORD);

      const submitBtn = page.getByRole("button", { name: /sign in/i });
      await submitBtn.click();

      await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 30000 });
      const currentUrl = page.url();
      expect(currentUrl).not.toContain("evil-attacker.org");
      expect(new URL(currentUrl).origin).toBe("http://127.0.0.1:3000");
    });

    test("protects against unauthorized data leakage on API endpoints", async ({ request }) => {
      const response = await request.get("/api/search?q=Inception");
      expect(response.status()).toBe(401);

      const data = await response.json();
      expect(data).toEqual({ error: "Unauthorized" });

      // Verify no sensitive session or database user secrets are leaked
      const rawText = JSON.stringify(data);
      expect(rawText).not.toContain("password");
      expect(rawText).not.toContain("hash");
      expect(rawText).not.toContain("DATABASE_URL");
      expect(rawText).not.toContain("AUTH_SECRET");
    });

    test("refuses a change sent without a session", async ({ request }) => {
      const response = await request.post("/title/tmdb-27205", { data: "[]", maxRedirects: 0 });

      expect(response.status()).toBe(401);
      expect(await response.text()).toBe("You are signed out. Sign in to save your changes.");
    });

    test("guards against short-query scraping or database probing", async ({ request }) => {
      const response = await request.get("/api/search?q=x");
      expect(response.status()).toBe(401);
    });
  });

  test.describe("Ended sessions", () => {
    // A sign-in of its own, because this test ends it.
    test.use({ storageState: { cookies: [], origins: [] } });

    test("signing out also ends copies of the session cookie", async ({ page, browser }) => {
      await page.goto("/login");
      await page.fill('input[name="email"]', OWNER_EMAIL);
      await page.fill('input[name="password"]', OWNER_PASSWORD);
      await page.getByRole("button", { name: /sign in/i }).click();
      await page.waitForURL((url) => url.pathname === "/");

      const copy = await browser.newContext({ storageState: await page.context().storageState() });
      const copiedPage = await copy.newPage();
      await copiedPage.goto("/library");
      await expect(copiedPage).toHaveURL(/\/library$/);

      await page.goto("/settings");
      await page
        .getByRole("main")
        .getByRole("button", { name: /log out/i })
        .click();
      await page.waitForURL((url) => url.pathname === "/login");

      // The copy is refused by the API, which the proxy does not cover, and by every page.
      expect((await copy.request.get("/api/search?q=test")).status()).toBe(401);
      await copiedPage.goto("/library");
      await expect(copiedPage).toHaveURL(/\/login\?callbackUrl=%2Flibrary$/);
      await copy.close();
    });
  });

  test.describe("Authenticated Session Boundary", () => {
    // Uses the authenticated storage state from auth.setup.ts
    test("redirects authenticated owner away from /login back to dashboard", async ({ page }) => {
      await page.goto("/login");

      // Logged in owner should immediately bounce away from login page
      await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
      expect(new URL(page.url()).pathname).toBe("/");
    });

    test("explains that a change was not saved when the session has ended", async ({
      page,
      context,
    }) => {
      await page.goto("/title/tmdb-1399?type=TV");
      const rating = page.getByRole("radiogroup", { name: "Your rating" });
      const chosen = rating.getByRole("radio", { checked: true });
      // Wait for open requests to finish, because each response renews the session cookie
      await page.waitForLoadState("networkidle");
      const before = await chosen.count();
      await context.clearCookies();

      await rating.getByRole("radio", { name: "Rate 1 out of 10" }).click();

      await expect(
        page.getByText("You are signed out. Sign in to save your changes."),
      ).toBeVisible();
      await expect(chosen).toHaveCount(before);
      await expect(rating.getByRole("radio", { name: "Rate 1 out of 10" })).not.toBeChecked();
    });

    test("loads every page without the content policy blocking anything", async ({ page }) => {
      const blocked: string[] = [];
      await page.exposeFunction("reportBlocked", (entry: string) => blocked.push(entry));
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          const report = (window as unknown as { reportBlocked: (entry: string) => void })
            .reportBlocked;
          report(`${location.pathname}: ${event.violatedDirective} ${event.blockedURI}`);
        });
      });

      const routes = ["/", "/library", "/watchlist", "/history", "/settings", "/search"];
      for (const route of [...routes, "/title/tmdb:27205?type=MOVIE", "/not-a-page"]) {
        const response = await page.goto(route);
        const policy = response?.headers()["content-security-policy"];
        expect(policy, route).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      }
      expect(blocked).toEqual([]);
    });

    test("does not run scripts that the server did not approve", async ({ page }) => {
      // Stands in for a stored attack: a script that ended up in the page's HTML
      await page.route("**/settings", async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
          "</body>",
          `<script>document.title = "attacked"</script></body>`,
        );
        await route.fulfill({ response, body });
      });

      await page.goto("/settings");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.content()).toContain('document.title = "attacked"');
      await expect(page).not.toHaveTitle("attacked");
    });
  });
});
