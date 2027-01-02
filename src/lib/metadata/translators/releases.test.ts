import { describe, expect, it } from "vitest";
import { TmdbMovieDetailsSchema, TmdbSeasonDetailsSchema, TmdbTvDetailsSchema } from "@/lib/tmdb";
import {
  aniListScheduleToReleases,
  getCurrentTmdbSeasons,
  tmdbMovieToReleases,
  tmdbTvToReleases,
} from "./releases";

const episode = (season_number: number, episode_number: number, air_date?: string | null) => ({
  id: season_number * 100 + episode_number,
  season_number,
  episode_number,
  air_date,
});
type Episode = ReturnType<typeof episode>;

const series = (next: Episode | null, last: Episode | null) =>
  TmdbTvDetailsSchema.parse({
    id: 1,
    name: "Series",
    next_episode_to_air: next,
    last_episode_to_air: last,
  });
const season = (...episodes: Episode[]) =>
  TmdbSeasonDetailsSchema.parse({ id: 1, season_number: 2, episodes });
const day = (season: number, episode: number, airsOn: string) => ({
  season,
  episode,
  airsOn,
  airsAt: null,
});

describe("films from TMDB", () => {
  const film = (release_date?: string) =>
    tmdbMovieToReleases(TmdbMovieDetailsSchema.parse({ id: 1, title: "Film", release_date }));

  it("come out on a day, without a time", () => {
    expect(film("2027-05-21")).toEqual([day(0, 0, "2027-05-21")]);
  });

  it.each([undefined, "", "2027", "2027-05", "2027-02-30", "soon"])(
    "have no release if the day is not known: %s",
    (date) => {
      expect(film(date)).toEqual([]);
    },
  );
});

describe("series from TMDB", () => {
  it("have the dates of the season that airs, and no times", () => {
    const tv = series(episode(2, 2, "2027-01-08"), episode(2, 1, "2027-01-01"));
    expect(getCurrentTmdbSeasons(tv)).toEqual([2]);
    expect(
      tmdbTvToReleases(tv, [
        season(
          episode(2, 1, "2027-01-01"),
          episode(2, 2, "2027-01-08"),
          episode(2, 3, null),
          episode(2, 4, ""),
        ),
      ]),
    ).toEqual([day(2, 1, "2027-01-01"), day(2, 2, "2027-01-08")]);
  });

  it("also have the season before, while the next one is announced", () => {
    const tv = series(episode(3, 1, "2027-06-01"), episode(2, 10, "2026-12-30"));
    expect(getCurrentTmdbSeasons(tv)).toEqual([3, 2]);
    const before = season(episode(2, 9, "2026-12-23"), episode(2, 10, "2026-12-30"));
    expect(tmdbTvToReleases(tv, [season(episode(3, 1, "2027-06-01")), before])).toEqual([
      day(3, 1, "2027-06-01"),
      day(2, 9, "2026-12-23"),
      day(2, 10, "2026-12-30"),
    ]);
  });

  it("use the last season if nothing is announced", () => {
    expect(getCurrentTmdbSeasons(series(null, episode(5, 16, "2013-09-29")))).toEqual([5]);
    expect(getCurrentTmdbSeasons(series(null, null))).toEqual([]);
  });

  it("leave out specials", () => {
    const tv = series(episode(0, 4, "2027-01-02"), episode(2, 8, "2026-11-01"));
    expect(getCurrentTmdbSeasons(tv)).toEqual([2]);
    expect(tmdbTvToReleases(tv, [season(episode(2, 8, "2026-11-01"))])).toEqual([
      day(2, 8, "2026-11-01"),
    ]);
  });
});

describe("anime from AniList", () => {
  const startDate = { year: 2027, month: 1, day: 2 };

  it("have the exact time, also if it is another day elsewhere", () => {
    const airsAt = new Date("2027-01-01T16:00:00.000Z");
    expect(
      aniListScheduleToReleases({
        format: "TV",
        startDate,
        episodes: [{ episode: 1, airingAt: airsAt.getTime() / 1000 }],
      }),
    ).toEqual([{ season: 1, episode: 1, airsOn: "2027-01-01", airsAt }]);
  });

  it("have an episode once, if it is listed twice", () => {
    const episodes = [
      { episode: 7, airingAt: 1_800_000_000 },
      { episode: 7, airingAt: 1_800_600_000 },
    ];
    expect(aniListScheduleToReleases({ format: "TV", startDate, episodes })).toHaveLength(1);
  });

  it("start on a day without a time, as long as there is no schedule", () => {
    expect(aniListScheduleToReleases({ format: "TV", startDate, episodes: [] })).toEqual([
      day(1, 1, "2027-01-02"),
    ]);
  });

  it("have the first and the last day if there never was a schedule", () => {
    const old = {
      format: "TV",
      startDate: { year: 1998, month: 4, day: 3 },
      endDate: { year: 1999, month: 4, day: 24 },
      episodes: [],
    };
    expect(aniListScheduleToReleases({ ...old, total: 26 })).toEqual([
      day(1, 1, "1998-04-03"),
      day(1, 26, "1999-04-24"),
    ]);
    // With one episode, both are the same
    expect(aniListScheduleToReleases({ ...old, total: 1 })).toHaveLength(1);
    expect(aniListScheduleToReleases({ ...old, total: 26, endDate: { year: 1999 } })).toHaveLength(
      1,
    );
  });

  it.each([null, undefined, { year: 2027 }, { year: 2027, month: 7, day: null }])(
    "have no release if the day is not known: %o",
    (startDate) => {
      expect(aniListScheduleToReleases({ format: "TV", startDate, episodes: [] })).toEqual([]);
      expect(aniListScheduleToReleases({ format: "MOVIE", startDate, episodes: [] })).toEqual([]);
    },
  );

  it("are films if AniList says so", () => {
    expect(
      aniListScheduleToReleases({
        format: "MOVIE",
        startDate,
        episodes: [{ episode: 1, airingAt: 1_800_000_000 }],
      }),
    ).toEqual([day(0, 0, "2027-01-02")]);
  });
});
