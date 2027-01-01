export interface EpisodeDetails {
  episodeNumber: number;
  name?: string | null;
  airDate?: string | null;
  runtime?: number | null;
}

/** An episode that was ticked before its season was opened is saved with a name like "Episode 7". */
const isPlaceholder = ({ episodeNumber, name, airDate, runtime }: EpisodeDetails) =>
  !airDate && !runtime && (!name || name === `Episode ${episodeNumber}`);

/** Whether the catalogue has to be asked for the episodes of a season, or for their names. */
export const needsDetails = ({
  episodes,
  episodeCount,
}: {
  episodes?: EpisodeDetails[];
  episodeCount: number;
}) => !episodes?.length || episodes.length < episodeCount || episodes.some(isPlaceholder);

/**
 * The episodes of a season as the catalogue has them. If it lists fewer than are saved, the others
 * stay in the list, because they may be ticked.
 */
export function withDetails<T extends EpisodeDetails>(saved: T[] = [], loaded: T[] = []): T[] {
  if (loaded.length >= saved.length) return loaded;
  const byNumber = new Map(loaded.map((episode) => [episode.episodeNumber, episode]));
  return saved.map((episode) => byNumber.get(episode.episodeNumber) ?? episode);
}
