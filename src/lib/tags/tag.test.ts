import { describe, expect, it } from "vitest";
import { applyTagChange, suggestTags, toTagName, type ShelfTag, type TagColor } from "./tag";

const tag = (name: string, uses = 1, isOnTitle = false, color: TagColor | null = null) =>
  ({ name, uses, isOnTitle, color }) satisfies ShelfTag;

describe("toTagName", () => {
  it("cleans up spaces and keeps every script and emoji", () => {
    expect(toTagName("  Rainy \n\t day ")).toBe("Rainy day");
    for (const name of ["ምርጥ", "映画", "C++", "80's", "👨‍👩‍👧 family", "می‌خواهم"]) {
      expect(toTagName(name)).toBe(name);
    }
  });

  it("does not let two names look the same", () => {
    expect(toTagName("co\u200bsy\u202e")).toBe("cosy");
    expect(toTagName("cafe\u0301")).toBe(toTagName("caf\u00e9"));
  });

  it("refuses names that nobody can see or the database cannot store", () => {
    for (const name of ["", "  ", "\u200b\u200d", "\u0000", "\ud83c"]) {
      expect(toTagName(name)).toBe("");
    }
    expect(toTagName("a\u0000b")).toBe("a b");
  });
});

describe("applyTagChange", () => {
  const tags = [tag("Cosy", 2, true, "blue"), tag("Rainy day", 1)];
  const onTitle = (list: ShelfTag[]) => list.filter((t) => t.isOnTitle).map((t) => t.name);

  it("adds a known tag with its spelling and colour, and a new one in its place", () => {
    const list = applyTagChange(tags, { type: "add", name: "rainy DAY" });
    expect(list[1]).toEqual(tag("Rainy day", 2, true));
    expect(onTitle(applyTagChange(list, { type: "add", name: "Family" }))).toEqual([
      "Cosy",
      "Family",
      "Rainy day",
    ]);
  });

  it("changes nothing when a change is made twice", () => {
    for (const change of [
      { type: "add", name: "New" },
      { type: "add", name: "Rainy day" },
      { type: "remove", name: "cosy" },
      { type: "color", name: "Cosy", color: "red" },
    ] as const) {
      const once = applyTagChange(tags, change);
      expect(once).not.toEqual(tags);
      expect(applyTagChange(once, change)).toEqual(once);
    }
  });

  it("ignores tags that are gone", () => {
    expect(applyTagChange(tags, { type: "remove", name: "Other" })).toEqual(tags);
    expect(applyTagChange(tags, { type: "color", name: "Other", color: "red" })).toEqual(tags);
  });
});

describe("suggestTags", () => {
  const tags = [
    tag("Not cosy", 9),
    tag("Cosy crime", 2),
    tag("Cosy", 5, true),
    tag("Cosy winter", 4),
    tag("Uncosy", 20),
    tag("Café", 1),
    tag("Gone", 0),
  ];
  const names = (text: string, limit?: number) => suggestTags(tags, text, limit).map((t) => t.name);

  it("puts names that start with the text first, then those with a word that does", () => {
    expect(names("COS")).toEqual(["Cosy winter", "Cosy crime", "Not cosy", "Uncosy"]);
    expect(names("cafe")).toEqual(["Café"]);
    expect(names("xyz")).toEqual([]);
  });

  it("offers the most used ones without a text, but none that this title has or nobody uses", () => {
    expect(names("", 3)).toEqual(["Uncosy", "Not cosy", "Cosy winter"]);
    expect(names("")).not.toContain("Cosy");
    expect(names("")).not.toContain("Gone");
  });

  it("leaves out what was typed in full", () => {
    expect(names("cosy WINTER ")).toEqual([]);
  });
});
