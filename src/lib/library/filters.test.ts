import { describe, expect, it } from "vitest";
import { sortOptions } from "@/lib/utils/sort";
import {
  defaultLibraryFilters,
  libraryHref,
  parseLibraryFilters,
  tagHref,
  type LibraryFilterState,
} from "./filters";

const parse = (query: string) => parseLibraryFilters(new URLSearchParams(query));

describe("library filters in the URL", () => {
  it("reads the links used on the home page", () => {
    expect(parse("status=PLAN_TO_WATCH")).toEqual({
      ...defaultLibraryFilters,
      status: "PLAN_TO_WATCH",
    });
    expect(parse("type=ANIME").type).toBe("ANIME");
    expect(parse("sort=rating-desc")).toEqual({
      ...defaultLibraryFilters,
      sortField: "RATING",
      sortDirection: "desc",
    });
  });

  it("falls back to the defaults for missing or unknown values", () => {
    expect(parse("")).toEqual(defaultLibraryFilters);
    expect(parse("type=BOOK&status=<script>&sort=price-asc")).toEqual(defaultLibraryFilters);
    expect(parse("sort=rating")).toEqual(defaultLibraryFilters);
  });

  it("keeps the default view free of query parameters", () => {
    expect(libraryHref(defaultLibraryFilters)).toBe("/library");
  });

  it("round-trips every sort option in both directions", () => {
    for (const { field } of sortOptions) {
      for (const sortDirection of ["asc", "desc"] as const) {
        const filters: LibraryFilterState = {
          type: "TV",
          status: "ON_HOLD",
          tag: "Rainy day",
          sortField: field,
          sortDirection,
        };
        expect(parse(libraryHref(filters).split("?")[1])).toEqual(filters);
      }
    }
  });

  it("round-trips every name that a tag can have", () => {
    expect(tagHref("Rainy day")).toBe("/library?tag=Rainy+day");
    for (const tag of ["C++", "a&b=c?#", "50% off", "ምርጥ", "映画 👍", "<script>", "null"]) {
      expect(parse(tagHref(tag).split("?")[1])).toEqual({ ...defaultLibraryFilters, tag });
    }
  });

  it("ignores names that no tag can have", () => {
    expect(parse("tag=")).toEqual(defaultLibraryFilters);
    expect(parse("tag=%20%00%E2%80%8B")).toEqual(defaultLibraryFilters);
    expect(parse(`tag=${"a".repeat(41)}`)).toEqual(defaultLibraryFilters);
  });
});
