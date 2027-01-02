import { expect, test } from "playwright/test";

test.describe("Interface details", () => {
  test("pictures come straight from the picture services, in a small size", async ({ page }) => {
    const converted: string[] = [];
    const direct: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/_next/image")) converted.push(request.url());
    });
    // Answered here, so that the test does not depend on the internet connection
    await page.route(/^https:\/\/(image\.tmdb\.org|s4\.anilist\.co)\//, (route) => {
      direct.push(route.request().url());
      return route.fulfill({
        contentType: "image/svg+xml",
        body: "<svg xmlns='http://www.w3.org/2000/svg'/>",
      });
    });

    for (const path of ["/library", "/history", "/"]) {
      direct.length = 0;
      await page.goto(path);
      await expect.poll(() => direct.length, { message: path }).toBeGreaterThan(0);
      expect(direct.filter((url) => /\/(original|large)\//.test(url))).toEqual([]);
    }
    expect(converted).toEqual([]);
  });

  test("sorting the library does not hide the cards", async ({ page }) => {
    await page.goto("/library");
    const grid = page.getByTestId("media-grid");
    await expect(grid).toBeVisible();
    // The entrance plays once, for just over a second
    await page.waitForTimeout(2000);

    const firstCard = (await grid.locator("> *").first().textContent()) ?? "";
    await page.getByTestId("sort-direction-button").click();
    await expect(grid.locator("> *").first()).not.toHaveText(firstCard);

    const lowest = await grid.evaluate(async (element) => {
      let lowest = 1;
      for (let frame = 0; frame < 20; frame++) {
        for (const card of element.children) {
          lowest = Math.min(lowest, Number(getComputedStyle(card).opacity));
        }
        await new Promise(requestAnimationFrame);
      }
      return lowest;
    });
    expect(lowest).toBe(1);
  });

  test("a tiny share in the format chart does not widen the page on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/");
    const segments = page.locator(".viz-segment");
    await expect(segments.first()).toBeAttached();
    await segments.evaluateAll((elements) =>
      elements.forEach((element, index) => {
        (element as HTMLElement).style.flexGrow = index === elements.length - 1 ? "0.02" : "40";
      }),
    );
    // The bar grows from nothing, and only its full width can push the page wider
    await segments.first().scrollIntoViewIfNeeded();
    await segments.evaluateAll((elements) =>
      Promise.all(elements.flatMap((element) => element.getAnimations().map((a) => a.finished))),
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  });

  test("the history filter goes back to what is listed when loading fails", async ({ page }) => {
    await page.goto("/history");
    const chip = (name: RegExp) => page.getByRole("button", { name });
    await expect(chip(/show all history/i)).toHaveAttribute("aria-pressed", "true");
    // Both choices are made before the first one fails
    let fail = () => {};
    const canFail = new Promise<void>((resolve) => (fail = resolve));
    await page.route("**/history", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await canFail;
      await route.abort();
    });

    await expect(async () => {
      await chip(/filter movies/i).click();
      await expect(chip(/filter movies/i)).toHaveAttribute("aria-pressed", "true", {
        timeout: 1000,
      });
    }).toPass();
    await chip(/filter anime/i).click();
    await expect(chip(/filter anime/i)).toHaveAttribute("aria-pressed", "true");
    fail();
    await expect(page.getByText("Could not load your history").first()).toBeVisible();
    await expect(chip(/show all history/i)).toHaveAttribute("aria-pressed", "true");
  });

  test("a jump to a heading stops below the phone header", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto("/library");
    const link = page.getByTestId("media-grid").locator("a[href*='/title/']").first();
    await page.goto((await link.getAttribute("href"))!);
    const heading = page.locator("#your-shelf-heading");
    await expect(heading).toBeVisible();
    await heading.evaluate((element) => element.scrollIntoView());
    const top = await heading.evaluate((element) => element.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(64);
  });

  test("the page follows the system theme while it is open", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/library");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId("library-header")).toBeVisible();
    // Maybe before React is there, which must not be missed
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    // And now while it listens
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
