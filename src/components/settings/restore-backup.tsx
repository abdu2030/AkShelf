"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BACKUP_TOO_LARGE, MAX_BACKUP_BYTES } from "@/lib/export/limits";
import type { RestorePreview, RestoreSummary } from "@/lib/export/types";
import { cn } from "@/lib/utils/cn";

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en")} ${count === 1 ? one : many}`;

export function describeRestore(summary: RestoreSummary): string {
  const { titles, episodes, history, tags, rewatches, skipped } = summary;
  const changes = [
    titles > 0 && plural(titles, "title", "titles"),
    episodes > 0 && plural(episodes, "watched episode", "watched episodes"),
    history > 0 && plural(history, "history entry", "history entries"),
    tags > 0 && plural(tags, "tag", "tags"),
    rewatches > 0 && plural(rewatches, "rewatch", "rewatches"),
  ].filter(Boolean);
  const left =
    skipped > 0
      ? ` ${plural(skipped, "record was", "records were")} left out, because the backup does not say which title they belong to.`
      : "";
  if (changes.length === 0) return `Your shelf already matches this backup.${left}`;
  return `Restored ${new Intl.ListFormat("en").format(changes as string[])}.${left}`;
}

async function send<T>(backup: string, query = ""): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/restore${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: backup,
    });
  } catch {
    throw new Error("The connection was lost. It is safe to try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error ?? "The server did not answer. It is safe to try again.");
  }
  return body as T;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. It is safe to try again.";

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[12px] border border-red-500/30 bg-red-500/15 p-3 text-xs font-medium text-error"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

export function RestoreBackup() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [chosen, setChosen] = useState<{ backup: string; preview: RestorePreview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const checkFile = async (file: File) => {
    setError(null);
    setResult(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setError(BACKUP_TOO_LARGE);
      return;
    }
    setIsChecking(true);
    try {
      // Read once, so that what is restored is exactly what was checked.
      const backup = await file.text();
      setChosen({ backup, preview: await send<RestorePreview>(backup, "?preview") });
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setIsChecking(false);
    }
  };

  const restore = async () => {
    if (!chosen) return;
    setError(null);
    setIsRestoring(true);
    try {
      const summary = await send<RestoreSummary>(chosen.backup);
      setResult(describeRestore(summary));
      setChosen(null);
      // Pages visited before the restore are kept by the browser and would show the old shelf.
      router.refresh();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setIsRestoring(false);
    }
  };

  const close = () => {
    if (isRestoring) return;
    setChosen(null);
    setError(null);
  };

  const preview = chosen?.preview;

  return (
    <div className="space-y-3 border-t border-divider pt-4">
      <h3 className="text-sm font-semibold text-ink">Restore from a backup</h3>
      <p className="text-xs leading-relaxed text-ink-muted">
        Choose a JSON file that you exported here. You see what it holds before anything changes.
      </p>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared, so that choosing the same file again is noticed.
          event.target.value = "";
          if (file) void checkFile(file);
        }}
      />
      <button
        type="button"
        // Not disabled while checking: that would drop the keyboard focus.
        aria-busy={isChecking}
        onClick={() => !isChecking && fileInput.current?.click()}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-divider px-4 py-2.5 text-xs font-semibold text-ink transition-all glass-1 hover:scale-[1.02] hover:glass-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {isChecking ? (
          <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        ) : (
          <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
        )}
        {isChecking ? "Checking the file…" : "Restore from backup"}
      </button>

      {error && !chosen && <ErrorNote>{error}</ErrorNote>}
      <div role="status">
        {result && (
          <div className="flex items-start gap-2 rounded-[12px] border border-emerald-500/30 bg-emerald-500/15 p-3 text-xs font-medium text-ink">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-status-watched-text"
              aria-hidden="true"
            />
            <span>
              {result}{" "}
              <Link href="/library" className="font-semibold underline underline-offset-2">
                Open your library
              </Link>
            </span>
          </div>
        )}
      </div>

      <Dialog open={chosen !== null} onOpenChange={(open) => !open && close()}>
        {preview && (
          <DialogContent showClose={false}>
            <DialogHeader>
              <DialogTitle>Restore this backup?</DialogTitle>
              <DialogDescription>
                Saved on{" "}
                {new Date(preview.exportedAt).toLocaleString("en", {
                  dateStyle: "long",
                  timeStyle: "short",
                })}
                .
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                ["Titles", preview.titles],
                ["Episodes", preview.episodes],
                ["History", preview.history],
                ...(preview.extras
                  ? ([
                      ["Notes", preview.extras.notes],
                      ["Tags", preview.extras.tags],
                      ["Rewatches", preview.extras.rewatches],
                    ] as const)
                  : []),
              ].map(([label, count]) => (
                <div key={label} className="flex flex-col-reverse rounded-xl bg-white/5 px-2 py-3">
                  <dt className="text-[11px] text-ink-muted">{label}</dt>
                  <dd className="text-lg font-bold tabular-nums text-ink">
                    {count.toLocaleString("en")}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              {preview.titlesOnShelf > 0
                ? `${plural(preview.titlesOnShelf, "title is", "titles are")} on your shelf already and will get back the status, rating${preview.extras ? ", dates and note" : " and dates"} from the backup. `
                : ""}
              Nothing is deleted: whatever you added since then stays.
              {!preview.extras &&
                " This backup was saved before notes, tags and rewatches were part of it, so yours stay as they are."}
            </p>
            {preview.notesReplaced > 0 && (
              <p className="mt-2 flex items-start gap-2 text-sm font-medium text-ink">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  {plural(preview.notesReplaced, "note has", "notes have")} changed since this
                  backup. The text from the backup replaces{" "}
                  {preview.notesReplaced === 1 ? "it" : "them"}.
                </span>
              </p>
            )}
            {preview.titlesOnShelf > 0 && (
              <p className="mt-2 text-sm text-ink-soft">
                To be able to go back,{" "}
                <a
                  href="/api/export/json"
                  download
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  save a copy of your shelf
                </a>{" "}
                first.
              </p>
            )}
            {error && (
              <div className="mt-4">
                <ErrorNote>{error}</ErrorNote>
              </div>
            )}

            <DialogFooter>
              <button
                type="button"
                onClick={close}
                aria-disabled={isRestoring}
                className={cn(
                  buttonVariants({ variant: "secondary" }),
                  isRestoring && "opacity-50",
                )}
              >
                Cancel
              </button>
              <Button onClick={restore} isLoading={isRestoring}>
                {isRestoring ? "Restoring…" : "Restore"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
