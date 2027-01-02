/** In the address, so that a reload or a bookmark shows the same. Next.js notices the change. */
export function showInAddress(href: string) {
  try {
    window.history.replaceState(null, "", href);
  } catch {
    // Safari refuses more than 100 changes in 30 seconds, as from a key that is held down.
  }
}
