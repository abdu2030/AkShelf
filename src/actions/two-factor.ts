"use server";

import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { acceptCode, removeApp, startSetup, type TwoFactorSetup } from "@/lib/auth/two-factor";
import { hasEncryptionKey } from "@/lib/security/encryption";
import {
  claimAttempt,
  clearAttempts,
  codeGuessCounters,
  releaseAttempt,
} from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

export type TwoFactorState = {
  error?: string;
  /** Only in the answer to startTwoFactorAction. */
  setup?: TwoFactorSetup;
  isDone?: boolean;
};

const textOf = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

type Owner = { userId: string; sessionId: string | undefined; email: string };

/** Runs a change for the owner, and says that nothing happened when the database is away. */
async function asOwner(change: (owner: Owner) => Promise<TwoFactorState>): Promise<TwoFactorState> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { error: SIGNED_OUT_MESSAGE };
    const { id: userId, email } = session.user;
    return await change({ userId, sessionId: session.sessionId, email: email ?? "owner" });
  } catch (error) {
    safeLogger.error("[Auth] Two-factor sign-in could not be changed:", error);
    return { error: `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}` };
  }
}

/** Needs the password: a stranger at a signed-in device could otherwise connect their own phone. */
export async function startTwoFactorAction(
  _previous: TwoFactorState,
  formData: FormData,
): Promise<TwoFactorState> {
  return asOwner(async (owner) => {
    if (!hasEncryptionKey()) return { error: "The server has no ENCRYPTION_KEY yet." };

    const { error } = await confirmPassword(owner, textOf(formData, "password"));
    if (error) return { error };

    const setup = await startSetup(owner.userId, owner.email);
    return setup ? { setup } : { error: "An app is connected already. Reload this page." };
  });
}

export async function connectTwoFactorAction(
  _previous: TwoFactorState,
  formData: FormData,
): Promise<TwoFactorState> {
  return asOwner(async (owner) => {
    const code = textOf(formData, "code").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return { error: "Type the 6 digits that your app shows." };

    const counters = codeGuessCounters(owner.sessionId ?? owner.userId);
    if (!(await claimAttempt(counters))) {
      return { error: "Too many wrong codes. Wait 15 minutes and try again." };
    }
    const isAccepted = await acceptCode(owner.userId, code).catch(async (error) => {
      await releaseAttempt(counters);
      throw error;
    });
    if (!isAccepted) {
      return {
        error:
          "That code did not work. Type the newest one, and check that your phone sets its clock automatically.",
      };
    }

    await clearAttempts(counters);
    refresh();
    return { isDone: true };
  });
}

export async function removeTwoFactorAction(
  _previous: TwoFactorState,
  formData: FormData,
): Promise<TwoFactorState> {
  return asOwner(async (owner) => {
    const { error } = await confirmPassword(owner, textOf(formData, "password"));
    if (error) return { error };

    await removeApp(owner.userId);
    refresh();
    return { isDone: true };
  });
}
