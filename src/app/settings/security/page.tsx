import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ActivityLog } from "@/components/settings/activity-log";
import { DeviceList } from "@/components/settings/device-list";
import { buttonVariants } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { currentClient, readSecurityLog } from "@/lib/auth/security-log";
import { listDevices } from "@/lib/auth/session-store";
import { formatAgo } from "@/lib/utils/format";

export const dynamic = "force-dynamic";

const PATH = "/settings/security";
const ENTRIES = 50;
const MOST_ENTRIES = 1000;

export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ entries?: string | string[] }>;
}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(PATH)}`);

  const asked = Math.trunc(Number((await searchParams).entries)) || ENTRIES;
  const limit = Math.min(Math.max(asked, ENTRIES), MOST_ENTRIES);
  const [devices, { entries, hasMore }] = await Promise.all([
    listDevices(userId),
    readSecurityLog(userId, limit, await currentClient()),
  ]);

  // This one first, then by when they were last used.
  const sorted = devices.toSorted(
    (a, b) => Number(b.id === session.sessionId) - Number(a.id === session.sessionId),
  );

  return (
    <AppShell>
      <PageHeader
        title="Security"
        eyebrow="08 / The control room"
        subtitle="Where you are signed in, and what happened to your account."
        actions={
          <Link
            href="/settings"
            transitionTypes={["nav-back"]}
            className={buttonVariants({ variant: "secondary" })}
          >
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            Settings
          </Link>
        }
      />
      <div className="stagger max-w-3xl space-y-4">
        <DeviceList
          devices={sorted.map(({ id, device, createdAt, lastSeenAt }) => ({
            id,
            name: device ?? "Unknown device",
            signedInAt: createdAt.toISOString(),
            lastUsed: formatAgo(lastSeenAt),
            isCurrent: id === session.sessionId,
          }))}
        />
        <ActivityLog
          entries={entries}
          moreHref={
            hasMore && limit < MOST_ENTRIES ? `${PATH}?entries=${limit + ENTRIES}` : undefined
          }
        />
      </div>
    </AppShell>
  );
}
