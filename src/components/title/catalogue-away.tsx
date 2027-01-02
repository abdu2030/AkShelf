"use client";

import React, { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CloudOff } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CATALOGUE_NAMES } from "@/lib/metadata/outage";
import type { ExternalSource } from "@/lib/metadata/types";

function useRetry() {
  const router = useRouter();
  const [isTrying, startTrying] = useTransition();
  return {
    label: isTrying ? "Trying…" : "Try again",
    retry: () => {
      if (!isTrying) startTrying(() => router.refresh());
    },
  };
}

/** Above a title of the shelf that is shown without what only its catalogue knows. */
export function CatalogueAwayNotice({ source }: { source: ExternalSource }) {
  const { label, retry } = useRetry();
  return (
    <div
      role="status"
      className="surface-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4"
    >
      <p className="flex min-w-0 flex-1 basis-64 items-center gap-3 text-sm text-ink-soft">
        <CloudOff className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        {CATALOGUE_NAMES[source]} is not answering. This is what your shelf knows, and you can
        change it as usual.
      </p>
      <Button size="small" variant="secondary" onClick={retry}>
        {label}
      </Button>
    </div>
  );
}

/** In place of a title that is not on the shelf, so that only its catalogue knows it. */
export function TitleOutOfReach({ source }: { source: ExternalSource }) {
  const { label, retry } = useRetry();
  return (
    <div role="alert" className="pb-12">
      <PageHeader title="This title could not load" />
      <EmptyState
        icon={<CloudOff />}
        headline={`${CATALOGUE_NAMES[source]} is not answering right now`}
        body="Everything on your shelf still opens. Try this title again in a moment."
        actionLabel={label}
        onAction={retry}
      />
    </div>
  );
}
