import { readFileSync } from "node:fs";
import { expect, test, type Page } from "playwright/test";
import { addFilm } from "./helpers";

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** A year in which nothing was watched, also not by another test */
async function newYear(page: Page) {
  const shelf = await (await page.request.get("/insights")).text();
  const years = Array.from({ length: 99 }, (_, index) => 1900 + index);
  const unused = years.filter((year) => !shelf.includes(String(year)));
  return unused[Math.floor(Math.random() * unused.length)];
}

/** Two films on two days, one of them of unknown length */
async function addYear(page: Page) {
  const year = await newYear(page);
  await addFilm(page, { watchedAt: `${year}-12-30T00:00:00.000Z`, runtime: 125 });
  await addFilm(page, { watchedAt: `${year}-12-31T00:00:00.000Z` });
  return year;
}

async function expectYear(page: Page, year: number) {
  await expect(page).toHaveURL(`/insights?year=${year}`);
  await expect(page.getByRole("radio", { name: String(year) })).toBeChecked();
  await expect(card(page, "Time watched")).toContainText(/2\s*hours\s*5\s*min/);
  await expect(card(page, "Time watched")).toContainText("1 film is missing from this time");
  await expect(card(page, "Films")).toContainText("2");
  await expect(card(page, "Longest streak")).toContainText(`Dec 30, ${year} – Dec 31, ${year}`);
  await expect(card(page, "Current streak")).toContainText(`${year} is over.`);
}

/** What is pressed before the page can react is lost, so it is tried again. */
async function choose(page: Page, year: number | "All time") {
  const choice = page.getByRole("radio", { name: String(year) });
  await expect(async () => {
    await choice.focus();
    await page.keyboard.press("Space");
    await expect(choice).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}

test("a year is chosen with the keyboard, without asking the server, and stays after a reload", async ({
  page,
}) => {
  const year = await addYear(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Insights" }).first().click();
  await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
  await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
  await page.waitForLoadState("networkidle");

  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await choose(page, year);
  await expectYear(page, year);
  await expect(page.getByRole("status").filter({ hasText: `${year}:` })).toHaveText(
    `${year}: 2 hours, 2 films, 0 episodes`,
  );
  // Only the link to the story of that year is made ready.
  expect(asked.filter((url) => new URL(url).pathname === "/insights")).toEqual([]);

  // The arrow keys move on, and back.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: String(year) })).not.toBeChecked();
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expectYear(page, year);

  await page.reload();
  await expectYear(page, year);
  // The link in the menu leads to all time again.
  await page.getByRole("link", { name: "Insights" }).first().click();
  await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
});

test("the digits that can be seen are the number that is read", async ({ page }) => {
  const year = await addYear(page);
  await page.goto("/insights");
  await choose(page, year);
  await expectYear(page, year);
  const seen = () =>
    card(page, "Time watched").evaluate((element) =>
      [...element.querySelectorAll(".rolling-digit")]
        .map((digit) => {
          const strip = digit.firstElementChild!;
          const moved = digit.getBoundingClientRect().top - strip.getBoundingClientRect().top;
          return (moved / digit.getBoundingClientRect().height).toFixed(1);
        })
        .join(" "),
    );
  await expect.poll(seen).toBe("2.0 5.0");
});

test("a film that is marked as watched counts at once", async ({ page }) => {
  await addFilm(page, { watchedAt: new Date().toISOString(), runtime: 90 });
  await page.goto("/insights");
  await expect(card(page, "Current streak")).toContainText(
    "You have watched something today already.",
  );
});

const square = (page: Page, day: string) => page.locator(`[data-day="${day}"]`);
const nameOf = (day: string) =>
  new Date(day).toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });

test("a square opens what was watched on that day, and is still chosen on the way back", async ({
  page,
}) => {
  const year = await newYear(page);
  const day = `${year}-05-17`;
  const first = await addFilm(page, { watchedAt: `${day}T00:00:00.000Z`, runtime: 125 });
  const second = await addFilm(page, { watchedAt: `${day}T00:00:00.000Z` });
  const other = await addFilm(page, { watchedAt: `${year}-05-18T00:00:00.000Z` });
  await page.goto(`/insights?year=${year}`);

  const activity = card(page, "Activity");
  await expect(activity).toContainText(`You watched something on 2 days in ${year}.`);
  await expect(square(page, day)).toHaveAccessibleName(`${nameOf(day)}: 2 films`);
  await expect(square(page, `${year}-05-16`)).toHaveAccessibleName(
    `${nameOf(`${year}-05-16`)}: nothing watched`,
  );
  await square(page, day).click();

  await expect(page).toHaveURL(`/history?day=${day}`);
  await expect(page.getByRole("heading", { name: nameOf(day) })).toBeVisible();
  await expect(page.getByText("2 films, 2 h 5 min, 1 of unknown length")).toBeVisible();
  await expect(page.getByRole("link", { name: first.title })).toBeVisible();
  await expect(page.getByRole("link", { name: second.title })).toBeVisible();
  await expect(page.getByText(other.title)).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(`/insights?year=${year}&day=${day}`);
  await expect(square(page, day)).toHaveAttribute("tabindex", "0");
});

test("the heatmap is used with the keyboard", async ({ page }) => {
  const year = await addYear(page);
  await page.goto(`/insights?year=${year}`);
  // It starts on the last day with something, which is the only one that Tab reaches.
  await expect(page.locator('.heat-grid [tabindex="0"]')).toHaveCount(1);
  const press = async (key: string, day: string) => {
    await page.keyboard.press(key);
    await expect(square(page, `${year}-${day}`)).toBeFocused({ timeout: 1000 });
  };
  await expect(async () => {
    await square(page, `${year}-12-31`).focus();
    await press("Home", "01-01");
  }).toPass({ timeout: 20_000 });
  await press("ArrowDown", "01-02");
  await press("ArrowRight", "01-09");
  await press("PageDown", "02-09");
  await press("End", "12-31");
  await press("ArrowUp", "12-30");
  await expect(square(page, `${year}-12-30`)).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/history?day=${year}-12-30`);
});

test("the charts follow the year, and have the same numbers as a table", async ({ page }) => {
  const year = await newYear(page);
  const on = (day: string) => `${year}-${day}T00:00:00.000Z`;
  await addFilm(page, {
    watchedAt: on("03-01"),
    genres: ["Drama", "Sci-Fi & Fantasy"],
    rating: 8.5,
  });
  await addFilm(page, { watchedAt: on("03-09"), genres: ["Science Fiction"], rating: 8 });
  await addFilm(page, { watchedAt: on("10-31") });
  await page.goto("/insights");
  await choose(page, year);

  const genres = card(page, "Genres");
  await expect(genres).toContainText(`Share of the 2 titles you watched in ${year}.`);
  await expect(genres).toContainText("1 title has no known genre and is left out.");
  await expect(genres.locator(".chart-row")).toHaveText([
    "Science Fiction100%",
    "Drama50%",
    "Fantasy50%",
  ]);
  const ratings = card(page, "Your ratings");
  await expect(ratings).toContainText("2 titles rated, 8.3 on average.");
  await expect(ratings.getByRole("row", { name: "8 to 8.9 2" })).toHaveCount(1);

  // The bars have the lengths that belong to the numbers.
  const films = card(page, "Films and episodes per month").locator(".chart-columns").first();
  await films.scrollIntoViewIfNeeded();
  const heightOf = (index: number) =>
    films
      .locator(".chart-bar")
      .nth(index)
      .evaluate((bar) => Math.round(bar.getBoundingClientRect().height));
  await expect.poll(async () => [await heightOf(2), await heightOf(9)]).toEqual([84, 42]);

  // A screen reader always finds the table, and the button shows it to everybody.
  const table = page.getByRole("table", { name: `Films and episodes per month in ${year}` });
  await expect(table.getByRole("row", { name: `March ${year} 2 0` })).toHaveCount(1);
  await page.getByRole("button", { name: "Films and episodes per month as a table" }).click();
  await expect(films).toBeHidden();
  await expect(table.getByRole("row", { name: `October ${year} 1 0` })).toBeInViewport();
});

test.describe("Year in Review", () => {
  const slide = (page: Page, number: number) => page.locator(".story-slide").nth(number - 1);
  /** In view, and the only one that can be used */
  async function expectSlide(page: Page, number: number) {
    await expect(slide(page, number)).not.toHaveAttribute("inert");
    await expect(page.locator(".story-slide:not([inert])")).toHaveCount(1);
    await expect(slide(page, number)).toBeInViewport({ ratio: 0.99 });
  }

  test("opens from Insights, and is turned with keys, buttons and clicks", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights?year=${year}`);
    await page.getByRole("link", { name: `Your ${year} in review` }).click();
    await expect(page).toHaveURL(`/insights/${year}`);
    await expect(page.getByRole("heading", { name: `Your ${year}`, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Pause" }).click();

    await expectSlide(page, 1);
    await page.keyboard.press("ArrowRight");
    await expectSlide(page, 2);
    await expect(slide(page, 2)).toContainText("1 film is not known and is missing here.");
    await page.getByRole("button", { name: "Next" }).click();
    await expectSlide(page, 3);
    await page.mouse.click(40, 300);
    await expectSlide(page, 2);
    await page.mouse.click(600, 300);
    await expectSlide(page, 3);
    // Two keys faster than the slides move
    await page.keyboard.press("Home");
    await expectSlide(page, 1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expectSlide(page, 3);

    await page.keyboard.press("End");
    await expect(page.getByRole("heading", { name: `That was your ${year}` })).toBeInViewport();
    await page.getByRole("button", { name: "Watch again" }).click();
    await expectSlide(page, 1);

    await page.keyboard.press("Escape");
    await expectYear(page, year);
  });

  test("arrives at a slide also if the end of a swipe pulls it back", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights/${year}`);
    await expectSlide(page, 1);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    // What the browser does now and then, if a button is pressed while a swipe still settles
    await page.locator(".story-track").evaluate(
      (track) =>
        new Promise<void>((resolve) => {
          const pull = () => {
            if (track.scrollLeft < track.clientWidth * 0.3) return requestAnimationFrame(pull);
            track.scrollTo({ left: 0, behavior: "instant" });
            resolve();
          };
          pull();
        }),
    );
    await expectSlide(page, 2);
  });

  test("plays by itself, and stops for a press, a pause and the keyboard", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights/${year}`);
    const timer = () =>
      page
        .locator(".story-bars [data-state=now] span")
        .evaluate((bar) => bar.getAnimations()[0]?.playState);
    await expect.poll(timer).toBe("running");
    await page.mouse.move(600, 300);
    await page.mouse.down();
    await expect.poll(timer).toBe("paused");
    await page.waitForTimeout(500);
    await page.mouse.up();
    await expect.poll(timer).toBe("running");
    // A long press does not turn the page
    await expectSlide(page, 1);

    // Not eight seconds for every test run: the bar is moved to its end.
    const finish = () =>
      page
        .locator(".story-bars [data-state=now] span")
        .evaluate((bar) => bar.getAnimations()[0].finish());
    await finish();
    await expectSlide(page, 2);
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await expect.poll(timer).toBe("paused");
    await page.keyboard.press("Space");
    await expect.poll(timer).toBe("running");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  });

  test("is a calm slideshow with reduced motion", async ({ page }) => {
    const year = await addYear(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/insights/${year}`);
    await expectSlide(page, 1);
    await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
    const moving = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(({ playState, effect }) => playState === "running" && effect).length,
      );
    await expect.poll(moving).toBe(0);
    await page.keyboard.press("ArrowRight");
    // At once, without a way in between
    expect(
      await slide(page, 2).evaluate((next) => Math.round(next.getBoundingClientRect().left)),
    ).toBe(0);
    await expectSlide(page, 2);
    await expect.poll(moving).toBe(0);
    await expect(page.getByRole("status")).toHaveText(/^2 of 6: You watched for 2 h 5 min\./);
  });

  test("shows a few titles together, instead of comparing them", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights/${year}`);
    await expect(slide(page, 1)).toContainText("Two titles had this year to themselves.");
    await expect(slide(page, 4)).toContainText("The chosen few");
    await expect(slide(page, 4).getByRole("listitem")).toHaveText([/December 30$/, /December 31$/]);
    await expect(slide(page, 6)).toContainText("It does not take many to make a good year.");
    // There is no episode, and no zero that says so.
    await expect(slide(page, 6).getByRole("definition")).toHaveText(["2", "2", "2 days"]);
  });

  test("a slide is saved as an image, and nothing is uploaded", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights/${year}`);
    await expectSlide(page, 1);
    await page.keyboard.press("ArrowRight");
    await expectSlide(page, 2);
    await page.waitForLoadState("networkidle");

    const sent: string[] = [];
    page.on("request", (request) => {
      const { pathname, protocol } = new URL(request.url());
      const isCode = pathname.startsWith("/_next/static/");
      if (request.method() !== "GET" || (protocol !== "blob:" && !isCode)) sent.push(request.url());
    });
    await page.getByRole("button", { name: "Save as image" }).click();
    const dialog = page.getByRole("dialog", { name: "Save this slide" });
    await expect(dialog.getByRole("img")).toHaveAttribute("alt", /^You watched for 2 h 5 min\./);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("link", { name: "Save image" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`akshelf-${year}-time.png`);
    const png = readFileSync(await download.path());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    expect(sent).toEqual([]);

    // The keys do not turn the slides behind the dialog, and the story waits.
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-playing]")).toHaveAttribute("data-playing", "false");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expectSlide(page, 2);
    await expect(page.getByRole("button", { name: "Save as image" })).toBeFocused();
    await expect(page).toHaveURL(`/insights/${year}`);
  });

  test("an image is given to another app, if the device can", async ({ page }) => {
    const year = await addYear(page);
    await page.addInitScript(() => {
      const answers = ["AbortError", "NotAllowedError"];
      Object.assign(navigator, {
        canShare: ({ files }: ShareData) => files?.length === 1,
        share: async ({ files }: ShareData) => {
          document.title = files![0].name;
          throw new DOMException("", answers.shift());
        },
      });
    });
    await page.goto(`/insights/${year}`);
    await expectSlide(page, 1);
    await page.getByRole("button", { name: "Save as image" }).click();
    const share = page.getByRole("button", { name: "Share" });
    await share.click();
    await expect(page).toHaveTitle(`akshelf-${year}-opening.png`);
    // Who changes their mind reads nothing about a problem.
    await expect(page.getByRole("dialog").getByRole("status")).toHaveText("The image is ready.");
    await share.click();
    await expect(page.getByText("This device did not share the image.")).toBeVisible();
  });

  test("leads back to Insights for a year without anything", async ({ page }) => {
    for (const address of ["/insights/1850", "/insights/soon"]) {
      await page.goto(address);
      await expect(page).toHaveURL("/insights");
    }
  });
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("everything fits, and a year far away is in view", async ({ page }) => {
    const year = await addYear(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Insights", exact: true }).tap();
    await expect(page.getByRole("radio", { name: "All time" })).toBeChecked();
    await page.goto(`/insights?year=${year}`);
    await expectYear(page, year);
    await expect(page.locator("label").filter({ hasText: String(year) })).toBeInViewport({
      ratio: 1,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBe(0);
  });

  test("a tap chooses a day, and the button opens it", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights?year=${year}`);
    // The latest day is chosen and in view, although the year is wider than the screen.
    const activity = card(page, "Activity");
    await activity.evaluate((element) => element.scrollIntoView({ block: "center" }));
    await expect(square(page, `${year}-12-31`)).toBeInViewport({ ratio: 1 });
    await expect(async () => {
      await square(page, `${year}-12-30`).tap();
      await expect(square(page, `${year}-12-30`)).toHaveAttribute("tabindex", "0", {
        timeout: 1000,
      });
    }).toPass({ timeout: 20_000 });
    expect(new URL(page.url()).pathname).toBe("/insights");
    await expect(activity.locator("time")).toHaveText(nameOf(`${year}-12-30`));

    await activity.getByRole("button", { name: "Later day" }).tap();
    await expect(activity.locator("time")).toHaveText(nameOf(`${year}-12-31`));
    await activity.getByRole("link", { name: /^Show / }).tap();
    await expect(page).toHaveURL(`/history?day=${year}-12-31`);
  });

  test("the Year in Review is swiped, and a turned phone keeps its slide", async ({ page }) => {
    const year = await addYear(page);
    await page.goto(`/insights/${year}`);
    await page.getByRole("button", { name: "Pause" }).click();
    const current = page.locator(".story-slide:not([inert])");
    await expect(current).toHaveAttribute("aria-label", "1 of 6");

    const touch = await page.context().newCDPSession(page);
    const swipe = async (from: number, to: number) => {
      const send = (type: "touchStart" | "touchMove", x: number) =>
        touch.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y: 250 }] });
      await send("touchStart", from);
      for (let step = 1; step <= 8; step++)
        await send("touchMove", from + ((to - from) * step) / 8);
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(300, 60);
    await expect(current).toHaveAttribute("aria-label", "2 of 6");
    await expect(current).toBeInViewport({ ratio: 0.99 });
    await swipe(60, 300);
    await expect(current).toHaveAttribute("aria-label", "1 of 6");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(current).toBeInViewport({ ratio: 0.99 });
    // Two taps faster than the slides move
    await page.keyboard.press("Home");
    await expect(current).toBeInViewport({ ratio: 0.99 });
    await page.touchscreen.tap(300, 250);
    await page.touchscreen.tap(300, 250);
    await expect(current).toHaveAttribute("aria-label", "3 of 6");
    await expect(current).toBeInViewport({ ratio: 0.99 });

    await page.setViewportSize({ width: 740, height: 360 });
    await expect(current).toHaveAttribute("aria-label", "3 of 6");
    await expect(current).toBeInViewport({ ratio: 0.99 });
    const wider = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.body.clientWidth);
    expect(await wider()).toBe(0);
  });
});
