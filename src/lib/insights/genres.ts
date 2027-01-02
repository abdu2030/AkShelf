/** The catalogues have different names for the same genre. */
const sameAs: Record<string, string> = { "Sci-Fi": "Science Fiction" };

/**
 * The genres of a title by one name each. TMDB joins some for series, such as "Action & Adventure",
 * which films have one by one.
 */
export const nameGenres = (genres: string[]): string[] => [
  ...new Set(
    genres
      .flatMap((genre) => genre.split("&"))
      .map((part) => part.trim())
      .filter(Boolean)
      .map((name) => sameAs[name] ?? name),
  ),
];
