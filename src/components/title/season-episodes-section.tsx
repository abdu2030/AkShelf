"use client";

import React, { useMemo, useRef, useState } from "react";
import { Check, CheckCheck, RotateCcw, Sparkles, Tv } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { ProgressBar } from "@/components/ui/progress-bar";
import { SeasonSelector } from "./season-selector";
import { EpisodeRow } from "./episode-row";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { needsDetails, withDetails } from "@/lib/episode/details";
import { computeSeriesProgress } from "@/lib/progress/compute";
import {
  batchSeasonProgressAction,
  batchSeriesProgressAction,
  fetchSeasonEpisodesAction,
  toggleEpisodeProgressAction,
  undoProgressAction,
  type TrackingActionResult,
} from "@/actions/tracking";
import { describeActionError, describeProblem } from "@/lib/utils/action-error";
import type { ProgressChange } from "@/lib/validation/tracking";

export interface EpisodeItem {
  episodeNumber: number;
  seasonNumber?: number;
  name: string;
  airDate?: string | null;
  runtime?: number | null;
  overview?: string | null;
  isAired?: boolean;
}

export interface SeasonItem {
  seasonNumber: number;
  name?: string;
  episodeCount: number;
  episodeCountKnown?: boolean;
  episodes?: EpisodeItem[];
}

export interface SeasonEpisodesSectionProps {
  seasons: SeasonItem[];
  initialWatchedMap?: Record<string, boolean>;
  userCurrentSeason?: number | null;
  userCurrentEpisode?: number | null;
  titleExternalSource?: "tmdb" | "anilist";
  titleExternalId?: string;
  titleName?: string;
  mediaType?: "MOVIE" | "TV" | "ANIME";
  onMarkSeriesWatched?: () => void;
  className?: string;
}

/** Whether an episode is watched, by "season:episode". */
type Ticks = Record<string, boolean>;

interface SavedTitle {
  titleExternalSource: "tmdb" | "anilist";
  titleExternalId: string;
  titleName?: string;
  mediaType?: "MOVIE" | "TV" | "ANIME";
}

const episodeNumbersOf = ({ episodes, episodeCount }: SeasonItem) =>
  episodes?.length
    ? episodes.map((episode) => episode.episodeNumber)
    : Array.from({ length: episodeCount || 1 }, (_, i) => i + 1);

/** The result of an action that threw. */
const failed = (thrown: unknown): TrackingActionResult => ({
  success: false,
  error: describeActionError(thrown, ""),
});

/**
 * SeasonEpisodesSection implements UI spec section 9.14 & page 38:
 * - Season selector pill tabs with watched indicators
 * - Season progress bar with watched counts and percentage
 * - Primary 'Continue S{x} E{y}' action button
 * - Batch 'Mark Season Watched' / 'Mark Season Unwatched' actions
 * - Interactive list of EpisodeRows with next-up indicator
 */
export function SeasonEpisodesSection({
  seasons,
  initialWatchedMap,
  userCurrentSeason,
  userCurrentEpisode,
  titleExternalSource,
  titleExternalId,
  titleName,
  mediaType,
  onMarkSeriesWatched,
  className,
}: SeasonEpisodesSectionProps) {
  const title: SavedTitle | null =
    titleExternalSource && titleExternalId
      ? { titleExternalSource, titleExternalId, titleName, mediaType }
      : null;

  // Local state holding dynamically fetched episodes per seasonNumber (allows lazy-loaded episodes to populate seamlessly)
  const [dynamicEpisodesBySeason, setDynamicEpisodesBySeason] = useState<
    Record<number, EpisodeItem[]>
  >({});
  const [loadingSeasons, setLoadingSeasons] = useState<number[]>([]);
  const { showToast, dismissToast } = useToast();
  const toastId = useRef("");

  // Merge base seasons with dynamically loaded episodes
  const seasonsState = useMemo(() => {
    return seasons.map((season) => {
      const dynamicEpisodes = dynamicEpisodesBySeason[season.seasonNumber];
      return dynamicEpisodes
        ? { ...season, episodes: withDetails(season.episodes, dynamicEpisodes) }
        : season;
    });
  }, [seasons, dynamicEpisodesBySeason]);

  // Local state for tracking watched episodes (optimistic UI)
  // Maps `${seasonNumber}:${episodeNumber}` -> boolean
  const [watchedMap, setWatchedMap] = useState<Record<string, boolean>>(() => {
    if (initialWatchedMap && Object.keys(initialWatchedMap).length > 0) {
      return { ...initialWatchedMap };
    }

    const initial: Record<string, boolean> = {};
    const currSeason = userCurrentSeason ?? 1;
    const currEp = userCurrentEpisode ?? 0;

    for (const season of seasons) {
      if (!season.episodes) continue;
      for (const ep of season.episodes) {
        const key = `${season.seasonNumber}:${ep.episodeNumber}`;
        if (
          season.seasonNumber < currSeason ||
          (season.seasonNumber === currSeason && ep.episodeNumber <= currEp)
        ) {
          initial[key] = true;
        } else {
          initial[key] = false;
        }
      }
    }
    return initial;
  });

  // Adjust state when initialWatchedMap prop changes (official React pattern without useEffect)
  const [prevInitialWatchedMap, setPrevInitialWatchedMap] = useState(initialWatchedMap);
  if (initialWatchedMap !== prevInitialWatchedMap) {
    setPrevInitialWatchedMap(initialWatchedMap);
    if (initialWatchedMap && Object.keys(initialWatchedMap).length > 0) {
      setWatchedMap((prev) => ({
        ...prev,
        ...initialWatchedMap,
      }));
    }
  }

  // Calculate comprehensive series progress, next-up episode, and per-season progress (Day 34)
  const seriesProgress = useMemo(() => {
    return computeSeriesProgress(seasonsState, watchedMap);
  }, [seasonsState, watchedMap]);

  // Determine default selected season:
  // "The current season opens by default; if the user is mid-series it opens on the season of the next unwatched episode."
  const defaultSeasonNumber = useMemo(() => {
    if (!seasonsState || seasonsState.length === 0) return 1;
    if (
      userCurrentSeason != null &&
      seasonsState.some((s) => s.seasonNumber === userCurrentSeason)
    ) {
      return userCurrentSeason;
    }
    if (seriesProgress.nextUp) {
      return seriesProgress.nextUp.seasonNumber;
    }
    return seasonsState[0].seasonNumber;
  }, [seasonsState, userCurrentSeason, seriesProgress.nextUp]);

  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number>(defaultSeasonNumber);

  // Current active season object
  const activeSeason = useMemo(() => {
    return seasonsState.find((s) => s.seasonNumber === selectedSeasonNumber) || seasonsState[0];
  }, [seasonsState, selectedSeasonNumber]);

  const activeEpisodes = activeSeason?.episodes || [];

  // Active season progress summary
  const activeSeasonProgress = useMemo(() => {
    return (
      seriesProgress.seasonProgress.find((sp) => sp.seasonNumber === selectedSeasonNumber) || {
        seasonNumber: selectedSeasonNumber,
        totalEpisodes: activeSeason?.episodeCount || activeSeason?.episodes?.length || 0,
        watchedEpisodes: 0,
        percentage: 0,
        isCompleted: false,
      }
    );
  }, [seriesProgress, selectedSeasonNumber, activeSeason]);

  const activeSeasonWatchedCount = activeSeasonProgress.watchedEpisodes;
  const activeSeasonTotalEpisodes =
    activeSeasonProgress.totalEpisodes ||
    activeSeason?.episodeCount ||
    activeSeason?.episodes?.length ||
    0;
  const activeSeasonPercentage = activeSeasonProgress.percentage;

  // Identify whether next-up episode resides in the currently selected season
  const isNextUpInActiveSeason = seriesProgress.nextUp?.seasonNumber === selectedSeasonNumber;
  const nextUpEpisodeNumber = isNextUpInActiveSeason ? seriesProgress.nextUp?.episodeNumber : null;

  // Compute watched counts per season for the SeasonSelector pills
  const seasonSelectorItems = useMemo(() => {
    return seriesProgress.seasonProgress.map((sp) => {
      const seasonObj = seasonsState.find((s) => s.seasonNumber === sp.seasonNumber);
      return {
        seasonNumber: sp.seasonNumber,
        name: seasonObj?.name,
        episodeCount: sp.totalEpisodes,
        watchedCount: sp.watchedEpisodes,
      };
    });
  }, [seriesProgress, seasonsState]);

  // Handle season selection with lazy episode loading (Day 32)
  const handleSelectSeason = async (seasonNum: number) => {
    setSelectedSeasonNumber(seasonNum);
    const targetSeason = seasonsState.find((s) => s.seasonNumber === seasonNum);

    // Ask the catalogue once in a visit. It may not know the name of every episode either.
    if (
      !dynamicEpisodesBySeason[seasonNum] &&
      !loadingSeasons.includes(seasonNum) &&
      (!targetSeason || needsDetails(targetSeason)) &&
      titleExternalSource &&
      titleExternalId
    ) {
      setLoadingSeasons((loading) => [...loading, seasonNum]);
      try {
        const res = await fetchSeasonEpisodesAction({
          titleExternalSource,
          titleExternalId,
          seasonNumber: seasonNum,
          titleName,
          mediaType,
        });

        if (res.success && res.episodes && res.episodes.length > 0) {
          const loadedEpisodes: EpisodeItem[] = res.episodes.map((ep) => ({
            episodeNumber: ep.episodeNumber,
            seasonNumber: seasonNum,
            name: ep.name ?? `Episode ${ep.episodeNumber}`,
            airDate: ep.airDate ?? null,
            runtime: ep.runtime ?? null,
          }));

          setDynamicEpisodesBySeason((prev) => ({
            ...prev,
            [seasonNum]: loadedEpisodes,
          }));
        }
      } catch (err) {
        console.warn("[SeasonEpisodesSection] Failed to dynamically load season episodes:", err);
      } finally {
        setLoadingSeasons((loading) => loading.filter((number) => number !== seasonNum));
      }
    }
  };

  const showTicks = (ticks: Ticks) => setWatchedMap((prev) => ({ ...prev, ...ticks }));

  const showError = (message: string, reason: string | undefined, retry: () => void) => {
    toastId.current = showToast({
      type: "error",
      message: describeProblem(message, reason),
      actionLabel: "Try again",
      onAction: retry,
    });
  };

  /** Takes a saved change back. The server knows the dates and the status that it replaced. */
  const undoTicks = async (before: Ticks, after: Ticks, change: ProgressChange) => {
    if (!title) return;
    showTicks(before);
    const result = await undoProgressAction({ ...title, change }).catch(failed);
    if (result.success) return;
    showTicks(after);
    showError("Could not undo", result.error, () => undoTicks(before, after, change));
  };

  /** Shows a change at once, saves it, and offers to take it back. */
  const changeTicks = async (
    after: Ticks,
    save: (title: SavedTitle) => Promise<TrackingActionResult>,
    describe: (result?: TrackingActionResult) => string,
  ) => {
    const before = Object.fromEntries(
      Object.keys(after).map((key) => [key, watchedMap[key] ?? false]),
    );
    showTicks(after);
    // An undo of an earlier change would mix with this one.
    dismissToast(toastId.current);

    const offerUndo = (message: string, undo?: () => void) => {
      dismissToast(toastId.current);
      toastId.current = showToast({
        type: "success",
        message,
        actionLabel: "Undo",
        onAction: undo,
      });
    };
    if (!title) {
      // No title to save to, as in a component preview
      offerUndo(describe(), () => showTicks(before));
      return;
    }

    const result = await save(title).catch(failed);
    const { change } = result;
    if (result.success) {
      offerUndo(describe(result), change && (() => undoTicks(before, after, change)));
    } else {
      showTicks(before);
      showError("Could not save", result.error, () => changeTicks(after, save, describe));
    }
  };

  // Toggle single episode watched (Day 33 & Day 34)
  const handleToggle = (episodeNumber: number, targetSeasonNum?: number) => {
    const seasonNumber = targetSeasonNum ?? activeSeason?.seasonNumber ?? 1;
    const season = seasonsState.find((s) => s.seasonNumber === seasonNumber) || activeSeason;
    const episodeName = season?.episodes?.find((e) => e.episodeNumber === episodeNumber)?.name;
    const key = `${seasonNumber}:${episodeNumber}`;
    const watched = !watchedMap[key];

    changeTicks(
      { [key]: watched },
      (title) =>
        toggleEpisodeProgressAction({
          ...title,
          seasonNumber,
          episodeNumber,
          watched,
          episodeName,
        }),
      // Section 17.4 Toast Copy
      (result) => {
        const episode = `S${seasonNumber} E${episodeNumber}.`;
        if (!watched) return `Unmarked ${episode}`;
        if (result?.statusTransitioned && result.status === "WATCHED") {
          return `Completed. Watched ${episode}`;
        }
        if (result?.statusTransitioned && result.previousStatus === "PLAN_TO_WATCH") {
          return `Moved to Watching. Watched ${episode}`;
        }
        return `Watched ${episode}`;
      },
    );
  };

  const changeSeason = (episodeNumbers: number[], watched: boolean, message: string) => {
    const { seasonNumber } = activeSeason;
    changeTicks(
      Object.fromEntries(episodeNumbers.map((number) => [`${seasonNumber}:${number}`, watched])),
      (title) => batchSeasonProgressAction({ ...title, seasonNumber, episodeNumbers, watched }),
      () => message,
    );
  };

  const handleMarkSeason = (watched: boolean) =>
    changeSeason(
      episodeNumbersOf(activeSeason),
      watched,
      `Marked Season ${activeSeason.seasonNumber} as ${watched ? "watched" : "unwatched"}.`,
    );

  // Batch mark episodes 1 to N as watched (Catch up action - Section 9.14)
  const handleMarkUpToWatched = (last: number) =>
    changeSeason(
      episodeNumbersOf(activeSeason).filter((number) => number <= last),
      true,
      `Watched episodes 1 to ${last}.`,
    );

  const handleMarkSeriesWatched = () => {
    onMarkSeriesWatched?.();
    changeTicks(
      Object.fromEntries(
        seasonsState.flatMap((season) =>
          episodeNumbersOf(season).map((number) => [`${season.seasonNumber}:${number}`, true]),
        ),
      ),
      (title) =>
        batchSeriesProgressAction({
          ...title,
          watched: true,
          seasons: seasonsState.map((season) => ({
            seasonNumber: season.seasonNumber,
            episodeCount: season.episodeCount || season.episodes?.length || 1,
          })),
        }),
      () => "Marked entire series as watched.",
    );
  };

  const handleMarkSeriesUnwatched = () =>
    changeTicks(
      Object.fromEntries(Object.keys(watchedMap).map((key) => [key, false])),
      (title) => batchSeriesProgressAction({ ...title, watched: false }),
      () => "Marked series as unwatched.",
    );

  if (!seasonsState || seasonsState.length === 0) {
    return (
      <section
        aria-labelledby="episodes-section-heading"
        className={cn(
          "glass-2 rounded-[12px] p-5 sm:p-7 border border-divider shadow-sm space-y-6",
          className,
        )}
      >
        <div className="space-y-1">
          <h2
            id="episodes-section-heading"
            className="text-lg sm:text-xl font-display font-bold text-ink tracking-tight flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
            Episodes
          </h2>
          <p className="text-xs text-ink-muted">
            Track individual episodes or mark entire seasons with one click.
          </p>
        </div>

        <div className="p-8 text-center glass-1 rounded-2xl border border-divider space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full glass-2 flex items-center justify-center text-ink-muted">
            <Tv className="w-6 h-6 text-accent/80" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-display font-bold text-ink">No episode details yet</h3>
            <p className="text-xs text-ink-secondary max-w-sm mx-auto">
              You can still mark the whole series as watched.
            </p>
          </div>
          {onMarkSeriesWatched && (
            <Button variant="secondary" size="small" onClick={onMarkSeriesWatched} className="mt-2">
              Mark series watched
            </Button>
          )}
        </div>
      </section>
    );
  }

  const knownTotal = seasonsState.every((season) => season.episodeCountKnown !== false);
  const progressLabel =
    activeSeason?.episodeCountKnown === false
      ? `${activeSeasonWatchedCount} episodes watched · total unconfirmed`
      : `${activeSeasonWatchedCount} / ${activeSeasonTotalEpisodes} episodes - ${activeSeasonPercentage}%`;

  return (
    <section
      aria-labelledby="episodes-section-heading"
      className={cn(
        "glass-2 rounded-[12px] p-5 sm:p-7 border border-divider shadow-sm space-y-6",
        // The menu of the last episodes reaches over the next section.
        "relative has-[[role=menu]]:z-1",
        className,
      )}
    >
      {/* 1. Header with title & Continue primary action (Day 34) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h2
              id="episodes-section-heading"
              className="text-lg sm:text-xl font-display font-bold text-ink tracking-tight flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
              Episodes
            </h2>

            {/* Overall series completion badge (Day 34) */}
            {seriesProgress.totalEpisodes > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs tabular-nums font-medium glass-2 text-ink-muted border border-divider">
                <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                {knownTotal
                  ? `${seriesProgress.watchedEpisodes} / ${seriesProgress.totalEpisodes} (${seriesProgress.percentage}%)`
                  : `${seriesProgress.watchedEpisodes} episodes watched`}
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted">
            Track individual episodes or mark entire seasons with one click.
          </p>
        </div>

        {/* Primary Continue Button / All Watched Indicator (Day 34) */}
        {seriesProgress.nextUp ? (
          <Button
            variant="primary"
            size="small"
            onClick={() => {
              const targetSeason = seriesProgress.nextUp!.seasonNumber;
              const targetEp = seriesProgress.nextUp!.episodeNumber;
              // First, because one action waits for the other, and the names of the episodes can
              // take seconds.
              handleToggle(targetEp, targetSeason);
              if (selectedSeasonNumber !== targetSeason) {
                handleSelectSeason(targetSeason);
              }
            }}
            className="self-start sm:self-auto shadow-md"
          >
            Continue S{seriesProgress.nextUp.seasonNumber} E{seriesProgress.nextUp.episodeNumber}
          </Button>
        ) : seriesProgress.isCompleted ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-status-watched-text border border-emerald-500/25 text-xs font-bold tabular-nums self-start sm:self-auto">
            <Check className="w-4 h-4 text-status-watched-text stroke-[2.5]" aria-hidden="true" />
            All Episodes Watched
          </span>
        ) : null}
      </div>

      {/* 2. Season Selector Pills (if > 1 season) */}
      {seasonsState.length > 1 && (
        <SeasonSelector
          seasons={seasonSelectorItems}
          selectedSeason={selectedSeasonNumber}
          onSelectSeason={handleSelectSeason}
        />
      )}

      {/* 3. Progress Bar & Batch Controls (UI Spec 9.13 & 9.14) */}
      <div className="glass-1 rounded-2xl p-4 border border-divider space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex-1 max-w-md">
            <p className="text-xs font-semibold text-ink-soft mb-2">
              Season {activeSeason?.seasonNumber}
              {activeSeasonProgress.isCompleted ? " · Watched" : ""}
            </p>
            {activeSeason?.episodeCountKnown === false ? (
              <p className="text-xs text-ink-muted">{progressLabel}</p>
            ) : (
              <ProgressBar
                value={activeSeasonWatchedCount}
                max={activeSeasonTotalEpisodes || 1}
                showPercent
                label={progressLabel}
              />
            )}
          </div>

          {/* Batch overflow buttons (section 9.15) */}
          <div className="flex flex-wrap items-center gap-2 pt-1 sm:pt-0">
            {activeSeasonWatchedCount < (activeSeason?.episodeCount || 1) ? (
              <button
                type="button"
                onClick={() => handleMarkSeason(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium glass-2 text-ink-soft hover:text-ink border border-divider hover:border-divider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer select-none"
              >
                <CheckCheck className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                Mark Season Watched
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleMarkSeason(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium glass-2 text-ink-soft hover:text-ink border border-divider hover:border-divider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer select-none"
              >
                <RotateCcw className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                Reset Season
              </button>
            )}

            {seriesProgress.isCompleted ? (
              <button
                type="button"
                onClick={handleMarkSeriesUnwatched}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium glass-2 text-ink-soft hover:text-ink border border-divider hover:border-divider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer select-none"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                Reset Series
              </button>
            ) : (
              <button
                type="button"
                onClick={handleMarkSeriesWatched}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/15 text-accent hover:bg-accent/25 border border-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer select-none"
              >
                <CheckCheck className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                Mark Series Watched
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Episode List Breakdown (Loading, Episodes, or Spec Empty State) */}
      <div className="space-y-2">
        {activeEpisodes.length === 0 && loadingSeasons.includes(activeSeason.seasonNumber) ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-[64px] sm:h-[60px] rounded-xl glass-1 border border-divider animate-pulse flex items-center px-4 gap-3"
              >
                <div className="w-7 h-7 rounded-full bg-white/10" />
                <div className="w-6 h-4 rounded bg-white/10" />
                <div className="flex-1 space-y-1.5">
                  <div className="w-1/3 h-3.5 rounded bg-white/10" />
                  <div className="w-1/4 h-2.5 rounded bg-white/5" />
                </div>
              </div>
            ))}
          </div>
        ) : activeEpisodes.length > 0 ? (
          activeEpisodes.map((ep) => {
            const isWatched = !!watchedMap[`${activeSeason?.seasonNumber}:${ep.episodeNumber}`];
            const isNextUp = ep.episodeNumber === nextUpEpisodeNumber;

            return (
              <EpisodeRow
                key={`${activeSeason?.seasonNumber}-${ep.episodeNumber}`}
                episodeNumber={ep.episodeNumber}
                seasonNumber={activeSeason?.seasonNumber}
                name={ep.name}
                airDate={ep.airDate}
                runtime={ep.runtime}
                overview={ep.overview}
                isWatched={isWatched}
                isNextUp={isNextUp}
                isAired={ep.isAired ?? true}
                onToggleWatched={handleToggle}
                onMarkUpToWatched={handleMarkUpToWatched}
              />
            );
          })
        ) : (
          <div className="p-8 text-center glass-1 rounded-2xl border border-divider space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full glass-2 flex items-center justify-center text-ink-muted">
              <Tv className="w-6 h-6 text-accent/80" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-display font-bold text-ink">No episode details yet</h3>
              <p className="text-xs text-ink-secondary max-w-sm mx-auto">
                You can still mark the whole series as watched.
              </p>
            </div>
            {onMarkSeriesWatched && (
              <Button
                variant="secondary"
                size="small"
                onClick={onMarkSeriesWatched}
                className="mt-2"
              >
                Mark series watched
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
