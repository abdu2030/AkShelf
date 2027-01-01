import { describe, expect, it } from "vitest";
import { findExcerpt } from "./excerpt";

const show = (text: string, query: string) => {
  const found = findExcerpt(text, query);
  return found && `${found.before}[${found.match}]${found.after}`;
};

describe("findExcerpt", () => {
  it("finds a text whatever its case, accents and line breaks", () => {
    expect(show("Watch with\n\n  Subtitles!", "WITH sub")).toBe("Watch [with Sub]titles!");
    expect(show("Au café Zoë", "cafe zoe")).toBe("Au [café Zoë]");
    expect(show("Au cafe\u0301 noir", "café")).toBe("Au [café] noir");
    expect(show("Ο ΔΡΌΜΟΣ", "δρομος")).toBe("Ο [ΔΡΌΜΟΣ]");
    expect(show("Nothing here", "else")).toBeNull();
    expect(show("Anything", "\u0301")).toBeNull();
  });

  it("marks the right place when characters before it change their length", () => {
    expect(show("İİİ then this", "then")).toBe("İİİ [then] this");
    expect(show("👨‍👩‍👧 family night", "family")).toBe("👨‍👩‍👧 [family] night");
    expect(show("영화 한국 영화", "한국")).toBe("영화 [한국] 영화");
    // Typed by half, as while writing Korean
    expect(show("한국", "하")).toBe("[한]국");
  });

  it("cuts a long note at whole words and never through an emoji", () => {
    const words = "word ".repeat(100);
    const long = show(`${words}here ${words}`, "here");
    expect(long).toMatch(/^…(word ){1,5}\[here\]( word){10,24}…$/);

    const emoji = show(`${"😀".repeat(100)}here${"😀".repeat(100)}`, "here");
    expect(emoji).toMatch(/^…(😀)+\[here\](😀)+…$/u);
  });

  it("does not read a query as a pattern", () => {
    expect(show("50% (or so)", "(or")).toBe("50% [(or] so)");
    expect(show("abc", ".*")).toBeNull();
  });
});
