"use server";

import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { currentClient, type Client } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import {
  acceptCode,
  removeApp,
  replaceRecoveryCodes,
  startSetup,
  turnOn,
  UnreadableSecretError,
  type TwoFactorSetup,
} from "@/lib/auth/two-factor";
import { hasEncryptionKey } from "@/lib/security/encryption";
import {
  claimAttempt,
  clearAttempts,
  codeGuessCounters,
  releaseAttempt,
} from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

export type TwoFactorAnswer = {
  error?: string;
  /** Only in the answer to startTwoFactorAction. */
  setup?: TwoFactorSetup;
  /** New ones, which cannot be shown again. */
  recoveryCodes?: string[];
  isDone?: boolean;
};

const CHANGED_ELSEWHERE = "This was changed on another device. Reload this page.";

const textOf = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

type Owner = {
  userId: string;
  sessionId: string;
  email: string;
  client: Client;
};

/** Runs a change for the owner, and says that nothing happened when the database is away. */
async function asOwner(
  change: (owner: Owner) => Promise<TwoFactorAnswer>,
): Promise<TwoFactorAnswer> {
  try {
    const session = await auth();
    if (!session?.user?.id || !session.sessionId) return { error: SIGNED_OUT_MESSAGE };
    const { id: userId, email } = session.user;
    return await change({
      userId,
      sessionId: session.sessionId,
      email: email ?? "owner",
      client: await currentClient(),
    });
  } catch (error) {
    safeLogger.error("[Auth] Two-factor sign-in could not be changed:", error);
    if (error instanceof UnreadableSecretError) {
      return { error: "The server can no longer read the key of your app. Connect it again." };
    }
    return { error: `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}` };
  }
}

/** Needs the password: a stranger at a signed-in device could otherwise connect their own phone. */
export async function startTwoFactorAction(
  _previous: TwoFactorAnswer,
  formData: FormData,
): Promise<TwoFactorAnswer> {
  return asOwner(async (owner) => {
    if (!hasEncryptionKey()) return { error: "The server has no ENCRYPTION_KEY yet." };

    const { error } = await confirmPassword(owner, textOf(formData, "password"));
    if (error) return { error };

    const setup = await startSetup(owner.userId, owner.email);
    return setup ? { setup } : { error: "An app is connected already. Reload this page." };
  });
}

/** Accepts a code from the app, and answers with the recovery codes that have to be saved next. */
export async function connectTwoFactorAction(
  _previous: TwoFactorAnswer,
  formData: FormData,
): Promise<TwoFactorAnswer> {
  return asOwner(async (owner) => {
    const code = textOf(formData, "code").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return { error: "Type the 6 digits that your app shows." };

    const counters = codeGuessCounters(owner.sessionId);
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
    const recoveryCodes = await replaceRecoveryCodes(owner.userId, { isOn: false }, owner.client);
    refresh();
    return recoveryCodes ? { recoveryCodes } : { error: CHANGED_ELSEWHERE };
  });
}

export async function turnOnTwoFactorAction(): Promise<TwoFactorAnswer> {
  return asOwner(async (owner) => {
    const newSessionId = await turnOn(owner.userId, owner.sessionId, owner.client);
    if (newSessionId) await moveSessionCookie(newSessionId);
    refresh();
    return newSessionId ? { isDone: true } : { error: CHANGED_ELSEWHERE };
  });
}

/** Needs the password, because a recovery code opens the shelf without the phone. */
export async function renewRecoveryCodesAction(
  _previous: TwoFactorAnswer,
  formData: FormData,
): Promise<TwoFactorAnswer> {
  return asOwner(async (owner) => {
    const { error } = await confirmPassword(owner, textOf(formData, "password"));
    if (error) return { error };

    const recoveryCodes = await replaceRecoveryCodes(owner.userId, { isOn: true }, owner.client);
    refresh();
    return recoveryCodes ? { recoveryCodes } : { error: CHANGED_ELSEWHERE };
  });
}

export async function removeTwoFactorAction(
  _previous: TwoFactorAnswer,
  formData: FormData,
): Promise<TwoFactorAnswer> {
  return asOwner(async (owner) => {
    const { error } = await confirmPassword(owner, textOf(formData, "password"));
    if (error) return { error };

    await removeApp(owner.userId, owner.client);
    refresh();
    return { isDone: true };
  });
}
