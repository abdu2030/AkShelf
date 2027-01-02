import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Sparkles, Star } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { WatchStatusType } from "@/components/ui/status-badge";
import { MediaType } from "@/components/title/media-card";
import { formatRating } from "@/lib/utils/format";
import { metadataService } from "@/lib/metadata";
import { answerInTime, isMissingTitle } from "@/lib/metadata/outage";
import { CatalogueAwayNotice, TitleOutOfReach } from "@/components/title/catalogue-away";
import { CastMemberItem, CastPreview } from "@/components/title/cast-preview";
import { MetadataPanel } from "@/components/title/metadata-panel";
import { TitleHero } from "@/components/title/title-hero";
import { posterTransitionName } from "@/lib/motion/poster-handoff";
import { SeasonEpisodesSection } from "@/components/title/season-episodes-section";
import { StatusSelector } from "@/components/title/status-selector";
import { RatingControl } from "@/components/title/rating-control";
import { DateTracker } from "@/components/title/date-tracker";
import { NoteEditor } from "@/components/title/note-editor";
import { TagEditor } from "@/components/title/tag-editor";
import { ViewingTimeline } from "@/components/title/viewing-timeline";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { Prisma } from "@prisma/client";
import { computeSeriesProgress, getTitleProgressFromDb } from "@/lib/progress";
import { repairCompletedTitle } from "@/lib/progress/repair-completion";
import { readTags } from "@/lib/tags/title-tags";
import { readRewatches } from "@/lib/watches/rewatches";
import { persistTitleSeasons } from "@/lib/season/storage";
import { needsDetails, withDetails } from "@/lib/episode/details";
import { MovieWatchSection, MovieQuickCheckButton } from "@/components/title/movie-watch-section";

/** AniList says it by leaving the seasons out. A single episode is offered like a film as well. */
const isAnimeFilm = (
  seasons: { episodeCount: number; episodeCountKnown?: boolean }[] | undefined,
): boolean =>
  !seasons?.length ||
  (seasons.length === 1 && seasons[0].episodeCountKnown !== false && seasons[0].episodeCount <= 1);

type DbTitleRecord = Prisma.TitleGetPayload<{
  include: {
    seasons: {
      include: {
        episodes: true;
      };
    };
    userTitles: true;
  };
}>;

interface TitleDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ type?: string; season?: string }>;
}

interface ResolvedTitleData {
  id: string;
  externalSource: "tmdb" | "anilist";
  externalId: string;
  title: string;
  originalTitle?: string | null;
  type: MediaType;
  year?: number | null;
  releaseDate?: string | null;
  overview?: string | null;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  genres: string[];
  runtime?: number | null;
  statusText?: string | null;
  voteAverage?: number | null;
  voteCount?: number | null;
  director?: string | null;
  studios?: string[] | null;
  trailerUrl?: string | null;
  cast?: CastMemberItem[];
  totalEpisodes?: number | null;
  catalogVerified?: boolean;
  /** Whether an anime is a film. Null if nobody knows yet. */
  isFilm?: boolean | null;
  /** The catalogue did not answer, so this is only what the shelf knows. */
  isCatalogueAway?: boolean;
  userStatus?: WatchStatusType | null;
  userRating?: number | null;
  startedAt?: string | null;
  watchedAt?: string | null;
  userNote: string | null;
  /** When the shelf was read, to tell whether this page is older than the last save of the note. */
  readAt: number;
  seasons?: Array<{
    seasonNumber: number;
    name: string;
    episodeCount: number;
    episodeCountKnown?: boolean;
    episodes?: Array<{
      episodeNumber: number;
      name: string;
      runtime?: number | null;
      airDate?: string | null;
      overview?: string | null;
      stillUrl?: string | null;
    }>;
  }>;
}

// Unified resolver for database titles, external IDs, and search navigation.
// A failed shelf query throws: going on without it would show a tracked title as untracked.
// Gives the name of the catalogue if only that could tell whether there is such a title.
async function resolveTitleDetails(
  id: string,
  userId: string,
  hintType?: MediaType,
  hintSeason?: number,
): Promise<ResolvedTitleData | "tmdb" | "anilist" | null> {
  const decodedId = decodeURIComponent(id).trim();
  const readAt = Date.now();

  // Helper to extract composite source, type, and external ID
  // e.g. "tmdb-tv:5920", "tmdb:tv:5920", "tmdb-movie:5920", "tmdb:5920", "anilist:16498"
  let parsedSource: "tmdb" | "anilist" | null = null;
  let parsedExternalId: string | null = null;
  let inferredType: MediaType | undefined = hintType;

  const typedMatch = decodedId.match(/^(tmdb|anilist)[:\-](tv|movie)[:\-](.+)$/i);
  if (typedMatch) {
    parsedSource = typedMatch[1].toLowerCase() as "tmdb" | "anilist";
    inferredType = typedMatch[2].toUpperCase() as MediaType;
    parsedExternalId = typedMatch[3];
  } else {
    const simpleMatch = decodedId.match(/^(tmdb|anilist)[:\-](.+)$/i);
    if (simpleMatch) {
      parsedSource = simpleMatch[1].toLowerCase() as "tmdb" | "anilist";
      parsedExternalId = simpleMatch[2];
    }
  }

  // Check if ID refers to a database record (e.g. "db-cmvc5p3zc0000lqyos10oe8ov" or a cuid)
  let dbTitle: DbTitleRecord | null = null;
  const isDbPrefixed = decodedId.startsWith("db-");
  const rawDbId = decodedId.replace(/^db-/, "");

  if (isDbPrefixed || /^[a-z0-9]{20,32}$/i.test(decodedId)) {
    dbTitle = await withDbRetry(
      () =>
        prisma.title.findUnique({
          where: { id: rawDbId },
          include: {
            seasons: {
              orderBy: { seasonNumber: "asc" },
              include: {
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                },
              },
            },
            userTitles: { where: { userId } },
          },
        }),
      { label: "resolveTitleDetails:byId" },
    );
  }

  const source = (dbTitle?.externalSource as "tmdb" | "anilist") || parsedSource;
  const externalId = dbTitle?.externalId || parsedExternalId;

  // If we have source & externalId, query DB by externalSource_externalId if not already fetched
  if (source && externalId && !dbTitle) {
    dbTitle = await withDbRetry(
      () =>
        prisma.title.findUnique({
          where: {
            externalSource_externalId: {
              externalSource: source,
              externalId,
            },
          },
          include: {
            seasons: {
              orderBy: { seasonNumber: "asc" },
              include: {
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                },
              },
            },
            userTitles: { where: { userId } },
          },
        }),
      { label: "resolveTitleDetails:byExternal" },
    );
  }

  // Calculate effectiveType AFTER dbTitle has been resolved to guarantee TV vs Movie disambiguation
  const effectiveType: MediaType | undefined =
    hintType || (dbTitle?.type as MediaType) || inferredType;

  // Extract real user title data from DB if available
  const userTitle = dbTitle?.userTitles?.[0];
  const userStatus = (userTitle?.status as WatchStatusType) || null;
  const userRating = userTitle?.rating ?? null;
  const startedAt = userTitle?.startedAt ? userTitle.startedAt.toISOString() : null;
  const watchedAt = userTitle?.watchedAt ? userTitle.watchedAt.toISOString() : null;
  const userNote = userTitle?.note ?? null;

  let isCatalogueAway = false;
  if (source && externalId) {
    try {
      const details = metadataService.getTitleDetails(source, externalId, effectiveType);
      // A title on the shelf can be shown without them.
      const mediaResult = await (dbTitle ? answerInTime(source, details) : details);
      isCatalogueAway = !mediaResult;
      if (mediaResult) {
        const isFilm = mediaResult.type === "ANIME" ? isAnimeFilm(mediaResult.seasons) : null;
        if (dbTitle && mediaResult.seasons) {
          const missingOrChanged = mediaResult.seasons.filter((season) => {
            const stored = dbTitle.seasons.find((s) => s.seasonNumber === season.seasonNumber);
            return !stored || stored.episodeCount !== season.episodeCount;
          });
          try {
            await persistTitleSeasons(prisma, dbTitle.id, missingOrChanged);
          } catch {
            // Fresh catalog data can still render when metadata persistence is unavailable.
          }
        }
        // Auto-heal missing DB poster/metadata if DB title exists and types match. The length is for
        // the statistics, and this page is where a title gets on the shelf.
        const runtime = mediaResult.runtime || dbTitle?.runtime || null;
        if (
          dbTitle &&
          mediaResult.type === dbTitle.type &&
          (!dbTitle.posterUrl ||
            !dbTitle.backdropUrl ||
            !dbTitle.overview ||
            !dbTitle.year ||
            dbTitle.runtime !== runtime ||
            (isFilm !== null && dbTitle.isFilm !== isFilm))
        ) {
          try {
            await prisma.title.update({
              where: { id: dbTitle.id },
              data: {
                posterUrl: mediaResult.posterUrl || dbTitle.posterUrl,
                backdropUrl: mediaResult.backdropUrl || dbTitle.backdropUrl,
                year: mediaResult.year || dbTitle.year,
                overview: mediaResult.overview || dbTitle.overview,
                genres: mediaResult.genres?.length ? mediaResult.genres : dbTitle.genres,
                runtime,
                isFilm,
              },
            });
          } catch {
            // Ignore DB update error
          }
        }

        return {
          id: dbTitle ? `db-${dbTitle.id}` : mediaResult.id,
          externalSource: mediaResult.externalSource,
          externalId: mediaResult.externalId,
          title:
            dbTitle && dbTitle.type === mediaResult.type
              ? mediaResult.title
              : dbTitle?.title || mediaResult.title,
          originalTitle: mediaResult.originalTitle || null,
          type: (dbTitle?.type as MediaType) || mediaResult.type,
          year: mediaResult.year || dbTitle?.year || null,
          releaseDate: mediaResult.releaseDate || null,
          overview: mediaResult.overview || dbTitle?.overview || null,
          posterUrl: mediaResult.posterUrl || dbTitle?.posterUrl || null,
          backdropUrl: mediaResult.backdropUrl || dbTitle?.backdropUrl || null,
          genres: mediaResult.genres.length > 0 ? mediaResult.genres : dbTitle?.genres || [],
          runtime: mediaResult.runtime || null,
          statusText: mediaResult.status || null,
          voteAverage: mediaResult.voteAverage || null,
          voteCount: mediaResult.voteCount || null,
          director: mediaResult.director || null,
          studios: mediaResult.studios || null,
          trailerUrl: mediaResult.trailerUrl || null,
          cast: mediaResult.cast || [],
          totalEpisodes: mediaResult.totalEpisodes || null,
          catalogVerified: true,
          isFilm,
          userStatus,
          userRating,
          startedAt,
          watchedAt,
          userNote,
          readAt,
          seasons: await (async () => {
            let seasons = mediaResult.seasons;
            if (
              source === "tmdb" &&
              (effectiveType === "TV" || mediaResult.type === "TV") &&
              seasons &&
              seasons.length > 0
            ) {
              const targetSeasonNum =
                hintSeason && seasons.some((s) => s.seasonNumber === hintSeason)
                  ? hintSeason
                  : seasons[0].seasonNumber;
              try {
                const seasonDetails = await answerInTime(
                  source,
                  metadataService.getTvSeason(externalId, targetSeasonNum),
                );
                seasons = seasons.map((s) =>
                  s.seasonNumber === targetSeasonNum && seasonDetails ? seasonDetails : s,
                );
              } catch {
                // Keep season summaries if season details unavailable
              }
            }

            // If dbTitle already has persisted episodes for any season, merge them in so user doesn't have to re-fetch
            if (dbTitle?.seasons && dbTitle.seasons.length > 0 && seasons) {
              seasons = seasons.map((s) => {
                const dbSeason = dbTitle!.seasons.find(
                  (dbs) => dbs.seasonNumber === s.seasonNumber,
                );
                if (
                  dbSeason &&
                  dbSeason.episodes &&
                  dbSeason.episodes.length > 0 &&
                  (!s.episodes || s.episodes.length === 0)
                ) {
                  return {
                    ...s,
                    name: s.name || dbSeason.name || `Season ${s.seasonNumber}`,
                    episodes: dbSeason.episodes.map((ep) => ({
                      episodeNumber: ep.episodeNumber,
                      name: ep.name ?? `Episode ${ep.episodeNumber}`,
                      airDate: ep.airDate,
                      runtime: ep.runtime,
                    })),
                  };
                }
                return s;
              });
            }

            return seasons;
          })(),
        };
      }
    } catch (err) {
      isCatalogueAway = !isMissingTitle(err);
      console.warn(
        "[TitleDetailPage] External metadata fetch unavailable:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  // 4. Fallback if external metadata fetch failed or rate-limited: hydrate purely from dbTitle!
  if (dbTitle) {
    return {
      id: `db-${dbTitle.id}`,
      externalSource: dbTitle.externalSource as "tmdb" | "anilist",
      externalId: dbTitle.externalId,
      title: dbTitle.title,
      type: dbTitle.type as MediaType,
      year: dbTitle.year,
      overview: dbTitle.overview,
      posterUrl: dbTitle.posterUrl,
      backdropUrl: dbTitle.backdropUrl,
      genres: dbTitle.genres,
      runtime: dbTitle.type === "MOVIE" || dbTitle.isFilm ? dbTitle.runtime : null,
      isFilm: dbTitle.isFilm,
      isCatalogueAway,
      userStatus,
      userRating,
      startedAt,
      watchedAt,
      userNote,
      readAt,
      seasons: dbTitle.seasons.map((s) => ({
        seasonNumber: s.seasonNumber,
        name: s.name ?? `Season ${s.seasonNumber}`,
        episodeCount: s.episodeCount,
        episodes: s.episodes.map((ep) => ({
          episodeNumber: ep.episodeNumber,
          name: ep.name ?? `Episode ${ep.episodeNumber}`,
          airDate: ep.airDate,
          runtime: ep.runtime,
        })),
      })),
    };
  }

  return isCatalogueAway ? source : null;
}

export default async function TitleDetailPage({ params, searchParams }: TitleDetailPageProps) {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const hintType = (resolvedSearchParams?.type?.toUpperCase() as MediaType) || undefined;
  const parsedSeason = resolvedSearchParams?.season
    ? parseInt(resolvedSearchParams.season, 10)
    : undefined;
  const hintSeason = !isNaN(Number(parsedSeason)) ? Number(parsedSeason) : undefined;
  const session = await auth();
  const userId = session?.user?.id;
  // The proxy already sends signed-out visitors away. This keeps the page private without it.
  if (!userId) redirect("/login");

  const titleData = await resolveTitleDetails(id, userId, hintType, hintSeason);

  if (!titleData) {
    return (
      <AppShell>
        <div className="max-w-4xl mx-auto py-12 px-4 text-center">
          <div className="glass-2 rounded-2xl p-8 max-w-md mx-auto space-y-4">
            <h1 className="text-xl font-display font-bold text-ink">Title Not Found</h1>
            <p className="text-sm text-ink-muted">
              We couldn&apos;t locate the requested title (&quot;{decodeURIComponent(id)}&quot;) in
              your library or external catalogs.
            </p>
            <Link
              href="/library"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-fill text-accent-ink font-medium text-sm hover:opacity-95 transition-opacity"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Library
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (typeof titleData === "string") {
    return (
      <AppShell>
        <TitleOutOfReach source={titleData} />
      </AppShell>
    );
  }

  const isMovie =
    titleData.type === "MOVIE" ||
    (titleData.type === "ANIME" &&
      // Without seasons, the shelf may just not know them yet.
      (titleData.isFilm ?? (!!titleData.seasons?.length && isAnimeFilm(titleData.seasons))));

  const [dbProgress, tags, rewatches] = await Promise.all([
    getTitleProgressFromDb({
      userId,
      titleId: titleData.id,
      externalSource: titleData.externalSource,
      externalId: titleData.externalId,
    }),
    titleData.userStatus
      ? readTags(userId, { source: titleData.externalSource, id: titleData.externalId })
      : null,
    titleData.userStatus
      ? readRewatches(userId, { source: titleData.externalSource, id: titleData.externalId })
      : [],
  ]);

  const seriesProgress = dbProgress
    ? computeSeriesProgress(titleData.seasons ?? [], dbProgress.watchedMap)
    : null;
  const knownTotal =
    titleData.catalogVerified &&
    titleData.seasons?.every((s) => s.episodeCountKnown !== false && s.episodeCount > 0);
  if (
    titleData.id.startsWith("db-") &&
    titleData.userStatus === "WATCHING" &&
    titleData.catalogVerified &&
    dbProgress
  ) {
    const repaired = await repairCompletedTitle(
      userId,
      titleData.id.slice(3),
      titleData.seasons ?? [],
      dbProgress.watchedMap,
    ).catch(() => null);
    if (repaired) {
      titleData.userStatus = repaired.status;
      titleData.watchedAt = repaired.watchedAt?.toISOString() ?? null;
    }
  }
  // The same rule as in the database, which has a row for the first watch.
  const hasFirstWatch = titleData.userStatus === "WATCHED" || Boolean(titleData.watchedAt);
  // Load the selected/next season on the first render, even if only Season 1 was saved before.
  const selectedSeason = hintSeason ?? seriesProgress?.defaultSeasonNumber;
  const targetSeason = titleData.seasons?.find((s) => s.seasonNumber === selectedSeason);
  if (
    !isMovie &&
    titleData.externalSource === "tmdb" &&
    !titleData.isCatalogueAway &&
    targetSeason &&
    needsDetails(targetSeason)
  ) {
    try {
      const loaded = await answerInTime(
        titleData.externalSource,
        metadataService.getTvSeason(titleData.externalId, targetSeason.seasonNumber),
      );
      titleData.seasons = titleData.seasons?.map((s) =>
        loaded && s.seasonNumber === loaded.seasonNumber
          ? { ...loaded, episodes: withDetails(s.episodes, loaded.episodes) }
          : s,
      );
    } catch {
      /* Season tabs and batch tracking remain available if episode names cannot load. */
    }
  }

  return (
    <AppShell>
      <div className="w-full space-y-6 pb-16">
        {/* Navigation back to library */}
        <div>
          <Link
            href="/library"
            transitionTypes={["nav-back"]}
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted hover:text-ink transition-colors px-3 py-1.5 rounded-lg hover:bg-surface-elevated/40"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Library
          </Link>
        </div>

        {titleData.isCatalogueAway && <CatalogueAwayNotice source={titleData.externalSource} />}

        {/* 1. Hero Title Section (Section 8.3 & Page 38) */}
        <TitleHero
          title={titleData.title}
          type={titleData.type}
          year={titleData.year}
          releaseDate={titleData.releaseDate}
          overview={titleData.overview}
          posterUrl={titleData.posterUrl}
          backdropUrl={titleData.backdropUrl}
          genres={titleData.genres}
          runtime={titleData.runtime}
          totalEpisodes={titleData.totalEpisodes}
          status={titleData.userStatus}
          rating={titleData.userRating}
          voteAverage={titleData.voteAverage}
          posterName={posterTransitionName(id)}
        />

        {/* 2. Your Shelf Panel (Section 10.4 & Page 38) */}
        <section
          aria-labelledby="your-shelf-heading"
          // The open list of tags has to cover the next section.
          className="surface-1 rise relative rounded-2xl p-5 sm:p-6 space-y-4 has-[[role=listbox]]:z-10"
        >
          <div className="flex items-center justify-between">
            <h2
              id="your-shelf-heading"
              className="text-xs font-bold uppercase tracking-wider text-accent flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Your Shelf
            </h2>
            {titleData.userStatus ? (
              <span className="text-xs text-ink-muted font-medium">Currently tracked</span>
            ) : (
              <span className="text-xs text-ink-muted font-medium">Not on your shelf yet</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <StatusSelector
                currentStatus={titleData.userStatus}
                titleExternalSource={titleData.externalSource}
                titleExternalId={titleData.externalId}
                titleName={titleData.title}
                mediaType={titleData.type}
                posterUrl={titleData.posterUrl}
                backdropUrl={titleData.backdropUrl}
                year={titleData.year}
                overview={titleData.overview}
              />

              {isMovie && (
                <MovieQuickCheckButton
                  titleExternalSource={titleData.externalSource}
                  titleExternalId={titleData.externalId}
                  titleName={titleData.title}
                  mediaType={titleData.type}
                  year={titleData.year}
                  posterUrl={titleData.posterUrl}
                  backdropUrl={titleData.backdropUrl}
                  overview={titleData.overview}
                  currentStatus={titleData.userStatus}
                  watchedAt={titleData.watchedAt}
                />
              )}

              {titleData.userRating != null && titleData.userRating > 0 && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-accent border border-amber-500/20">
                  <Star className="w-3.5 h-3.5 fill-amber-500" aria-hidden="true" />
                  {formatRating(titleData.userRating)}
                </span>
              )}

              {!isMovie && dbProgress && (
                <span className="text-xs text-ink-muted tabular-nums font-medium">
                  {knownTotal
                    ? `Progress: ${seriesProgress!.watchedEpisodes} / ${seriesProgress!.totalEpisodes} eps (${seriesProgress!.percentage}%)`
                    : `${seriesProgress!.watchedEpisodes} episodes watched · total unconfirmed`}
                </span>
              )}
            </div>

            <div className="text-xs text-ink-muted">
              {titleData.userStatus
                ? "Click status to change or untrack"
                : "Save this title to begin tracking"}
            </div>
          </div>

          {/* Interactive Rating Control (Day 24, Spec Section 9.8) */}
          <div className="pt-3 border-t border-divider">
            <RatingControl
              currentRating={titleData.userRating}
              titleExternalSource={titleData.externalSource}
              titleExternalId={titleData.externalId}
              titleName={titleData.title}
              mediaType={titleData.type}
            />
          </div>

          {/* Interactive Date Tracker (Day 25, Spec P14 & Roadmap) */}
          <div className="pt-3 border-t border-divider">
            <DateTracker
              startedAt={titleData.startedAt}
              watchedAt={titleData.watchedAt}
              titleExternalSource={titleData.externalSource}
              titleExternalId={titleData.externalId}
              titleName={titleData.title}
              mediaType={titleData.type}
              status={titleData.userStatus}
            />
          </div>

          {(hasFirstWatch || rewatches.length > 0) && (
            <div className="border-t border-divider pt-3">
              <ViewingTimeline
                key={`${titleData.externalSource}:${titleData.externalId}`}
                source={titleData.externalSource}
                id={titleData.externalId}
                titleName={titleData.title}
                hasFirstWatch={hasFirstWatch}
                firstWatchedAt={titleData.watchedAt ?? null}
                rewatches={rewatches}
              />
            </div>
          )}

          {tags && (
            <div className="border-t border-divider pt-3">
              <TagEditor
                key={`${titleData.externalSource}:${titleData.externalId}`}
                source={titleData.externalSource}
                id={titleData.externalId}
                titleName={titleData.title}
                tags={tags}
              />
            </div>
          )}

          {titleData.userStatus && (
            <div className="border-t border-divider pt-3">
              <NoteEditor
                key={`${titleData.externalSource}:${titleData.externalId}`}
                source={titleData.externalSource}
                id={titleData.externalId}
                titleName={titleData.title}
                note={titleData.userNote}
                readAt={titleData.readAt}
              />
            </div>
          )}
        </section>

        {/* 5. Watch Tracking Section: Seasons & Episodes (for TV/Series) or Dedicated Movie Watch Section (for Movies/Anime Movies) */}
        {isMovie ? (
          <MovieWatchSection
            titleExternalSource={titleData.externalSource}
            titleExternalId={titleData.externalId}
            titleName={titleData.title}
            mediaType={titleData.type}
            year={titleData.year}
            runtime={titleData.runtime}
            posterUrl={titleData.posterUrl}
            backdropUrl={titleData.backdropUrl}
            overview={titleData.overview}
            currentStatus={titleData.userStatus}
            watchedAt={titleData.watchedAt}
          />
        ) : (
          <SeasonEpisodesSection
            seasons={titleData.seasons || []}
            initialWatchedMap={dbProgress?.watchedMap}
            userCurrentSeason={selectedSeason}
            userCurrentEpisode={seriesProgress?.nextUp?.episodeNumber}
            titleExternalSource={titleData.externalSource}
            titleExternalId={titleData.externalId}
            titleName={titleData.title}
            mediaType={titleData.type}
          />
        )}
        {/* 3. Cast Preview Section (Section 10.4) */}
        <CastPreview cast={titleData.cast} />

        {/* 4. Metadata Overview Panel (Section 10.4 & 8.6) */}
        <MetadataPanel
          originalTitle={titleData.originalTitle}
          director={titleData.director}
          studios={titleData.studios}
          releaseDate={titleData.releaseDate}
          runtime={titleData.runtime}
          status={titleData.statusText}
          voteAverage={titleData.voteAverage}
          voteCount={titleData.voteCount}
          externalSource={titleData.externalSource}
          externalId={titleData.externalId}
          trailerUrl={titleData.trailerUrl}
        />
      </div>
    </AppShell>
  );
}
