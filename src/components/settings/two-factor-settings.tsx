"use client";

import { useActionState, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  connectTwoFactorAction,
  removeTwoFactorAction,
  renewRecoveryCodesAction,
  startTwoFactorAction,
  turnOnTwoFactorAction,
  type TwoFactorAnswer,
} from "@/actions/two-factor";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TwoFactorSetup } from "@/lib/auth/two-factor";
import { cn } from "@/lib/utils/cn";

export interface TwoFactorSettingsProps {
  status: "off" | "connected" | "on" | "unreadable" | "no-key" | "unavailable";
  recoveryCodesLeft?: number;
}

type Status = TwoFactorSettingsProps["status"];
type Task = "set-up" | "turn-on" | "new-codes" | "remove";

const EXPLANATIONS: Record<Status, string> = {
  off: "Protect your shelf with your phone. Besides the password, signing in then needs a code from an authenticator app, such as Google Authenticator.",
  connected:
    "Your authenticator app is connected, but signing in does not ask for its codes yet. Save your recovery codes to turn it on.",
  on: "Signing in needs a code from your authenticator app after the password.",
  unreadable:
    "Codes from your app do not work any more, because ENCRYPTION_KEY was changed or removed on your server. Put the old key back, or remove the app and set it up again. Recovery codes still work.",
  "no-key":
    "To use this, add ENCRYPTION_KEY to the settings of your server. The deployment guide says how.",
  unavailable: "This cannot be shown right now, because your shelf cannot be reached.",
};

/** The first button stays the same element, so that it keeps the focus when a dialog closes. */
const BUTTONS: Record<Status, { task: Task; label: string }[]> = {
  off: [{ task: "set-up", label: "Set up" }],
  connected: [
    { task: "turn-on", label: "Turn on" },
    { task: "remove", label: "Remove app" },
  ],
  on: [
    { task: "new-codes", label: "New recovery codes" },
    { task: "remove", label: "Turn off" },
  ],
  unreadable: [{ task: "remove", label: "Remove app" }],
  "no-key": [],
  unavailable: [],
};

const FIELD =
  "w-full rounded-[12px] border border-divider bg-white/8 text-ink transition-all placeholder:font-normal placeholder:text-ink-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent";

/** Moves the focus to a new step, so that a screen reader starts to read there. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function TwoFactorSettings({ status, recoveryCodesLeft = 0 }: TwoFactorSettingsProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Kept while the dialog is open, because the status changes before it closes.
  const [task, setTask] = useState<Task>("set-up");
  // They are shown once. A click next to the dialog must not lose them.
  const [areCodesShown, setAreCodesShown] = useState(false);
  const close = () => setIsOpen(false);
  const showCodes = () => setAreCodesShown(true);
  const isOn = status === "on";
  const isRunningOut = recoveryCodesLeft <= 3;

  return (
    <div className="space-y-4 border-t border-divider pt-4">
      <div className="flex flex-wrap items-center gap-2 text-ink">
        <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Two-factor sign-in</h3>
        {isOn && (
          <span className="spotlight-reveal inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-status-watched-text">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            On
          </span>
        )}
      </div>
      <div role="status" className="max-w-xl space-y-2 text-xs leading-relaxed text-ink-muted">
        <p>{EXPLANATIONS[status]}</p>
        {(isOn || status === "unreadable") && (
          <p className={cn(isRunningOut && "font-semibold text-ink")}>
            {recoveryCodesLeft === 1
              ? "1 recovery code is left."
              : `${recoveryCodesLeft} recovery codes are left.`}
            {isOn && isRunningOut && " Make new ones before you run out."}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 empty:hidden">
        {BUTTONS[status].map(({ task, label }, index) => (
          <Button
            key={index}
            variant="secondary"
            onClick={() => {
              setTask(task);
              setAreCodesShown(false);
              setIsOpen(true);
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      <Dialog open={isOpen} onOpenChange={(open) => (open || !areCodesShown) && setIsOpen(open)}>
        {isOpen && (
          <DialogContent
            showClose={!areCodesShown}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
          >
            {task === "new-codes" ? (
              <RenewCodes onCodes={showCodes} onDone={close} />
            ) : task === "remove" ? (
              <RemoveApp isOn={isOn} onDone={close} />
            ) : (
              <ConnectApp needsSetup={task === "set-up"} onCodes={showCodes} onDone={close} />
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

/** Runs an action, and tells the dialog when it is done or when there are codes to show. */
function useDialogAction(
  action: (previous: TwoFactorAnswer, formData: FormData) => Promise<TwoFactorAnswer>,
  { onCodes, onDone }: { onCodes?: () => void; onDone?: () => void } = {},
) {
  return useActionState(async (previous: TwoFactorAnswer, formData: FormData) => {
    const next = await action(previous, formData).catch((error: unknown): TwoFactorAnswer => {
      // src/proxy.ts says why it refused, such as after signing out on another device.
      const isRefused = error instanceof Error && !(error instanceof TypeError);
      return { error: isRefused ? error.message : "The connection was lost. Try again." };
    });
    if (next.recoveryCodes) onCodes?.();
    if (next.isDone) onDone?.();
    return next;
  }, {});
}

function ErrorNote({ id, children }: { id: string; children?: string }) {
  return (
    <div role="alert" id={id}>
      {children && (
        <p className="mt-3 flex items-start gap-2 rounded-[12px] border border-red-500/30 bg-red-500/15 p-3 text-xs font-medium text-error">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {children}
        </p>
      )}
    </div>
  );
}

const CancelButton = () => (
  <DialogClose className={buttonVariants({ variant: "secondary" })}>Cancel</DialogClose>
);

function PasswordForm({
  state,
  action,
  children,
}: {
  state: TwoFactorAnswer;
  action: (formData: FormData) => void;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <label
        htmlFor="twoFactorPassword"
        className="mb-1.5 block text-xs font-semibold text-ink-soft"
      >
        Current password
      </label>
      <input
        id="twoFactorPassword"
        name="password"
        type="password"
        required
        autoComplete="current-password"
        aria-describedby="twoFactorPasswordError"
        className={cn(FIELD, "h-11 px-3.5 text-sm")}
      />
      <ErrorNote id="twoFactorPasswordError">{state.error}</ErrorNote>
      <DialogFooter>
        <CancelButton />
        {children}
      </DialogFooter>
    </form>
  );
}

interface StepProps {
  onCodes: () => void;
  onDone: () => void;
}

/** Password, QR code, code from the app, recovery codes. Starts at the third if one is connected. */
function ConnectApp({ needsSetup, onCodes, onDone }: StepProps & { needsSetup: boolean }) {
  const [started, start, isStarting] = useDialogAction(startTwoFactorAction);
  const [connected, connect, isConnecting] = useDialogAction(connectTwoFactorAction, { onCodes });

  if (connected.recoveryCodes) {
    return <RecoveryCodes codes={connected.recoveryCodes} turnsOn onDone={onDone} />;
  }
  if (!needsSetup || started.setup) {
    const form = { state: connected, action: connect, isPending: isConnecting };
    return started.setup ? <ScanCode setup={started.setup} {...form} /> : <TypeCode {...form} />;
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Connect an authenticator app</DialogTitle>
        <DialogDescription>
          First type your password, so that nobody else can connect their phone.
        </DialogDescription>
      </DialogHeader>
      <PasswordForm state={started} action={start}>
        <Button type="submit" isLoading={isStarting}>
          Continue
        </Button>
      </PasswordForm>
    </>
  );
}

interface CodeFormProps {
  state: TwoFactorAnswer;
  action: (formData: FormData) => void;
  isPending: boolean;
}

function CodeForm({ state, action, isPending }: CodeFormProps) {
  return (
    <form action={action} className="w-full min-w-0">
      <label htmlFor="twoFactorCode" className="mb-1.5 block text-xs font-semibold text-ink-soft">
        Code from the app
      </label>
      <input
        id="twoFactorCode"
        name="code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        placeholder="123456"
        aria-describedby="twoFactorCodeError"
        className={cn(
          FIELD,
          "h-14 px-3.5 text-center font-mono text-2xl tracking-[0.3em] placeholder:opacity-40",
        )}
      />
      <ErrorNote id="twoFactorCodeError">{state.error}</ErrorNote>
      <Button type="submit" fullWidth isLoading={isPending} className="mt-3">
        Continue
      </Button>
    </form>
  );
}

/** For an app that is connected already. */
function TypeCode(form: CodeFormProps) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Turn on two-factor sign-in</DialogTitle>
        <DialogDescription>
          Type the 6 digits that your authenticator app shows for AkShelf.
        </DialogDescription>
      </DialogHeader>
      <CodeForm {...form} />
    </>
  );
}

function ScanCode({ setup, ...form }: CodeFormProps & { setup: TwoFactorSetup }) {
  const { link, qr, secret } = setup;

  return (
    <div ref={focusOnMount} tabIndex={-1} className="spotlight-reveal focus:outline-none">
      <DialogHeader>
        <DialogTitle>Scan this code</DialogTitle>
        <DialogDescription>
          Add an account in your authenticator app and point the camera at the code. Then type the 6
          digits that the app shows.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        {/* Black on white in both themes, because many scanners cannot read the opposite. */}
        <svg
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          role="img"
          aria-label="QR code for your authenticator app"
          shapeRendering="crispEdges"
          className="h-48 w-48 shrink-0 rounded-2xl bg-white shadow-lg"
        >
          <path d={qr.path} fill="#000" />
        </svg>
        <CodeForm {...form} />
      </div>

      <details className="mt-5 border-t border-divider pt-4 text-xs text-ink-soft">
        <summary className="cursor-pointer rounded font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          I cannot scan it
        </summary>
        <p className="mt-3 leading-relaxed">
          If the app is on this device, open it directly. Otherwise type this key into the app and
          choose “time-based”.
        </p>
        <code className="mt-3 block select-all break-words rounded-[12px] bg-white/8 p-3 text-sm tracking-wider text-ink">
          {secret.match(/.{1,4}/g)?.join(" ")}
        </code>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton text={secret} label="Copy key" />
          <a href={link} className={cn(buttonVariants({ variant: "secondary" }), "gap-2")}>
            <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
            Open the app
          </a>
        </div>
      </details>
    </div>
  );
}

function downloadCodes(codes: string[]) {
  const text = [
    "AkShelf recovery codes",
    `Made on ${new Date().toLocaleDateString("en", { dateStyle: "long" })}`,
    "",
    "Each code replaces the code from your authenticator app once.",
    "",
    ...codes,
    "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: "akshelf-recovery-codes.txt",
  });
  link.click();
  URL.revokeObjectURL(url);
}

/** The last step before two-factor sign-in is on, or the only one for new codes. */
function RecoveryCodes({
  codes,
  turnsOn = false,
  onDone,
}: {
  codes: string[];
  turnsOn?: boolean;
  onDone: () => void;
}) {
  const [isSaved, setIsSaved] = useState(false);
  const [state, action, isPending] = useDialogAction(turnOnTwoFactorAction, { onDone });

  return (
    <div ref={focusOnMount} tabIndex={-1} className="spotlight-reveal focus:outline-none">
      <DialogHeader>
        <DialogTitle>Save your recovery codes</DialogTitle>
        <DialogDescription>
          Each code signs you in once if you lose your phone. Keep them outside of it, such as in a
          password manager or on paper. They are not shown again.
        </DialogDescription>
      </DialogHeader>

      <ol className="stagger grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        {codes.map((code) => (
          <li
            key={code}
            className="select-all rounded-[10px] border border-divider bg-white/8 px-3 py-2 text-center font-mono text-sm tracking-wide text-ink"
          >
            {code}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" className="gap-2" onClick={() => downloadCodes(codes)}>
          <Download className="h-4 w-4 text-accent" aria-hidden="true" />
          Download
        </Button>
        <CopyButton text={codes.join("\n")} label="Copy" />
      </div>

      <form action={turnsOn ? action : onDone} className="mt-5 border-t border-divider pt-4">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            required
            checked={isSaved}
            onChange={(event) => setIsSaved(event.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0"
          />
          I have saved these codes
        </label>
        {turnsOn && (
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            Turning it on signs out every other device. This one stays signed in.
          </p>
        )}
        <ErrorNote id="recoveryCodesError">{state.error}</ErrorNote>
        <DialogFooter>
          {turnsOn && (
            <button
              type="button"
              onClick={onDone}
              className={buttonVariants({ variant: "secondary" })}
            >
              Not now
            </button>
          )}
          <Button type="submit" disabled={!isSaved} isLoading={isPending}>
            {turnsOn ? "Turn on" : "Done"}
          </Button>
        </DialogFooter>
      </form>
    </div>
  );
}

function RenewCodes({ onCodes, onDone }: StepProps) {
  const [state, action, isPending] = useDialogAction(renewRecoveryCodesAction, { onCodes });
  if (state.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} onDone={onDone} />;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Make new recovery codes?</DialogTitle>
        <DialogDescription>
          You get ten new codes, and the ones you saved before stop working.
        </DialogDescription>
      </DialogHeader>
      <PasswordForm state={state} action={action}>
        <Button type="submit" isLoading={isPending}>
          Make new codes
        </Button>
      </PasswordForm>
    </>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [isCopied, setIsCopied] = useState(false);
  const Icon = isCopied ? Check : Copy;
  return (
    <Button
      type="button"
      variant="secondary"
      className="gap-2"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setIsCopied(true),
          () => setIsCopied(false), // Not allowed by the browser. The text can be selected.
        )
      }
    >
      <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
      <span role="status">{isCopied ? "Copied" : label}</span>
    </Button>
  );
}

function RemoveApp({ isOn, onDone }: { isOn: boolean; onDone: () => void }) {
  const [state, action, isPending] = useDialogAction(removeTwoFactorAction, { onDone });
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isOn ? "Turn off two-factor sign-in?" : "Remove your authenticator app?"}
        </DialogTitle>
        <DialogDescription>
          {isOn &&
            "Signing in then needs only your password, and your recovery codes stop working. "}
          Afterwards, delete AkShelf from the authenticator app too. You can set it up again at any
          time.
        </DialogDescription>
      </DialogHeader>
      <PasswordForm state={state} action={action}>
        <Button type="submit" variant="danger" isLoading={isPending}>
          {isOn ? "Turn off" : "Remove app"}
        </Button>
      </PasswordForm>
    </>
  );
}
