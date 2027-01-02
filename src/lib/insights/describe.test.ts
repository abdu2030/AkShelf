import { expect, it } from "vitest";
import { nameDay, nameEpisodes, nameMinutes, nameViewings } from "./describe";

it("names a day the same wherever it is read", () =>
  expect(nameDay("2026-12-31")).toBe("Thursday, December 31, 2026"));

it("names films and episodes, but not those that there are none of", () => {
  expect(nameViewings(1, 3)).toBe("1 film and 3 episodes");
  expect(nameViewings(2, 0)).toBe("2 films");
  expect(nameViewings(0, 1)).toBe("1 episode");
  expect(nameViewings(0, 0)).toBe("");
});

it("names a length", () =>
  expect([24, 60, 125].map(nameMinutes)).toEqual(["24 min", "1 h", "2 h 5 min"]));

it.each([
  [1, [4], "S1 E4"],
  [2, [1, 2, 3], "S2 E1–3 (3 episodes)"],
  [1, [1, 2, 3, 5, 8, 9], "S1 E1–3, 5, 8–9 (6 episodes)"],
  [0, [2], "Special 2"],
])("names episodes: season %s, %j", (season, episodes, name) =>
  expect(nameEpisodes(season, episodes)).toBe(name),
);
