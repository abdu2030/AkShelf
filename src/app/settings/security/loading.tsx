import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function SecurityLoading() {
  return (
    <AppShell>
      <PageHeader
        title="Security"
        eyebrow="08 / The control room"
        subtitle="Where you are signed in, and what happened to your account."
      />
      <div aria-hidden="true" className="max-w-3xl space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-96" />
      </div>
    </AppShell>
  );
}
