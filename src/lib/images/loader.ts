"use client";

/** The widths TMDB offers. next.config.ts builds every srcset from them. */
export const TMDB_WIDTHS = [92, 154, 185, 342, 500, 780, 1280];

/**
 * AniList names its cover sizes, and does not compress them well: a large one often has several
 * hundred kilobytes. The medium one, 230 pixels wide, needs a third of that and looks the same on
 * a card. Not every cover has a large one.
 */
const ANILIST_COVERS = [
  { name: "small", upTo: 100 },
  { name: "medium", upTo: 500 },
  { name: "large", upTo: Infinity },
];

/**
 * Lets the browser load artwork straight from TMDB and AniList, in the size that fits.
 *
 * Both already serve small, cached files from servers close to the visitor. The image optimizer of
 * Next.js would fetch and convert each of them on our own server first, which takes a small server
 * several seconds per picture and starts over after every deployment.
 */
export default function artworkLoader({ src, width }: { src: string; width: number }): string {
  if (src.startsWith("https://image.tmdb.org/t/p/")) {
    const size = TMDB_WIDTHS.find((available) => available >= width) ?? TMDB_WIDTHS.at(-1);
    return src.replace(/\/t\/p\/[^/]+\//, `/t/p/w${size}/`);
  }

  const cover = src.match(/^https:\/\/s4\.anilist\.co\/.*\/cover\/(small|medium|large)\//);
  if (cover) {
    const saved = ANILIST_COVERS.findIndex(({ name }) => name === cover[1]);
    const fitting = ANILIST_COVERS.findIndex(({ upTo }) => upTo >= width);
    // Never larger than the saved address, because that one may not exist
    const { name } = ANILIST_COVERS[Math.min(saved, fitting)];
    return src.replace(`/cover/${cover[1]}/`, `/cover/${name}/`);
  }

  return src;
}
