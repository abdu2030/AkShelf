import { describe, expect, it } from "vitest";
import { needsDetails, withDetails, type EpisodeDetails } from "./details";

const real = (episodeNumber: number): EpisodeDetails => ({
  episodeNumber,
  name: `Real name ${episodeNumber}`,
  airDate: "2011-04-17",
  runtime: 60,
});
const placeholder = (episodeNumber: number): EpisodeDetails => ({
  episodeNumber,
  name: `Episode ${episodeNumber}`,
  airDate: null,
  runtime: null,
});

describe("needsDetails", () => {
  it.each([
    ["not loaded", undefined, true],
    ["empty", [], true],
    ["partly loaded", [real(1)], true],
    ["ticked before it was opened", [placeholder(1), placeholder(2)], true],
    ["ticked as a whole after only its first episode was saved", [real(1), placeholder(2)], true],
    ["saved without a name", [real(1), { episodeNumber: 2, name: null }], true],
    ["complete", [real(1), real(2)], false],
  ])("asks the catalogue if a season is %s: %#", (_what, episodes, expected) => {
    expect(needsDetails({ episodes, episodeCount: 2 })).toBe(expected);
  });

  it("knows that some episodes are really called Episode 1", () => {
    const named = { ...real(1), name: "Episode 1" };
    expect(needsDetails({ episodes: [{ ...named, runtime: null }], episodeCount: 1 })).toBe(false);
    expect(needsDetails({ episodes: [{ ...named, airDate: null }], episodeCount: 1 })).toBe(false);
    // The name of another number is not one that the app gives.
    expect(
      needsDetails({ episodes: [{ ...placeholder(1), name: "Episode 2" }], episodeCount: 1 }),
    ).toBe(false);
  });
});

describe("withDetails", () => {
  it("shows the episodes of the catalogue", () => {
    expect(withDetails([placeholder(1), placeholder(2)], [real(1), real(2)])).toEqual([
      real(1),
      real(2),
    ]);
    expect(withDetails(undefined, [real(1)])).toEqual([real(1)]);
  });

  it("keeps saved episodes that the catalogue does not list", () => {
    expect(withDetails([placeholder(1), placeholder(2), placeholder(3)], [real(2)])).toEqual([
      placeholder(1),
      real(2),
      placeholder(3),
    ]);
    expect(withDetails([placeholder(1)], undefined)).toEqual([placeholder(1)]);
  });
});
