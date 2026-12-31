"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, ShieldCheck, Smartphone } from "lucide-react";
import {
  connectTwoFactorAction,
  removeTwoFactorAction,
  startTwoFactorAction,
  type TwoFactorState,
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

export type TwoFactorStatus = "off" | "connected" | "no-key" | "unavailable";

const EXPLANATIONS: Record<TwoFactorStatus, string> = {
  off: "Connect an authenticator app on your phone, such as Google Authenticator. Signing in does not ask for its codes yet. That starts once you can save recovery codes, so that a lost phone cannot lock you out.",
  connected:
    "Your authenticator app is connected. Signing in does not ask for its codes yet. That starts once you can save recovery codes, so that a lost phone cannot lock you out.",
  "no-key":
    "To use this, add ENCRYPTION_KEY to the settings of your server. The deployment guide says how.",
  unavailable: "This cannot be shown right now, because your shelf cannot be reached.",
};

const FIELD =
  "w-full rounded-[12px] border border-divider bg-white/8 text-ink transition-all placeholder:font-normal placeholder:text-ink-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent";

/** Moves the focus to a new step, so that a screen reader starts to read there. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function TwoFactorSettings({ status }: { status: TwoFactorStatus }) {
  const [isOpen, setIsOpen] = useState(false);
  // Kept while the dialog is open, because the status changes before it closes.
  const [task, setTask] = useState<"connect" | "remove">("connect");
  const isConnected = status === "connected";
  const close = () => setIsOpen(false);

  return (
    <div className="space-y-4 border-t border-divider pt-4">
      <div className="flex flex-wrap items-center gap-2 text-ink">
        <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Two-factor sign-in</h3>
        {isConnected && (
          <span className="spotlight-reveal inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-status-watched-text">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            App connected
          </span>
        )}
      </div>
      <p role="status" className="max-w-xl text-xs leading-relaxed text-ink-muted">
        {EXPLANATIONS[status]}
      </p>

      {(status === "off" || isConnected) && (
        // One button for both, so that it keeps the focus when the dialog closes.
        <Button
          variant="secondary"
          onClick={() => {
            setTask(isConnected ? "remove" : "connect");
            setIsOpen(true);
          }}
        >
          {isConnected ? "Remove app" : "Set up"}
        </Button>
      )}

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        {isOpen && (
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
            {task === "connect" ? <ConnectApp onDone={close} /> : <RemoveApp onDone={close} />}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

/** Runs an action, and closes the dialog when it is done. */
function useDialogAction(
  action: (previous: TwoFactorState, formData: FormData) => Promise<TwoFactorState>,
  onDone?: () => void,
) {
  return useActionState(async (previous: TwoFactorState, formData: FormData) => {
    const next = await action(previous, formData).catch((error: unknown): TwoFactorState => {
      // src/proxy.ts says why it refused, such as after signing out on another device.
      const isRefused = error instanceof Error && !(error instanceof TypeError);
      return { error: isRefused ? error.message : "The connection was lost. Try again." };
    });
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
  state: TwoFactorState;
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

function ConnectApp({ onDone }: { onDone: () => void }) {
  const [state, action, isPending] = useDialogAction(startTwoFactorAction);
  if (state.setup) return <ScanCode setup={state.setup} onDone={onDone} />;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Connect an authenticator app</DialogTitle>
        <DialogDescription>
          First type your password, so that nobody else can connect their phone.
        </DialogDescription>
      </DialogHeader>
      <PasswordForm state={state} action={action}>
        <Button type="submit" isLoading={isPending}>
          Continue
        </Button>
      </PasswordForm>
    </>
  );
}

function ScanCode({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
  const [state, action, isPending] = useDialogAction(connectTwoFactorAction, onDone);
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

        <form action={action} className="w-full min-w-0">
          <label
            htmlFor="twoFactorCode"
            className="mb-1.5 block text-xs font-semibold text-ink-soft"
          >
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
            Connect
          </Button>
        </form>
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
          <CopyButton text={secret} />
          <a href={link} className={cn(buttonVariants({ variant: "secondary" }), "gap-2")}>
            <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
            Open the app
          </a>
        </div>
      </details>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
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
          () => setIsCopied(false), // Not allowed by the browser. The key can be selected.
        )
      }
    >
      <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
      <span role="status">{isCopied ? "Copied" : "Copy key"}</span>
    </Button>
  );
}

function RemoveApp({ onDone }: { onDone: () => void }) {
  const [state, action, isPending] = useDialogAction(removeTwoFactorAction, onDone);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Remove your authenticator app?</DialogTitle>
        <DialogDescription>
          Its codes stop working. Afterwards, delete AkShelf from the app too. You can connect an
          app again at any time.
        </DialogDescription>
      </DialogHeader>
      <PasswordForm state={state} action={action}>
        <Button type="submit" variant="danger" isLoading={isPending}>
          Remove app
        </Button>
      </PasswordForm>
    </>
  );
}
