/** Shown when a change is refused because the session has ended. */
export const SIGNED_OUT_MESSAGE = "You are signed out. Sign in to save your changes.";

/** `code` on the Auth.js error raised when sign in is refused after too many attempts. */
export const LOGIN_THROTTLED_CODE = "login_throttled";

/** Raised when the stored password cannot be read, so the attempt is neither right nor wrong. */
export class PasswordLookupError extends Error {
  name = "PasswordLookupError";
}

/** `code` on the Auth.js error raised when the database cannot be reached during sign in. */
export const LOGIN_UNAVAILABLE_CODE = "login_unavailable";
