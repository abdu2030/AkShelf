import type { MediaTypeFilter, StatusFilter } from "@/components/library/library-filters";
import { TAG_LIMIT, toTagName } from "@/lib/tags/tag";
import { sortOptions, type SortDirection, type SortField } from "@/lib/utils/sort";

/** Everything the library view can be linked to, for example `/library?status=WATCHED`. */
export interface LibraryFilterState {
  type: MediaTypeFilter;
  status: StatusFilter;
  /** A name as it is in the link. There may be no such tag any more. */
  tag: string | null;
  sortField: SortField;
  sortDirection: SortDirection;
}

export const defaultLibraryFilters: LibraryFilterState = {
  type: "ALL",
  status: "ALL",
  tag: null,
  sortField: "RECENTLY_UPDATED",
  sortDirection: "desc",
};

const types: readonly MediaTypeFilter[] = ["ALL", "MOVIE", "TV", "ANIME"];
const statuses: readonly StatusFilter[] = [
  "ALL",
  "WATCHING",
  "WATCHED",
  "PLAN_TO_WATCH",
  "ON_HOLD",
  "DROPPED",
];

function toSlug(field: SortField): string {
  return field.toLowerCase().replaceAll("_", "-");
}

/** Reads filters from a query string. Anything unknown falls back to the default. */
export function parseLibraryFilters(params: Pick<URLSearchParams, "get">): LibraryFilterState {
  const type = params.get("type")?.toUpperCase();
  const status = params.get("status")?.toUpperCase();
  const tag = toTagName(params.get("tag") ?? "");
  const [, sortSlug, direction] = params.get("sort")?.match(/^([a-z-]+)-(asc|desc)$/) ?? [];
  const sort = sortOptions.find((option) => toSlug(option.field) === sortSlug);

  return {
    type: types.find((value) => value === type) ?? defaultLibraryFilters.type,
    status: statuses.find((value) => value === status) ?? defaultLibraryFilters.status,
    tag: tag && tag.length <= TAG_LIMIT ? tag : null,
    sortField: sort?.field ?? defaultLibraryFilters.sortField,
    sortDirection: sort ? (direction as SortDirection) : defaultLibraryFilters.sortDirection,
  };
}

/** The inverse of `parseLibraryFilters`. Defaults are left out to keep links short. */
export function libraryHref(filters: LibraryFilterState): string {
  const params = new URLSearchParams();
  if (filters.type !== defaultLibraryFilters.type) params.set("type", filters.type);
  if (filters.status !== defaultLibraryFilters.status) params.set("status", filters.status);
  if (filters.tag) params.set("tag", filters.tag);
  if (
    filters.sortField !== defaultLibraryFilters.sortField ||
    filters.sortDirection !== defaultLibraryFilters.sortDirection
  ) {
    params.set("sort", `${toSlug(filters.sortField)}-${filters.sortDirection}`);
  }
  const query = params.toString();
  return query ? `/library?${query}` : "/library";
}

/** The library with only the titles that have this tag. */
export const tagHref = (tag: string) => libraryHref({ ...defaultLibraryFilters, tag });
