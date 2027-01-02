import { AniListClient } from "@/lib/anilist";
import { TmdbClient } from "@/lib/tmdb";
import { MetadataCache, metadataCache } from "./cache";
import { answerInTime, isMissingTitle } from "./outage";
import { aniListMediaToMediaResult } from "./translators/anilist";
import {
  aniListScheduleToReleases,
  getCurrentTmdbSeasons,
  isAniListFilm,
  tmdbMovieToReleases,
  tmdbSeasonsToLengths,
  tmdbTvToReleases,
} from "./translators/releases";
import {
  tmdbMovieToMediaResult,
  tmdbSeasonToNormalizedSeason,
  tmdbTvToMediaResult,
} from "./translators/tmdb";
import {
  ExternalSource,
  MediaResult,
  MediaType,
  MetadataSearchOptions,
  NormalizedEpisode,
  NormalizedSeason,
  TitleUpdate,
} from "./types";

export interface SearchOutcome {
  results: MediaResult[];
  /** The catalogues that did not answer, so that what they have is missing. */
  away: ExternalSource[];
}

export interface MetadataServiceConfig {
  tmdbClient?: TmdbClient;
  aniListClient?: AniListClient;
  cache?: MetadataCache;
}

const SEARCH_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const DETAILS_CACHE_TTL = 60 * 60 * 1000; // 1 hour

/** The daily job leaves some requests to TMDB for whoever searches meanwhile. */
const IN_BACKGROUND = { keepFree: 15 };

/** A catalogue that is away must not hold up what the other one has found. */
const SEARCH_PATIENCE_MS = 5000;

/**
 * Unified metadata orchestrator combining TMDB, AniList, normalizers,
 * and intelligent multi-tier caching.
 */
export class MetadataService {
  private tmdb: TmdbClient;
  private anilist: AniListClient;
  private cache: MetadataCache;

  constructor(config: MetadataServiceConfig = {}) {
    this.tmdb = config.tmdbClient ?? new TmdbClient();
    this.anilist = config.aniListClient ?? new AniListClient();
    this.cache = config.cache ?? metadataCache;
  }

  /**
   * Searches TMDB for movies, translating results into MediaResult.
   */
  async searchMovies(
    query: string,
    options: { page?: number; cacheTtlMs?: number } = {},
  ): Promise<MediaResult[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const page = options.page ?? 1;
    const cacheKey = `search:movie:${trimmed.toLowerCase()}:${page}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const res = await this.tmdb.searchMovies(trimmed, page);
        return res.results.map((m) => tmdbMovieToMediaResult(m));
      },
      options.cacheTtlMs ?? SEARCH_CACHE_TTL,
    );
  }

  /**
   * Searches TMDB for TV series, translating results into MediaResult.
   */
  async searchTv(
    query: string,
    options: { page?: number; cacheTtlMs?: number } = {},
  ): Promise<MediaResult[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const page = options.page ?? 1;
    const cacheKey = `search:tv:${trimmed.toLowerCase()}:${page}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const res = await this.tmdb.searchTv(trimmed, page);
        return res.results.map((t) => tmdbTvToMediaResult(t));
      },
      options.cacheTtlMs ?? SEARCH_CACHE_TTL,
    );
  }

  /**
   * Searches AniList for anime, translating results into MediaResult.
   */
  async searchAnime(
    query: string,
    options: { page?: number; perPage?: number; cacheTtlMs?: number } = {},
  ): Promise<MediaResult[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const page = options.page ?? 1;
    const perPage = options.perPage ?? 10;
    const cacheKey = `search:anime:${trimmed.toLowerCase()}:${page}:${perPage}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const res = await this.anilist.searchAnime(trimmed, page, perPage);
        return (res.media || []).map((a) => aniListMediaToMediaResult(a));
      },
      options.cacheTtlMs ?? SEARCH_CACHE_TTL,
    );
  }

  /**
   * Searches both catalogues at once, or the one that has the type. What a catalogue finds does not
   * depend on whether the other one answers.
   */
  async search(query: string, options: MetadataSearchOptions = {}): Promise<SearchOutcome> {
    const { type = "ALL", limit = 20, page } = options;
    const away = new Set<ExternalSource>();
    const ask = async (kind: MediaType, search: Promise<MediaResult[]>) => {
      const source = kind === "ANIME" ? "anilist" : "tmdb";
      try {
        const found = await answerInTime(source, search, SEARCH_PATIENCE_MS);
        if (found) return found;
        throw new Error("No answer in time");
      } catch (error) {
        // Not cached, so that the next search asks again.
        console.error(`[MetadataService] The search for ${kind} failed:`, error);
        away.add(source);
        return [];
      }
    };
    const searches = {
      MOVIE: () => this.searchMovies(query, { page }),
      TV: () => this.searchTv(query, { page }),
      ANIME: () => this.searchAnime(query, { page }),
    };

    const kinds: MediaType[] = type === "ALL" ? ["MOVIE", "TV", "ANIME"] : [type];
    const found = (await Promise.all(kinds.map((kind) => ask(kind, searches[kind]())))).flat();
    if (type === "ALL") found.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    return { results: found.slice(0, limit), away: [...away] };
  }

  /**
   * Fetches full movie details with credits and trailers from TMDB.
   */
  async getMovieDetails(id: number | string): Promise<MediaResult> {
    const numericId = typeof id === "string" ? parseInt(id, 10) : id;
    const cacheKey = `details:tmdb:movie:${numericId}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const raw = await this.tmdb.getMovieDetails(numericId);
        return tmdbMovieToMediaResult(raw);
      },
      DETAILS_CACHE_TTL,
    );
  }

  /**
   * Fetches full TV show details with credits, seasons, and trailers from TMDB.
   */
  async getTvDetails(id: number | string): Promise<MediaResult> {
    const numericId = typeof id === "string" ? parseInt(id, 10) : id;
    const cacheKey = `details:tmdb:tv:${numericId}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const raw = await this.tmdb.getTvDetails(numericId);
        return tmdbTvToMediaResult(raw);
      },
      DETAILS_CACHE_TTL,
    );
  }

  /**
   * Fetches full anime details from AniList.
   */
  async getAnimeDetails(id: number | string): Promise<MediaResult> {
    const numericId = typeof id === "string" ? parseInt(id, 10) : id;
    const cacheKey = `details:anilist:${numericId}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const raw = await this.anilist.getAnimeDetails(numericId);
        return aniListMediaToMediaResult(raw);
      },
      DETAILS_CACHE_TTL,
    );
  }

  /**
   * Fetches detailed metadata for any title by source, ID, and optional media type.
   */
  async getTitleDetails(
    source: ExternalSource,
    id: number | string,
    type?: MediaType,
  ): Promise<MediaResult> {
    if (source === "anilist") {
      return this.getAnimeDetails(id);
    }

    if (source === "tmdb") {
      if (type === "TV") {
        return this.getTvDetails(id);
      }
      if (type === "MOVIE") {
        return this.getMovieDetails(id);
      }
      try {
        return await this.getMovieDetails(id);
      } catch (movieErr) {
        // Only if there is no such film. A catalogue that is away would be waited for twice.
        if (!isMissingTitle(movieErr)) throw movieErr;
        try {
          return await this.getTvDetails(id);
        } catch {
          throw movieErr;
        }
      }
    }

    throw new Error(`Unsupported external metadata provider: ${source}`);
  }

  /**
   * Fetches episodes for a specific TV series season.
   */
  async getTvSeason(tvId: number | string, seasonNumber: number): Promise<NormalizedSeason> {
    const numericId = typeof tvId === "string" ? parseInt(tvId, 10) : tvId;
    const cacheKey = `season:tmdb:${numericId}:${seasonNumber}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const raw = await this.tmdb.getTvSeason(numericId, seasonNumber);
        return tmdbSeasonToNormalizedSeason(raw);
      },
      DETAILS_CACHE_TTL,
    );
  }

  /**
   * Fetches episodes for a specific anime series season (Day 29).
   */
  async getAnimeSeason(animeId: number | string, seasonNumber = 1): Promise<NormalizedSeason> {
    const numericId = typeof animeId === "string" ? parseInt(animeId, 10) : animeId;
    const cacheKey = `season:anilist:${numericId}:${seasonNumber}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        try {
          const details = await this.getAnimeDetails(numericId);
          const matchedSeason = details.seasons?.find((s) => s.seasonNumber === seasonNumber);
          if (matchedSeason) {
            return matchedSeason;
          }

          // Fallback if seasons array was empty
          return {
            seasonNumber,
            name: `Season ${seasonNumber}`,
            episodeCount: details.totalEpisodes ?? 0,
            episodes: [],
          };
        } catch (error) {
          console.error("[MetadataService] getAnimeSeason failed:", error);
          throw error;
        }
      },
      DETAILS_CACHE_TTL,
    );
  }

  /**
   * Fetches all seasons for a given title (Day 29).
   */
  async getTitleSeasons(
    source: ExternalSource,
    id: number | string,
    type?: MediaType,
  ): Promise<NormalizedSeason[]> {
    if (source === "tmdb") {
      if (type === "MOVIE") return [];
      const details = await this.getTvDetails(id);
      return details.seasons || [];
    }

    if (source === "anilist") {
      const details = await this.getAnimeDetails(id);
      return details.seasons || [];
    }

    return [];
  }

  /**
   * Fetches normalized episodes for a specific title season across TMDB or AniList (Day 29).
   */
  async getSeasonEpisodes(
    source: ExternalSource,
    id: number | string,
    seasonNumber = 1,
  ): Promise<NormalizedEpisode[]> {
    if (source === "tmdb") {
      const season = await this.getTvSeason(id, seasonNumber);
      return season.episodes || [];
    }

    if (source === "anilist") {
      const season = await this.getAnimeSeason(id, seasonNumber);
      return season.episodes || [];
    }

    return [];
  }

  /**
   * Fetches when a film or the episodes of the current seasons come out, and how long they are.
   * `seasons` are others of which the lengths are wanted. Not cached: this is for the daily job, and
   * pages read what it saved.
   */
  async getUpdate(
    source: ExternalSource,
    id: number | string,
    type: MediaType,
    seasons: number[] = [],
  ): Promise<TitleUpdate> {
    if (source === "anilist") {
      const schedule = await this.anilist.getAiringSchedule(Number(id));
      return {
        releases: aniListScheduleToReleases(schedule),
        runtime: schedule.duration || null,
        isFilm: isAniListFilm(schedule),
        episodes: [],
      };
    }
    if (type === "MOVIE") {
      const film = await this.tmdb.getMovieDetails(id, IN_BACKGROUND);
      return {
        releases: tmdbMovieToReleases(film),
        runtime: film.runtime || null,
        isFilm: null,
        episodes: [],
      };
    }
    const tv = await this.tmdb.getTvDetails(id, IN_BACKGROUND);
    const current = getCurrentTmdbSeasons(tv);
    const [currentSeasons, others] = await Promise.all([
      Promise.all(current.map((number) => this.tmdb.getTvSeason(id, number, IN_BACKGROUND))),
      Promise.all(
        seasons
          .filter((number) => !current.includes(number))
          .map((number) =>
            this.tmdb.getTvSeason(id, number, IN_BACKGROUND).catch((error) => {
              // TMDB numbers the seasons of a series anew now and then.
              if (isMissingTitle(error)) return null;
              throw error;
            }),
          ),
      ),
    ]);
    return {
      releases: tmdbTvToReleases(tv, currentSeasons),
      runtime: null,
      isFilm: null,
      episodes: tmdbSeasonsToLengths([...currentSeasons, ...others.filter((season) => !!season)]),
    };
  }

  /**
   * Clears the underlying metadata cache.
   */
  clearCache(): void {
    this.cache.clear();
  }
}

/**
 * Shared singleton instance of MetadataService.
 */
export const metadataService = new MetadataService();
