/** Shown when a change is refused because the session has ended. */
export const SIGNED_OUT_MESSAGE = "You are signed out. Sign in to save your changes.";

/** `code` on the Auth.js error raised when sign in is refused after too many attempts. */
export const LOGIN_THROTTLED_CODE = "login_throttled";

/** Raised when the stored password cannot be read, so the attempt is neither right nor wrong. */
export class PasswordLookupError extends Error {
  name = "PasswordLookupError";
}

/** Shown when a change is refused because the database cannot tell whether the session is valid. */
export const SHELF_UNAVAILABLE_MESSAGE =
  "Your shelf cannot be reached right now. Try again in a moment.";

/** Raised when the database cannot tell whether a session is still valid. */
export class SessionLookupError extends Error {
  name = "SessionLookupError";
}

/** `code` on the Auth.js error raised when the database cannot be reached during sign in. */
export const LOGIN_UNAVAILABLE_CODE = "login_unavailable";

/** `code` on the Auth.js errors raised when the password is right, but not the second step. */
export const SECOND_STEP_CODES = {
  missing: "second_step_missing",
  wrongCode: "second_step_wrong_code",
  wrongRecoveryCode: "second_step_wrong_recovery_code",
  throttled: "second_step_throttled",
  unreadable: "second_step_unreadable",
} as const;

export type SecondStepProblem = keyof typeof SECOND_STEP_CODES;

/** What was checked at sign in besides the password. */
export type SecondStep = "not-needed" | "app-code" | "recovery-code";

export const isSecondStepProblem = (
  result: SecondStep | SecondStepProblem,
): result is SecondStepProblem => result in SECOND_STEP_CODES;
