import { expect, it } from "vitest";
import { nameGenres } from "./genres";

it("has one name for a genre, and takes joined ones apart", () => {
  expect(nameGenres(["Action & Adventure", "Action", "Sci-Fi", "Science Fiction"])).toEqual([
    "Action",
    "Adventure",
    "Science Fiction",
  ]);
  expect(nameGenres(["Sci-Fi & Fantasy", "War & Politics", "Slice of Life"])).toEqual([
    "Science Fiction",
    "Fantasy",
    "War",
    "Politics",
    "Slice of Life",
  ]);
  expect(nameGenres([])).toEqual([]);
});
