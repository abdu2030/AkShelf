const IMAGE_HOSTS = [
  "https://image.tmdb.org",
  "https://s4.anilist.co",
  "https://media.kitsu.io",
  "https://images.unsplash.com",
];

/**
 * Builds the Content Security Policy.
 *
 * Pages pass a nonce that is new for every request: only scripts carrying it run, plus the
 * chunks those scripts load. Without a nonce, inline scripts do not run at all.
 */
export function buildContentPolicy(nonce?: string): string {
  const scripts = ["'self'"];
  if (nonce) scripts.push(`'nonce-${nonce}'`, "'strict-dynamic'");
  // React's development overlay needs eval; the production bundle does not.
  if (process.env.NODE_ENV === "development") scripts.push("'unsafe-eval'");

  return [
    "default-src 'self'",
    `script-src ${scripts.join(" ")}`,
    // Style attributes set from data, such as progress bar widths, cannot carry a nonce.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${IMAGE_HOSTS.join(" ")}`,
    "font-src 'self' data:",
    // The browser only talks to this app. TMDB, AniList and the database are server-side.
    "connect-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}
