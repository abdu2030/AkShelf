/**
 * What to tell the reader when a server action threw. The proxy refuses changes with a message that
 * is meant for the reader. A failed connection is a TypeError.
 */
export function describeActionError(thrown: unknown, whenOffline: string): string {
  return thrown instanceof Error && !(thrown instanceof TypeError) && thrown.message
    ? thrown.message
    : whenOffline;
}
