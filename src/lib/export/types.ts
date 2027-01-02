import { z } from "zod";
import { TAG_COLORS } from "@/lib/tags/tag";
import { noteSchema } from "@/lib/validation/notes";
import { tagNameSchema } from "@/lib/validation/tags";

/**
 * Version 2 added notes, tags and rewatches. Files of version 1 can still be restored, so whatever
 * a later version adds has to be optional here.
 */
export const BACKUP_VERSION = 2;

export const mediaTypeEnum = z.enum(["MOVIE", "TV", "ANIME"]);
export const watchStatusEnum = z.enum([
  "WATCHED",
  "WATCHING",
  "PLAN_TO_WATCH",
  "ON_HOLD",
  "DROPPED",
]);

const dateString = z.string().refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");

export const exportSeasonItemSchema = z.object({
  seasonNumber: z.number().int().min(0),
  name: z.string().nullable().optional(),
  episodeCount: z.number().int().min(0),
});

const titleDetailsSchema = z.object({
  title: z.string().min(1),
  type: mediaTypeEnum,
  year: z.number().int().nullable().optional(),
  overview: z.string().nullable().optional(),
  posterUrl: z.string().nullable().optional(),
  backdropUrl: z.string().nullable().optional(),
  genres: z.array(z.string()).default([]),
  /** Missing in backups from before version 1.5, like `isFilm`. */
  runtime: z.number().int().positive().nullable().optional(),
  isFilm: z.boolean().nullable().optional(),
  externalSource: z.string().min(1),
  externalId: z.string().min(1),
  /** Missing in backups from before version 1.2. */
  seasons: z.array(exportSeasonItemSchema).default([]),
});

const ratingSchema = z.number().min(0).max(10).nullable().optional();

/** A rewatch. The first watch is the watch date of the title. */
const exportRewatchSchema = z.object({
  /** Null if the day is not known. */
  watchedAt: dateString.nullable(),
  rating: ratingSchema,
  createdAt: dateString.optional(),
});

export const exportTitleItemSchema = titleDetailsSchema.extend({
  status: watchStatusEnum,
  rating: ratingSchema,
  startedAt: dateString.nullable().optional(),
  watchedAt: dateString.nullable().optional(),
  createdAt: dateString.optional(),
  updatedAt: dateString.optional(),
  note: noteSchema.optional(),
  /** Names. Their colours are in the list of tags. */
  tags: z.array(tagNameSchema).default([]),
  rewatches: z.array(exportRewatchSchema).default([]),
});

export type ExportTitleItem = z.infer<typeof exportTitleItemSchema>;

export const exportEpisodeItemSchema = z.object({
  externalSource: z.string().min(1),
  externalId: z.string().min(1),
  titleName: z.string().min(1),
  seasonNumber: z.number().int().min(0),
  episodeNumber: z.number().int().min(1),
  episodeName: z.string().nullable().optional(),
  watchedAt: dateString,
});

export type ExportEpisodeItem = z.infer<typeof exportEpisodeItemSchema>;

export const exportHistoryItemSchema = z.object({
  externalSource: z.string().min(1),
  externalId: z.string().min(1),
  titleName: z.string().min(1),
  action: z.string().min(1),
  occurredAt: dateString,
  seasonNumber: z.number().int().min(0).nullable().optional(),
  episodeNumber: z.number().int().min(0).nullable().optional(),
});

export type ExportHistoryItem = z.infer<typeof exportHistoryItemSchema>;

export const exportTagItemSchema = z.object({
  name: tagNameSchema,
  color: z.enum(TAG_COLORS).nullable().catch(null),
  createdAt: dateString.optional(),
});

export type ExportTagItem = z.infer<typeof exportTagItemSchema>;

export const exportBackupSchema = z.object({
  app: z.literal("AkShelf"),
  version: z.string(),
  schemaVersion: z.literal([1, BACKUP_VERSION]),
  exportedAt: dateString,
  user: z.object({
    id: z.string().optional(),
    email: z.string().email(),
  }),
  stats: z.object({
    totalTitles: z.number().int().min(0),
    totalEpisodes: z.number().int().min(0),
    totalHistory: z.number().int().min(0),
    totalNotes: z.number().int().min(0).optional(),
    totalTags: z.number().int().min(0).optional(),
    totalRewatches: z.number().int().min(0).optional(),
  }),
  titles: z.array(exportTitleItemSchema),
  /**
   * Titles that are no longer on the shelf but have history or watched episodes, which could not be
   * restored without them. Missing in backups from before version 1.2.
   */
  otherTitles: z.array(titleDetailsSchema).default([]),
  tags: z.array(exportTagItemSchema).default([]),
  episodes: z.array(exportEpisodeItemSchema),
  history: z.array(exportHistoryItemSchema),
});

export type ExportDataJson = z.infer<typeof exportBackupSchema>;

export interface RestorePreview {
  exportedAt: string;
  titles: number;
  episodes: number;
  history: number;
  /** Null for a file from before notes, tags and rewatches were part of it. */
  extras: { notes: number; tags: number; rewatches: number } | null;
  /** How many of the titles are on the shelf now and may be set back. */
  titlesOnShelf: number;
  /** How many notes say something else now and will be replaced. */
  notesReplaced: number;
}

/** How many records a restore added or changed. */
export interface RestoreSummary {
  titles: number;
  episodes: number;
  history: number;
  tags: number;
  rewatches: number;
  /** Episodes and history entries left out, because the backup does not describe their title. */
  skipped: number;
}
