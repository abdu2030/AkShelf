import { Suspense } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { logoutAction } from "@/actions/auth";
import { APP_VERSION } from "@/lib/version";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { CalendarLinkSection } from "@/components/settings/calendar-link-section";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { RestoreBackup } from "@/components/settings/restore-backup";
import { TwoFactorSection } from "@/components/settings/two-factor-section";
import { Skeleton } from "@/components/ui/skeleton";
import { User, Database, Info, MonitorSmartphone } from "lucide-react";

// What it shows about the account depends on who is signed in.
export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <AppShell>
      <PageHeader
        title="Settings"
        eyebrow="08 / The control room"
        subtitle="Manage your personal preferences, appearance, and data."
      />

      <div className="stagger max-w-3xl space-y-4">
        {/* Panel 1: Account */}
        <section className="panel p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-accent">
            <User className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-bold font-display text-ink">Account</h2>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div>
              <p className="text-sm font-semibold text-ink">Owner Account</p>
              <p className="text-xs text-ink-muted">Single-owner private mode</p>
            </div>
            <form action={logoutAction}>
              <Button type="submit" variant="secondary" size="medium">
                Log out
              </Button>
            </form>
          </div>

          <ChangePasswordForm />
          <Suspense fallback={<Skeleton className="h-32" />}>
            <TwoFactorSection />
          </Suspense>

          <div className="space-y-4 border-t border-divider pt-4">
            <div className="flex items-center gap-2 text-ink">
              <MonitorSmartphone className="h-4 w-4 text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Devices and activity</h3>
            </div>
            <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
              See where you are signed in, sign out a device, and check what happened to your
              account.
            </p>
            <Link
              href="/settings/security"
              transitionTypes={["nav-forward"]}
              className={buttonVariants({ variant: "secondary" })}
            >
              Open security
            </Link>
          </div>
        </section>

        {/* Panel 2: Appearance */}
        <AppearanceSettings />

        {/* Panel 3: Calendar apps */}
        <Suspense
          fallback={
            <div className="panel p-6">
              <Skeleton className="h-32" />
            </div>
          }
        >
          <CalendarLinkSection />
        </Suspense>

        {/* Panel 4: Data Safety */}
        <section className="panel p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-accent">
            <Database className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-bold font-display text-ink">Your Data & Backups</h2>
          </div>
          <p className="text-sm text-ink-soft font-medium leading-relaxed">
            Your personal watch records, ratings, and episode progress are stored in your database.
            Keep an offline copy outside AkShelf anytime for full data ownership.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href="/api/export/json"
              download
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold glass-1 hover:glass-2 border border-divider text-ink transition-all hover:scale-[1.02] cursor-pointer"
            >
              <Database className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Export JSON (Full Backup)</span>
            </a>

            <a
              href="/api/export/csv"
              download
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold glass-1 hover:glass-2 border border-divider text-ink transition-all hover:scale-[1.02] cursor-pointer"
            >
              <Info className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Export CSV (Spreadsheet)</span>
            </a>
          </div>

          <p className="text-[11px] text-ink-muted">
            <strong>JSON</strong> includes full title metadata, episode progress, and audit history.{" "}
            <strong>CSV</strong> contains your shelf titles, status, ratings, and dates for Excel or
            Google Sheets.
          </p>

          <RestoreBackup />
        </section>

        {/* Panel 5: About & Attributions */}
        <section className="panel p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-accent">
            <Info className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-bold font-display text-ink">About & Data Sources</h2>
          </div>
          <div className="text-xs text-ink-muted font-medium space-y-2 leading-relaxed">
            <p>AkShelf version {APP_VERSION}</p>
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            <p>Anime data provided by the AniList GraphQL API.</p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
