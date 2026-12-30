/**
 * Remembers the poster that was just clicked, so the title page's loading state can show that
 * same (already downloaded) image immediately instead of an empty box.
 */

export interface PosterHandoff {
  name: string;
  src: string;
}

let latest: PosterHandoff | null = null;

/** Stable view-transition name for a title route id such as "db-abc" or "tmdb:550". */
export function posterTransitionName(routeId: string): string {
  let id = routeId;
  try {
    id = decodeURIComponent(routeId);
  } catch {
    // A malformed escape sequence is still usable as a name once sanitized.
  }
  return `poster-${id.replace(/[^\w-]/g, "-")}`;
}

/** Extracts the route id from a title link, or null when the path is something else. */
export function titleRouteId(pathname: string): string | null {
  return pathname.match(/^\/title\/([^/?#]+)/)?.[1] ?? null;
}

export function rememberPoster(handoff: PosterHandoff): void {
  latest = handoff;
}

export function recallPoster(name: string): string | null {
  return latest?.name === name ? latest.src : null;
}
