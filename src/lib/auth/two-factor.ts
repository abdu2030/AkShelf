import { randomBytes } from "node:crypto";
import { encode } from "uqr";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { findStep, setupLink, toBase32 } from "@/lib/auth/totp";
import { decrypt, encrypt } from "@/lib/security/encryption";

/**
 * The owner's authenticator app. It counts as connected once a code from it was accepted, which
 * sets lastUsedStep. Signing in does not ask for codes yet: enabledAt stays empty until there are
 * recovery codes, so that nobody is locked out by a lost phone.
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

export async function isAppConnected(userId: string): Promise<boolean> {
  const stored = await withDbRetry(
    () => prisma.twoFactor.findUnique({ where: { userId }, select: { lastUsedStep: true } }),
    { label: "two-factor:status" },
  );
  return stored != null && stored.lastUsedStep !== null;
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
  const step = findStep(decrypt(secretEncrypted, contextOf(userId)), code);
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

export async function removeApp(userId: string): Promise<void> {
  await prisma.twoFactor.deleteMany({ where: { userId } });
}
