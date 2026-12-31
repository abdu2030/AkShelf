"use server";

import { auth, signIn, signOut } from "@/lib/auth";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { loginSchema, validateCallbackUrl, changePasswordSchema } from "@/lib/validation/auth";
import { verifyPasswordHash } from "@/lib/auth/password";
import { replacePassword } from "@/lib/auth/session-store";
import {
  claimAttempt,
  clearAttempts,
  passwordChangeCounters,
  releaseAttempt,
} from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";
import {
  LOGIN_THROTTLED_CODE,
  LOGIN_UNAVAILABLE_CODE,
  SHELF_UNAVAILABLE_MESSAGE,
} from "@/lib/auth/errors";

export type LoginState = {
  error?: string;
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
  });

  if (!parsed.success) {
    return {
      error: "That email or password is not right.",
    };
  }

  const targetUrl = validateCallbackUrl(
    typeof rawCallbackUrl === "string" ? rawCallbackUrl : undefined,
  );

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: targetUrl,
    });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      if ("code" in error && error.code === LOGIN_THROTTLED_CODE) {
        return { error: "Too many sign in attempts. Wait 15 minutes and try again." };
      }
      if ("code" in error && error.code === LOGIN_UNAVAILABLE_CODE) {
        return { error: SHELF_UNAVAILABLE_MESSAGE };
      }
      return { error: "That email or password is not right." };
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
  const refuseUnavailable = (error: unknown) => {
    safeLogger.error("[Auth] The password could not be changed:", error);
    return refuse(`Your password was not changed. ${SHELF_UNAVAILABLE_MESSAGE}`);
  };

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return refuse("You must be signed in to change your password.");

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message || "Invalid password details.");
  }
  const { currentPassword, newPassword } = parsed.data;

  const counters = passwordChangeCounters(session.sessionId ?? userId);
  try {
    if (!(await claimAttempt(counters))) {
      return refuse("Too many wrong passwords. Wait 15 minutes and try again.");
    }
  } catch (error) {
    return refuseUnavailable(error);
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const storedHash = user?.passwordHash ?? null;
    const isCurrent = await verifyPasswordHash(
      currentPassword,
      storedHash?.trim() || process.env.OWNER_PASSWORD_HASH,
    );

    // The second check fails if another device changed the password in the meantime.
    const isReplaced =
      isCurrent &&
      (await replacePassword({
        userId,
        storedHash,
        newHash: await bcrypt.hash(newPassword, 10),
        keepSessionId: session.sessionId,
      }));
    if (!isReplaced) return refuse("Current password is not correct.");
  } catch (error) {
    await releaseAttempt(counters);
    return refuseUnavailable(error);
  }

  await clearAttempts(counters);
  return {
    success: true,
    message: "Password updated. Every other device has been signed out.",
  };
}
