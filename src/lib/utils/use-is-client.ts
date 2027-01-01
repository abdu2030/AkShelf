import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};

/**
 * `false` on the server and until React has taken over the page, which has to start with the same
 * text as on the server.
 */
export const useIsClient = () =>
  useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
