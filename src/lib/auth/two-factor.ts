import { randomBytes } from "node:crypto";
import { encode } from "uqr";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { createRecoveryCodes, hashRecoveryCode } from "@/lib/auth/recovery-codes";
import type { SecondStep, SecondStepProblem } from "@/lib/auth/errors";
import { recordChange, recordRefusal, type Client } from "@/lib/auth/security-log";
import { changeAndEndOthers } from "@/lib/auth/session-store";
import { findStep, setupLink, toBase32 } from "@/lib/auth/totp";
import { decrypt, encrypt } from "@/lib/security/encryption";
import {
  claimAttempt,
  clearAttempts,
  releaseAttempt,
  signInCodeCounters,
} from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

/**
 * The owner's authenticator app. It counts as connected once a code from it was accepted, which
 * sets lastUsedStep. Signing in asks for codes only once enabledAt is set, which needs recovery
 * codes: without them, a lost phone would lock the owner out.
 */

/** Shown once, during the setup. The secret leaves the server only here. */
export interface TwoFactorSetup {
  secret: string;
  link: string;
  qr: { size: number; path: string };
}

const contextOf = (userId: string) => `two-factor:${userId}`;

/** Drawn here, so that the secret goes to no other service and the browser needs no library. */
function drawQr(text: string): TwoFactorSetup["qr"] {
  // Scanners need an empty border of four modules.
  const { size, data } = encode(text, { ecc: "M", border: 4 });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return { size, path };
}

/** The stored secret cannot be decrypted, because ENCRYPTION_KEY was changed or removed. */
export class UnreadableSecretError extends Error {
  name = "UnreadableSecretError";
}

function readSecret(userId: string, secretEncrypted: string): Buffer {
  try {
    return decrypt(secretEncrypted, contextOf(userId));
  } catch (cause) {
    throw new UnreadableSecretError("The secret of the authenticator app is unreadable", { cause });
  }
}

export interface TwoFactorState {
  /** "unreadable" means that codes cannot be checked, but recovery codes still work. */
  status: "off" | "connected" | "on" | "unreadable";
  recoveryCodesLeft: number;
}

export async function getTwoFactorState(userId: string): Promise<TwoFactorState> {
  const stored = await withDbRetry(() => prisma.twoFactor.findUnique({ where: { userId } }), {
    label: "two-factor:status",
  });
  if (!stored || stored.lastUsedStep === null) return { status: "off", recoveryCodesLeft: 0 };

  const recoveryCodesLeft = stored.recoveryCodeHashes.length;
  try {
    readSecret(userId, stored.secretEncrypted);
  } catch {
    return { status: "unreadable", recoveryCodesLeft };
  }
  return { status: stored.enabledAt ? "on" : "connected", recoveryCodesLeft };
}

/**
 * Creates a new secret, in place of one that was never confirmed. Returns null when an app is
 * connected already: that one has to be removed first.
 */
export async function startSetup(userId: string, account: string): Promise<TwoFactorSetup | null> {
  const bytes = randomBytes(20);
  const [, { count }] = await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId, lastUsedStep: null } }),
    prisma.twoFactor.createMany({
      data: { userId, secretEncrypted: encrypt(bytes, contextOf(userId)) },
      skipDuplicates: true,
    }),
  ]);
  if (count === 0) return null;

  const secret = toBase32(bytes);
  const link = setupLink(secret, account);
  return { secret, link, qr: drawQr(link) };
}

/** Tells whether a code is right. Every code is accepted once, also when it is sent twice at once. */
export async function acceptCode(userId: string, code: string): Promise<boolean> {
  const stored = await prisma.twoFactor.findUnique({ where: { userId } });
  if (!stored) return false;

  const { secretEncrypted } = stored;
  const step = findStep(readSecret(userId, secretEncrypted), code);
  if (step === null) return false;

  const { count } = await prisma.twoFactor.updateMany({
    where: {
      userId,
      secretEncrypted,
      OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
    },
    data: { lastUsedStep: step },
  });
  return count === 1;
}

/**
 * Replaces the recovery codes and returns the new ones, which are not stored and cannot be shown
 * again. Returns null if two-factor sign-in was turned on or off in the meantime.
 */
export async function replaceRecoveryCodes(
  userId: string,
  { isOn }: { isOn: boolean },
  client: Client,
): Promise<string[] | null> {
  const codes = createRecoveryCodes();
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.twoFactor.updateMany({
      where: { userId, lastUsedStep: { not: null }, enabledAt: isOn ? { not: null } : null },
      data: { recoveryCodeHashes: codes.map((code) => hashRecoveryCode(userId, code)) },
    });
    if (count === 0) return null;
    // Before it is on, they are the second half of connecting an app.
    await recordChange(tx, userId, isOn ? "recovery_codes_renewed" : "app_connected", client);
    return codes;
  });
}

/**
 * From now on, signing in needs a code. Signs out every other device, because whoever is there got
 * in with the password alone. Returns the new id of this session, or null if there is no connected
 * app with recovery codes.
 */
export async function turnOn(
  userId: string,
  sessionId: string,
  client: Client,
): Promise<string | null> {
  return changeAndEndOthers(userId, sessionId, async (tx) => {
    const { count } = await tx.twoFactor.updateMany({
      where: {
        userId,
        enabledAt: null,
        lastUsedStep: { not: null },
        recoveryCodeHashes: { isEmpty: false },
      },
      data: { enabledAt: new Date() },
    });
    if (count === 0) return false;
    await recordChange(tx, userId, "two_factor_on", client);
    return true;
  });
}

/** Tells whether a recovery code is right, and deletes it. Two requests cannot both use it. */
async function spendRecoveryCode(userId: string, typed: string): Promise<boolean> {
  const hash = hashRecoveryCode(userId, typed);
  const count = await prisma.$executeRaw`
    UPDATE two_factor SET recovery_code_hashes = array_remove(recovery_code_hashes, ${hash})
    WHERE user_id = ${userId} AND ${hash} = ANY(recovery_code_hashes)`;
  return count === 1;
}

/** Checks what was typed after the password: a code from the app or a recovery code. */
export async function checkSecondStep(
  userId: string,
  typed: string | undefined,
  client: Client,
): Promise<SecondStep | SecondStepProblem> {
  const refuse = (type: Parameters<typeof recordRefusal>[1]) =>
    recordRefusal({ id: userId }, type, client);

  const stored = await prisma.twoFactor.findUnique({
    where: { userId },
    select: { enabledAt: true },
  });
  if (!stored?.enabledAt) return "not-needed";

  const code = (typed ?? "").replace(/[\s-]/g, "");
  if (code === "") {
    await refuse("code_missing");
    return "missing";
  }

  // Not limited like the codes of the app. They cannot be guessed, and someone who knows the
  // password could otherwise use up the attempts and lock the owner out.
  if (!/^\d{6}$/.test(code)) {
    if (await spendRecoveryCode(userId, code)) return "recovery-code";
    await refuse("wrong_recovery_code");
    return "wrongRecoveryCode";
  }

  const counters = signInCodeCounters(userId);
  const claim = await claimAttempt(counters);
  if (!claim) return "throttled";
  let isRight: boolean;
  try {
    isRight = await acceptCode(userId, code);
  } catch (error) {
    await releaseAttempt(counters);
    if (!(error instanceof UnreadableSecretError)) throw error;
    safeLogger.error("[Auth] ENCRYPTION_KEY was changed or removed:", error);
    return "unreadable";
  }
  if (!isRight) {
    await refuse("wrong_code");
    if (claim.isLast) await refuse("codes_blocked");
    return "wrongCode";
  }

  await clearAttempts(counters);
  return "app-code";
}

/** Also turns two-factor sign-in off, because nothing is left to make codes with. */
export async function removeApp(userId: string, client: Client): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const on = await tx.twoFactor.deleteMany({ where: { userId, enabledAt: { not: null } } });
    if (on.count > 0) return recordChange(tx, userId, "two_factor_off", client);

    const connected = await tx.twoFactor.deleteMany({ where: { userId } });
    if (connected.count > 0) await recordChange(tx, userId, "app_removed", client);
  });
}
