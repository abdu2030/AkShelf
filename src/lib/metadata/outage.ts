import type { ExternalSource } from "./types";

export const CATALOGUE_NAMES: Record<ExternalSource, string> = { tmdb: "TMDB", anilist: "AniList" };

/** How long a page or a click waits for a catalogue that it can do without. */
export const PATIENCE_MS = 3000;
/** The same while it is known to be away. Enough to notice that it is back. */
const SHORT_PATIENCE_MS = 1000;

/** Whether a catalogue answered that it does not have the title, and not that it is away. */
export const isMissingTitle = (error: unknown) =>
  error instanceof Error && /\(404\)|status 404/.test(error.message);

/**
 * The answer, or undefined if it takes longer than `ms`. The work goes on, so that whoever asks
 * again finds its answer in the cache. Fails if the work fails in time.
 */
export async function answerWithin<T>(ms: number, work: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, ms, undefined);
  });
  return Promise.race([work, tooLate]).finally(() => clearTimeout(timer));
}

/** The catalogues that did not answer the last time. */
const away = new Set<ExternalSource>();

/** Like `answerWithin`, but not every page and click of an outage waits for as long as the first. */
export async function answerInTime<T>(
  source: ExternalSource,
  work: Promise<T>,
  patienceMs = PATIENCE_MS,
): Promise<T | undefined> {
  const ms = away.has(source) ? SHORT_PATIENCE_MS : patienceMs;
  const isBack = () => void away.delete(source);
  work.then(isBack, (error) => (isMissingTitle(error) ? isBack() : void away.add(source)));

  const answer = await answerWithin(ms, work);
  if (answer === undefined) away.add(source);
  return answer;
}

/** What a search leaves out because of the catalogues that did not answer, or "" if all of them did. */
export function describeOutage(sources: ExternalSource[]): string {
  if (sources.length === 0) return "";
  if (sources.length > 1) {
    return "TMDB and AniList are not answering, so only your shelf was searched.";
  }
  const [source] = sources;
  const missing = source === "tmdb" ? "movies and TV shows" : "anime";
  return `${CATALOGUE_NAMES[source]} is not answering, so ${missing} may be missing.`;
}
