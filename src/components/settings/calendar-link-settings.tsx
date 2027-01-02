"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CalendarPlus, ExternalLink } from "lucide-react";
import { makeCalendarLinkAction, removeCalendarLinkAction } from "@/actions/calendar";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LocalTime } from "@/components/ui/local-time";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { SHELF_UNAVAILABLE_MESSAGE } from "@/lib/auth/errors";
import { describeActionError } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";

export type CalendarLinkState =
  | { status: "unavailable" | "off" }
  | {
      status: "on";
      madeAt: string;
      /** Such as "2 hours ago", or null if no calendar app has used it yet. */
      lastRead: string | null;
    };

const PANEL_ID = "calendar-link";

const QUESTIONS = {
  renew: {
    title: "Make a new link?",
    text: "The link you have now stops working. Calendar apps that use it need the new one.",
    button: "Make a new link",
  },
  remove: {
    title: "Turn off the calendar link?",
    text: "Calendar apps that use it no longer get your releases. You can make a new link at any time.",
    button: "Turn off",
  },
};

export function CalendarLinkSettings({ state }: { state: CalendarLinkState }) {
  const { showToast } = useToast();
  const [link, setLink] = useState<string | null>(null);
  const [question, setQuestion] = useState<keyof typeof QUESTIONS>("renew");
  const [isAsking, setIsAsking] = useState(false);
  const [isPending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [removals, setRemovals] = useState(0);

  // The button that was pressed is gone. An effect, because closing the dialog returns the focus
  // to that button first.
  useEffect(() => {
    if (removals > 0) headingRef.current?.focus();
  }, [removals]);

  // This panel appears after the page, so the browser does not find it when a link leads here.
  useEffect(() => {
    if (window.location.hash === `#${PANEL_ID}`) {
      document.getElementById(PANEL_ID)?.scrollIntoView();
    }
  }, []);

  const run = (action: () => Promise<string | undefined>) =>
    startTransition(async () => {
      const error = await action().catch((thrown) =>
        describeActionError(
          thrown,
          "AkShelf did not answer. Check your connection, then reload this page to see whether the link has changed.",
        ),
      );
      setIsAsking(false);
      if (error) showToast({ type: "error", message: error });
    });

  const make = () =>
    run(async () => {
      const { token, error } = await makeCalendarLinkAction();
      if (token) setLink(`${window.location.origin}/api/calendar/${token}.ics`);
      return error;
    });

  const remove = () =>
    run(async () => {
      const { error } = await removeCalendarLinkAction();
      if (error) return error;
      setLink(null);
      setRemovals((count) => count + 1);
      showToast({ type: "success", message: "The calendar link is off." });
    });

  const ask = (about: keyof typeof QUESTIONS) => {
    setQuestion(about);
    setIsAsking(true);
  };

  const isOn = state.status === "on";
  return (
    <section id={PANEL_ID} className="panel scroll-mt-24 space-y-4 p-6">
      <div className="flex items-center gap-2.5 text-accent">
        <CalendarPlus className="h-5 w-5" aria-hidden="true" />
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-lg font-bold text-ink focus:outline-none"
        >
          Calendar on your phone
        </h2>
      </div>
      <p className="max-w-xl text-sm font-medium leading-relaxed text-ink-soft">
        See what comes out next to your other dates: in the calendar of your phone, in Google
        Calendar or in Outlook. A private link keeps it up to date.
      </p>

      {state.status === "unavailable" && (
        <p className="text-sm text-ink-soft">{SHELF_UNAVAILABLE_MESSAGE}</p>
      )}

      {link && isOn && <NewLink key={link} link={link} />}

      {isOn && !link && (
        <p className="text-xs leading-relaxed text-ink-muted">
          Your link is on since <LocalTime iso={state.madeAt} />.{" "}
          {state.lastRead
            ? `A calendar app last used it ${state.lastRead}.`
            : "No calendar app has used it yet."}{" "}
          It is not shown again. If you lost it, make a new one.
        </p>
      )}

      {state.status === "off" && (
        <Button onClick={make} isLoading={isPending}>
          Make a link
        </Button>
      )}
      {isOn && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => ask("renew")}>
            Make a new link
          </Button>
          <Button variant="secondary" onClick={() => ask("remove")}>
            Turn off
          </Button>
        </div>
      )}

      <Dialog open={isAsking} onOpenChange={setIsAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{QUESTIONS[question].title}</DialogTitle>
            <DialogDescription>{QUESTIONS[question].text}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "secondary" })}>Cancel</DialogClose>
            <Button isLoading={isPending} onClick={question === "renew" ? make : remove}>
              {QUESTIONS[question].button}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** The link, which is shown only this once. */
function NewLink({ link }: { link: string }) {
  const fieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => fieldRef.current?.select(), []);

  return (
    <div className="spotlight-reveal space-y-4 rounded-2xl border border-accent/30 bg-accent/5 p-4">
      <TextField
        ref={fieldRef}
        label="Your link"
        readOnly
        value={link}
        onFocus={(event) => event.target.select()}
        helperText="Copy it now: it is not shown again. Whoever has it can see what comes out for you, and nothing else."
        className="font-mono text-xs"
      />
      <div className="flex flex-wrap gap-2">
        <CopyButton text={link} label="Copy link" />
        {/* This kind of address asks the calendar app to subscribe. */}
        <a
          href={link.replace(/^https?:/, "webcal:")}
          className={cn(buttonVariants({ variant: "secondary" }), "gap-2")}
        >
          <ExternalLink className="h-4 w-4 text-accent" aria-hidden="true" />
          Open in calendar app
        </a>
      </div>
      <dl className="grid gap-x-4 gap-y-1.5 text-xs leading-relaxed text-ink-soft sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold text-ink">iPhone, iPad, Mac</dt>
        <dd>
          On this device, press “Open in calendar app”. On another one, open its Calendar app,
          choose Add Calendar, then Add Subscription Calendar, and paste the link.
        </dd>
        <dt className="font-semibold text-ink">Google, Android</dt>
        <dd>
          On a computer, open Google Calendar. Beside “Other calendars” press +, choose “From URL”
          and paste the link. It then shows up on your phone as well. Google can take a day to show
          a change.
        </dd>
        <dt className="font-semibold text-ink">Outlook</dt>
        <dd>Choose “Add calendar”, then “Subscribe from web”, and paste the link.</dd>
      </dl>
    </div>
  );
}
