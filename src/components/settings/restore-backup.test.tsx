import { describe, expect, it } from "vitest";
import { describeRestore } from "./restore-backup";

const none = { titles: 0, episodes: 0, history: 0, tags: 0, rewatches: 0, skipped: 0 };

describe("describeRestore", () => {
  it("names only what changed", () => {
    expect(describeRestore({ ...none, titles: 28, episodes: 205, history: 1200 })).toBe(
      "Restored 28 titles, 205 watched episodes, and 1,200 history entries.",
    );
    expect(describeRestore({ ...none, history: 1 })).toBe("Restored 1 history entry.");
    expect(describeRestore({ ...none, tags: 2, rewatches: 1 })).toBe(
      "Restored 2 tags and 1 rewatch.",
    );
  });

  it("says when nothing had to change", () => {
    expect(describeRestore(none)).toBe("Your shelf already matches this backup.");
  });

  it("does not hide records that were left out", () => {
    expect(describeRestore({ ...none, titles: 1, skipped: 2 })).toContain(
      "2 records were left out",
    );
  });
});
