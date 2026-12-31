import { unstable_rethrow } from "next/navigation";
import { TwoFactorSettings, type TwoFactorStatus } from "@/components/settings/two-factor-settings";
import { auth } from "@/lib/auth";
import { isAppConnected } from "@/lib/auth/two-factor";
import { hasEncryptionKey } from "@/lib/security/encryption";
import { safeLogger } from "@/lib/security/sanitizer";

async function getStatus(): Promise<TwoFactorStatus> {
  try {
    const session = await auth();
    if (session?.user?.id && (await isAppConnected(session.user.id))) return "connected";
    return hasEncryptionKey() ? "off" : "no-key";
  } catch (error) {
    // The rest of the page works without the database, so only this part says that it is away.
    unstable_rethrow(error);
    safeLogger.error("[Auth] Could not read the two-factor settings:", error);
    return "unavailable";
  }
}

export async function TwoFactorSection() {
  return <TwoFactorSettings status={await getStatus()} />;
}
