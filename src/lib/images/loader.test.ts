import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import artworkLoader from "./loader";

const TMDB = "https://image.tmdb.org/t/p";
const COVER = "https://s4.anilist.co/file/anilistcdn/media/anime/cover";

describe("artworkLoader", () => {
  it("asks TMDB for the smallest size that fills the space", () => {
    const load = (width: number) => artworkLoader({ src: `${TMDB}/w500/poster.jpg`, width });
    expect(load(48)).toBe(`${TMDB}/w92/poster.jpg`);
    expect(load(342)).toBe(`${TMDB}/w342/poster.jpg`);
    expect(load(343)).toBe(`${TMDB}/w500/poster.jpg`);
    expect(load(780)).toBe(`${TMDB}/w780/poster.jpg`);
  });

  it("never loads an original, which can be several megabytes", () => {
    expect(artworkLoader({ src: `${TMDB}/original/backdrop.jpg`, width: 3840 })).toBe(
      `${TMDB}/w1280/backdrop.jpg`,
    );
  });

  it("picks an AniList cover, but none larger than the saved one", () => {
    const load = (saved: string, width: number) =>
      artworkLoader({ src: `${COVER}/${saved}/bx1.jpg`, width });
    expect(load("large", 92)).toBe(`${COVER}/small/bx1.jpg`);
    expect(load("large", 185)).toBe(`${COVER}/medium/bx1.jpg`);
    expect(load("large", 500)).toBe(`${COVER}/medium/bx1.jpg`);
    expect(load("large", 780)).toBe(`${COVER}/large/bx1.jpg`);
    expect(load("medium", 780)).toBe(`${COVER}/medium/bx1.jpg`);
    expect(load("medium", 92)).toBe(`${COVER}/small/bx1.jpg`);
  });

  it("leaves every other address alone", () => {
    for (const src of [
      "https://s4.anilist.co/file/anilistcdn/media/anime/banner/1.jpg",
      "https://s4.anilist.co/file/anilistcdn/character/large/b1.png",
      "https://media.kitsu.io/anime/poster_images/1/original.jpg",
      "https://example.com/t/p/w500/poster.jpg",
      "/icon.png",
    ]) {
      expect(artworkLoader({ src, width: 185 })).toBe(src);
    }
  });

  it("is used for every picture, so the server never converts one", () => {
    expect(nextConfig.images).toMatchObject({
      loader: "custom",
      loaderFile: "./src/lib/images/loader.ts",
    });
  });
});
