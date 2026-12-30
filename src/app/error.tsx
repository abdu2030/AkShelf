"use client";

import { CloudOff } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";

/** Shown when a page cannot be built, most often because the database did not answer. */
export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <AppShell>
      <div role="alert" className="pb-12">
        <PageHeader title="This page could not load" />
        <EmptyState
          icon={<CloudOff />}
          headline="Your shelf cannot be reached right now"
          body="Nothing on it has changed. This is usually a short connection problem, so try again in a moment."
          actionLabel="Try again"
          onAction={() => retry()}
        />
      </div>
    </AppShell>
  );
}
