import { unstable_rethrow } from "next/navigation";
import {
  TwoFactorSettings,
  type TwoFactorSettingsProps,
} from "@/components/settings/two-factor-settings";
import { auth } from "@/lib/auth";
import { getTwoFactorState } from "@/lib/auth/two-factor";
import { hasEncryptionKey } from "@/lib/security/encryption";
import { safeLogger } from "@/lib/security/sanitizer";

async function getState(): Promise<TwoFactorSettingsProps> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { status: "unavailable" };

    const state = await getTwoFactorState(session.user.id);
    return state.status === "off" && !hasEncryptionKey() ? { status: "no-key" } : state;
  } catch (error) {
    // The rest of the page works without the database, so only this part says that it is away.
    unstable_rethrow(error);
    safeLogger.error("[Auth] Could not read the two-factor settings:", error);
    return { status: "unavailable" };
  }
}

export async function TwoFactorSection() {
  return <TwoFactorSettings {...await getState()} />;
}
