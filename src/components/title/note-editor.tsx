"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { AlertTriangle, Check, Loader2, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NOTE_LIMIT, type NoteTitle } from "@/lib/notes/note";
import { getNoteSaver, type NotePage, type NoteView } from "@/lib/notes/note-saver";
import { cn } from "@/lib/utils/cn";

export interface NoteEditorProps extends NoteTitle, NotePage {
  titleName: string;
}

const number = new Intl.NumberFormat("en-US");

/** The private note of a title. It saves itself, see NoteSaver. */
export function NoteEditor({ source, id, titleName, note, readAt }: NoteEditorProps) {
  const [saver] = useState(() => getNoteSaver({ source, id }, { note, readAt }));
  const [firstView] = useState<NoteView>({ text: note ?? "", state: "unchanged", other: null });
  const view = useSyncExternalStore(saver.subscribe, saver.getView, () => firstView);
  const fieldId = useId();
  const stateId = useId();
  const { text, state } = view;
  // React would drop anything typed into the page from the server before it has taken over.
  const isReady = view !== firstView;

  // The page is read again after other changes, such as a new status.
  useEffect(() => saver.open({ note, readAt }), [saver, note, readAt]);

  const isProblem = !["unchanged", "saving", "saved"].includes(state);

  return (
    <div className="space-y-2">
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <label
          htmlFor={fieldId}
          className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
        >
          <NotebookPen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Your note
          <span className="sr-only"> on {titleName}</span>
        </label>
        <p
          id={stateId}
          role="status"
          data-testid="note-state"
          className={cn(
            "flex items-center gap-1.5 text-xs",
            isProblem ? "font-medium text-error" : "text-ink-muted",
          )}
        >
          <NoteStateText view={view} />
        </p>
      </div>

      <textarea
        id={fieldId}
        value={text}
        onChange={(event) => saver.change(event.target.value)}
        onBlur={saver.flush}
        readOnly={!isReady}
        aria-describedby={stateId}
        aria-invalid={state === "too-long" || undefined}
        placeholder="Write anything you want to remember"
        rows={3}
        dir="auto"
        // The browser would put back its own copy after a reload.
        autoComplete="off"
        className={cn(
          "field-sizing-content block max-h-96 min-h-24 w-full resize-y rounded-xl px-4 py-3",
          "border border-divider bg-white/8 text-base leading-relaxed text-ink sm:text-sm",
          "transition-colors placeholder:text-ink-muted hover:border-accent/40",
          "focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent",
          state === "too-long" && "border-error focus:ring-error",
        )}
      />

      {text.length > NOTE_LIMIT * 0.9 && (
        <p
          className={cn(
            "text-right text-xs tabular-nums",
            text.length > NOTE_LIMIT ? "font-medium text-error" : "text-ink-muted",
          )}
        >
          {number.format(text.length)} of {number.format(NOTE_LIMIT)} characters
        </p>
      )}

      {state === "conflict" && (
        <div role="alert" className="glass-1 space-y-3 rounded-xl border border-divider p-4">
          <p className="text-sm font-semibold text-ink">
            {view.other === null
              ? "This note was deleted in another tab or on another device."
              : "This note was changed in another tab or on another device. It says:"}
          </p>
          {view.other !== null && (
            <p
              dir="auto"
              tabIndex={0}
              className="max-h-48 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]"
            >
              {view.other}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="small" onClick={saver.keepMine}>
              Keep mine
            </Button>
            <Button size="small" variant="secondary" onClick={saver.useOther}>
              {view.other === null ? "Delete it here too" : "Use the other one"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function NoteStateText({ view: { state, text } }: { view: NoteView }) {
  switch (state) {
    case "unchanged":
      return null;
    case "saving":
      return (
        // Not read aloud: it would interrupt after every pause in typing.
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
          Saving…
        </span>
      );
    case "saved":
      return (
        <>
          <Check className="h-3.5 w-3.5 text-status-watched-text" aria-hidden="true" />
          Saved
        </>
      );
    default:
      return (
        <>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {state === "failed" && "Not saved yet. Trying again."}
            {state === "signed-out" && (
              <>
                Not saved, because you are signed out.{" "}
                <a
                  href="/login"
                  target="_blank"
                  rel="noopener"
                  className="underline underline-offset-2"
                >
                  Sign in in a new tab
                </a>
                , then come back here.
              </>
            )}
            {state === "too-long" &&
              `Not saved: ${number.format(text.length - NOTE_LIMIT)} characters too long.`}
            {state === "conflict" && "Not saved: choose which note to keep."}
            {state === "not-on-shelf" && "Not saved: this title is no longer on your shelf."}
          </span>
        </>
      );
  }
}
