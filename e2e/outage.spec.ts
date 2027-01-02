import { expect, test } from "playwright/test";
import { openDialog } from "./helpers";

test("search says which catalogue is away, and finds more once it is back", async ({ page }) => {
  let away = ["tmdb", "anilist"];
  await page.route("**/api/search?*", (route) =>
    route.fulfill({
      json: {
        onShelf: [],
        tags: [],
        results: away.includes("tmdb")
          ? []
          : [
              {
                id: "tmdb:603",
                externalSource: "tmdb",
                externalId: "603",
                type: "MOVIE",
                title: "The Matrix",
                genres: [],
                isOnShelf: false,
              },
            ],
        away,
      },
    }),
  );

  await page.goto("/search?q=matrix");
  await expect(page.getByText("so only your shelf was searched")).toBeVisible();
  // Nobody knows that, as long as the catalogues are away.
  await expect(page.getByText("No matches found")).toHaveCount(0);

  away = ["anilist"];
  await page.getByRole("button", { name: "Retry search" }).click();
  await expect(page.getByText("The Matrix").first()).toBeVisible();
  await expect(page.getByText("so anime may be missing")).toBeVisible();

  away = [];
  await page.getByRole("button", { name: "Retry search" }).click();
  await expect(page.getByText("may be missing")).toHaveCount(0);
  await expect(page.getByText("The Matrix").first()).toBeVisible();

  away = ["tmdb"];
  await page.goto("/settings");
  await openDialog(page, () => page.keyboard.press("Control+k"));
  await page.getByRole("combobox").fill("matrix");
  await expect(
    page.getByRole("dialog").getByText("TMDB is not answering, so movies and TV shows"),
  ).toBeVisible();
});
