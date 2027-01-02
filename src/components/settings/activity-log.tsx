import Link from "next/link";
import {
  Ban,
  CalendarPlus,
  CalendarX,
  History,
  KeyRound,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { LocalTime } from "@/components/ui/local-time";
import type { ChangeType, LogEntry, RefusalType } from "@/lib/auth/security-log";
import { cn } from "@/lib/utils/cn";

const NOT_YOU = "If this was not you, change your password.";

interface Description {
  icon: LucideIcon;
  title: string;
  detail?: string;
  isWarning?: boolean;
}

const DESCRIPTIONS: Record<ChangeType | RefusalType, Description> = {
  signed_in: { icon: LogIn, title: "Signed in" },
  signed_in_with_code: { icon: LogIn, title: "Signed in with a code from the app" },
  signed_in_with_recovery_code: {
    icon: LogIn,
    title: "Signed in with a recovery code",
    detail: `That code no longer works. ${NOT_YOU}`,
  },
  signed_out: { icon: LogOut, title: "Logged out" },
  device_signed_out: { icon: LogOut, title: "Device signed out from this page" },
  other_devices_signed_out: { icon: LogOut, title: "All other devices signed out" },
  password_changed: {
    icon: KeyRound,
    title: "Password changed",
    detail: "Every other device was signed out.",
  },
  app_connected: {
    icon: Smartphone,
    title: "Authenticator app connected",
    detail:
      "Ten recovery codes were made. Signing in does not ask for a code before it is turned on.",
  },
  app_removed: { icon: Smartphone, title: "Authenticator app removed" },
  recovery_codes_renewed: {
    icon: KeyRound,
    title: "New recovery codes made",
    detail: "The old ones no longer work.",
  },
  two_factor_on: {
    icon: ShieldCheck,
    title: "Two-factor sign-in turned on",
    detail: "Every other device was signed out.",
  },
  two_factor_off: {
    icon: ShieldOff,
    title: "Two-factor sign-in turned off",
    detail: "Signing in needs only the password again.",
  },
  calendar_link_made: {
    icon: CalendarPlus,
    title: "Calendar link made",
    detail: "Whoever has the link can see what comes out. An older link no longer works.",
  },
  calendar_link_removed: { icon: CalendarX, title: "Calendar link turned off" },
  wrong_password: {
    icon: ShieldAlert,
    title: "Wrong email or password",
    detail: "Nobody was signed in.",
    isWarning: true,
  },
  code_missing: {
    icon: ShieldAlert,
    title: "Right password, but no code",
    detail: `Nobody was signed in. ${NOT_YOU}`,
    isWarning: true,
  },
  wrong_code: {
    icon: ShieldAlert,
    title: "Right password, but a wrong code",
    detail: `Nobody was signed in. ${NOT_YOU}`,
    isWarning: true,
  },
  wrong_recovery_code: {
    icon: ShieldAlert,
    title: "Right password, but a wrong recovery code",
    detail: `Nobody was signed in. ${NOT_YOU}`,
    isWarning: true,
  },
  sign_in_blocked: {
    icon: Ban,
    title: "Sign-in blocked for 15 minutes",
    detail: "There were too many wrong attempts.",
    isWarning: true,
  },
  codes_blocked: {
    icon: Ban,
    title: "Codes from the app blocked for a while",
    detail: "There were too many wrong ones. Recovery codes still worked.",
    isWarning: true,
  },
  wrong_current_password: {
    icon: ShieldAlert,
    title: "Wrong current password in Settings",
    detail: "Someone tried to change your password or two-factor sign-in on a signed-in device.",
    isWarning: true,
  },
};

export interface ActivityLogProps {
  entries: LogEntry[];
  /** Where older entries are, if there are any. */
  moreHref?: string;
}

export function ActivityLog({ entries, moreHref }: ActivityLogProps) {
  return (
    <section className="panel space-y-5 p-6">
      <div className="flex items-center gap-2.5 text-accent">
        <History className="h-5 w-5" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-ink">Activity</h2>
      </div>

      {entries.length === 0 && (
        <p className="text-sm text-ink-soft">
          Nothing yet. From now on, every sign-in and every change to your account shows up here.
        </p>
      )}

      <ol className="relative space-y-5 before:absolute before:inset-y-4 before:left-[17px] before:w-px before:bg-divider empty:hidden">
        {entries.map(({ id, type, device, occurredAt, count, isFromHere }) => {
          const {
            icon: Icon,
            title,
            detail,
            isWarning,
          }: Description = DESCRIPTIONS[type as ChangeType] ?? {
            icon: History,
            title: "Other change",
          };
          return (
            <li key={id} className="relative flex gap-4">
              <span
                className={cn(
                  "z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-surface-elevated",
                  isWarning
                    ? "border-status-hold-text/50 text-status-hold-text"
                    : "border-divider text-ink-soft",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1 pt-0.5">
                <p className="text-sm font-semibold text-ink">
                  {title}
                  {count > 1 && (
                    <span className="ml-2 rounded-full border border-divider px-2 py-0.5 text-[11px] tabular-nums text-ink-soft">
                      {count} times
                    </span>
                  )}
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  <LocalTime iso={occurredAt.toISOString()} />
                  {` · ${device ?? "Unknown device"}`}
                  {isFromHere && " · from the network you use now"}
                </p>
                {detail && <p className="text-xs leading-relaxed text-ink-soft">{detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>

      {moreHref && (
        <Link
          href={moreHref}
          replace
          scroll={false}
          className={buttonVariants({ variant: "secondary" })}
        >
          Show older
        </Link>
      )}
      <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
        Entries are deleted after a year. Of each kind of wrong attempt, only the newest 100 are
        kept.
      </p>
    </section>
  );
}
