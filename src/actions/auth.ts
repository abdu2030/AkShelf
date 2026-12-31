"use server";

import { auth, signIn, signOut } from "@/lib/auth";
import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { loginSchema, validateCallbackUrl, changePasswordSchema } from "@/lib/validation/auth";
import { confirmPassword, WRONG_PASSWORD_MESSAGE } from "@/lib/auth/confirm-password";
import { currentClient } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import { replacePassword } from "@/lib/auth/session-store";
import { safeLogger } from "@/lib/security/sanitizer";
import {
  LOGIN_THROTTLED_CODE,
  LOGIN_UNAVAILABLE_CODE,
  SECOND_STEP_CODES,
  SHELF_UNAVAILABLE_MESSAGE,
} from "@/lib/auth/errors";

export type LoginState = {
  error?: string;
  /** The password was right. Now a code from the authenticator app is needed. */
  needsCode?: boolean;
};

const WRONG_CREDENTIALS: LoginState = { error: "That email or password is not right." };

const REFUSALS: Record<string, LoginState> = {
  [LOGIN_THROTTLED_CODE]: { error: "Too many sign in attempts. Wait 15 minutes and try again." },
  [LOGIN_UNAVAILABLE_CODE]: { error: SHELF_UNAVAILABLE_MESSAGE },
  [SECOND_STEP_CODES.missing]: { needsCode: true },
  [SECOND_STEP_CODES.wrongCode]: {
    needsCode: true,
    error: "That code did not work. Each code works only once, so type the newest one.",
  },
  [SECOND_STEP_CODES.wrongRecoveryCode]: {
    needsCode: true,
    error:
      "That recovery code did not work. Check it for typing mistakes. Each one works only once.",
  },
  [SECOND_STEP_CODES.throttled]: {
    needsCode: true,
    error: "Too many wrong codes. Use a recovery code, or try again later.",
  },
  [SECOND_STEP_CODES.unreadable]: {
    needsCode: true,
    error: "The server cannot check codes from your app right now. Use a recovery code.",
  },
};

export async function loginAction(
  _prevState: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const rawCallbackUrl = formData.get("callbackUrl");

  const parsed = loginSchema.safeParse({
    email: rawEmail,
    password: rawPassword,
    code: formData.get("code") ?? undefined,
  });

  if (!parsed.success) return WRONG_CREDENTIALS;

  const targetUrl = validateCallbackUrl(
    typeof rawCallbackUrl === "string" ? rawCallbackUrl : undefined,
  );

  try {
    const { email, password, code } = parsed.data;
    await signIn("credentials", {
      email,
      password,
      // Left out when empty: Auth.js would send the word "undefined".
      ...(code && { code }),
      redirectTo: targetUrl,
    });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      return ("code" in error && REFUSALS[String(error.code)]) || WRONG_CREDENTIALS;
    }
    // Next.js redirect throws an internal NEXT_REDIRECT error which must be re-thrown
    throw error;
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}

export type ChangePasswordState = {
  error?: string;
  success?: boolean;
  message?: string;
};

export async function changePasswordAction(
  _prevState: ChangePasswordState | undefined,
  formData: FormData,
): Promise<ChangePasswordState> {
  const refuse = (error: string): ChangePasswordState => ({ error, success: false });

  const session = await auth();
  const userId = session?.user?.id;
  const sessionId = session?.sessionId;
  if (!userId || !sessionId) return refuse("You must be signed in to change your password.");

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message || "Invalid password details.");
  }
  const { currentPassword, newPassword } = parsed.data;

  let newSessionId: string | null;
  try {
    const client = await currentClient();
    const confirmed = await confirmPassword({ userId, sessionId, client }, currentPassword);
    if (confirmed.error !== undefined) return refuse(confirmed.error);

    // Fails if another device changed the password in the meantime.
    newSessionId = await replacePassword({
      userId,
      storedHash: confirmed.storedHash,
      newHash: await bcrypt.hash(newPassword, 10),
      sessionId,
      client,
    });
    if (!newSessionId) return refuse(WRONG_PASSWORD_MESSAGE);
  } catch (error) {
    safeLogger.error("[Auth] The password could not be changed:", error);
    return refuse(`Your password was not changed. ${SHELF_UNAVAILABLE_MESSAGE}`);
  }
  await moveSessionCookie(newSessionId);

  return {
    success: true,
    message: "Password updated. Every other device has been signed out.",
  };
}
