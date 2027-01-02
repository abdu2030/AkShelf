"use client";

import React, { useEffect, useState, ViewTransition } from "react";
import { preconnect } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Search,
  Library,
  Bookmark,
  CalendarDays,
  History,
  ChartNoAxesColumn,
  Settings,
  LogOut,
  Sun,
  Moon,
  Command,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useTheme } from "./theme";
import { logoutAction } from "@/actions/auth";
import { Logo, LogoMark } from "@/components/ui/logo";
import { revealTheme } from "@/lib/motion/theme-reveal";

// Loaded on first use, so the palette adds nothing to the initial page.
const CommandPalette = dynamic(
  () => import("@/components/command/command-palette").then((module) => module.CommandPalette),
  { ssr: false },
);

interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  /** At the top of a phone, because the bar at the bottom is full */
  inHeader?: boolean;
}

const navItems: NavItem[] = [
  { label: "Home", shortLabel: "Home", href: "/", icon: LayoutDashboard },
  { label: "Search", shortLabel: "Search", href: "/search", icon: Search },
  { label: "My Library", shortLabel: "Library", href: "/library", icon: Library },
  { label: "Watchlist", shortLabel: "Watchlist", href: "/watchlist", icon: Bookmark },
  { label: "Calendar", shortLabel: "Calendar", href: "/calendar", icon: CalendarDays },
  { label: "History", shortLabel: "History", href: "/history", icon: History },
  {
    label: "Insights",
    shortLabel: "Insights",
    href: "/insights",
    icon: ChartNoAxesColumn,
    inHeader: true,
  },
  {
    label: "Settings",
    shortLabel: "Settings",
    href: "/settings",
    icon: Settings,
    inHeader: true,
  },
];

const pageEnter = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-in" };
const pageExit = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-out" };

/** Shared view-transition name, so the highlight glides from the old item to the new one. */
function NavIndicator() {
  return (
    <span
      className="nav-indicator"
      style={{ viewTransitionName: "nav-indicator" }}
      aria-hidden="true"
    />
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  // Artwork comes from here. The connection is ready by the time the page knows what to show.
  preconnect("https://image.tmdb.org");
  preconnect("https://s4.anilist.co");

  const pathname = usePathname();
  const { theme, resolvedTheme, setTheme, mounted } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);

  // The search page uses the same shortcut to focus its own field.
  const onSearchPage = pathname.startsWith("/search");
  useEffect(() => {
    if (onSearchPage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        // Not on top of another dialog: Escape would close both and leave the page unable to scroll.
        const dialogOpen = document.querySelector('[aria-modal="true"]') !== null;
        setPaletteOpen((open) => !open && !dialogOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onSearchPage]);

  const toggleTheme = (event: React.MouseEvent<HTMLButtonElement>) =>
    revealTheme(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"), event.currentTarget);

  const isCurrent = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row relative">
      {/* Skip to Main Content accessible link for keyboard users (WCAG 2.4.1) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-accent-fill focus:text-accent-ink focus:font-semibold focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to main content
      </a>

      {/* 1. Desktop Sidebar (lg and up: >= 1024px) */}
      <aside
        className="hidden lg:flex fixed inset-y-3 left-3 w-[216px] z-20 flex-col archive-rail p-4 select-none"
        style={{ viewTransitionName: "app-rail" }}
      >
        {/* Brand Header */}
        <div className="px-2 pt-3 pb-6">
          <Logo size={34} showSubtitle={false} />
        </div>

        {!onSearchPage && (
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            className="nav-item mb-5 flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-divider bg-white/4 px-3 text-xs font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Command className="h-4 w-4 text-accent" aria-hidden="true" />
            <span className="flex-1 text-left">Quick find</span>
            <kbd className="rounded-md border border-divider px-1.5 py-0.5 font-sans text-[10px] text-ink-muted">
              Ctrl K
            </kbd>
          </button>
        )}

        {/* Navigation List */}
        <nav aria-label="Main" className="flex-1 space-y-1">
          {navItems.map((item) => {
            const active = isCurrent(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "nav-item archive-nav-link relative flex items-center gap-3 h-11 px-3 text-sm transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  active
                    ? "text-ink font-semibold"
                    : "text-ink-soft font-medium hover:text-ink hover:bg-white/8 dark:hover:bg-white/8",
                )}
              >
                {active && <NavIndicator />}
                <Icon
                  className={cn(
                    "relative h-5 w-5 shrink-0",
                    active ? "text-accent" : "text-ink-soft",
                  )}
                  aria-hidden="true"
                />
                <span className="relative">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Bottom Bar: Theme toggle & Logout */}
        <div className="pt-3 border-t border-divider dark:border-divider space-y-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="nav-item flex items-center gap-3.5 w-full h-10 px-3.5 rounded-[12px] text-xs font-semibold text-ink-soft hover:text-ink hover:bg-white/8 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {mounted && resolvedTheme === "light" ? (
              <Moon className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            )}
            <span suppressHydrationWarning>
              Theme:{" "}
              {mounted
                ? theme === "system"
                  ? "System"
                  : resolvedTheme === "dark"
                    ? "Dark"
                    : "Light"
                : "System"}
            </span>
          </button>

          <form action={logoutAction} className="w-full">
            <button
              type="submit"
              className="flex items-center gap-3.5 w-full h-10 px-3.5 rounded-[12px] text-xs font-semibold text-error hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* 2. Tablet Rail (md: 768px - 1023px) */}
      <aside
        className="hidden md:flex lg:hidden fixed inset-y-3 left-3 w-[68px] z-20 flex-col items-center archive-rail py-5 select-none"
        style={{ viewTransitionName: "app-rail" }}
      >
        <div className="mb-6">
          <LogoMark size={38} />
        </div>

        <nav aria-label="Main" className="flex-1 flex flex-col items-center gap-2">
          {navItems.map((item) => {
            const active = isCurrent(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={item.label}
                className={cn(
                  "nav-item relative flex items-center justify-center h-12 w-12 rounded-[14px] transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  active ? "text-accent" : "text-ink-soft hover:text-ink hover:bg-white/6",
                )}
              >
                {active && <NavIndicator />}
                <Icon className="relative h-5 w-5" aria-hidden="true" />
                <span className="sr-only">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-divider flex flex-col items-center gap-2">
          <button
            type="button"
            title="Toggle theme"
            onClick={toggleTheme}
            className="nav-item h-10 w-10 rounded-[12px] flex items-center justify-center text-ink-soft hover:text-ink hover:bg-white/6 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {mounted && resolvedTheme === "light" ? (
              <Moon className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            )}
            <span className="sr-only">Toggle theme</span>
          </button>

          <form action={logoutAction}>
            <button
              type="submit"
              title="Log out"
              className="h-10 w-10 rounded-[12px] flex items-center justify-center text-error hover:bg-red-500/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Log out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* 3. Mobile Header (below md: < 768px) with what does not fit at the bottom */}
      <header
        className="mobile-bar md:hidden sticky top-0 z-20 w-full border-b border-divider px-4 h-16 flex items-center justify-between"
        style={{ viewTransitionName: "app-bar" }}
      >
        <Link href="/" className="flex items-center gap-2.5 mr-auto">
          <Logo size={30} showSubtitle={false} />
        </Link>

        {!onSearchPage && (
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Quick find"
            aria-haspopup="dialog"
            className="h-11 w-11 rounded-full flex items-center justify-center text-ink-soft hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Command className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {navItems
          .filter(({ inHeader }) => inHeader)
          .map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              title={label}
              aria-label={label}
              aria-current={isCurrent(href) ? "page" : undefined}
              className={cn(
                "h-11 w-11 rounded-full flex items-center justify-center text-ink-soft hover:text-ink transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                isCurrent(href) && "text-accent bg-white/10",
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </Link>
          ))}
      </header>

      {/* 4. Main Viewport Content Area */}
      <main id="main-content" tabIndex={-1} className="archive-main">
        <ViewTransition enter={pageEnter} exit={pageExit} default="none">
          {children}
        </ViewTransition>
      </main>

      {/* 5. Mobile Bottom Bar (below md: < 768px) */}
      <nav
        aria-label="Mobile Navigation"
        className="mobile-dock md:hidden fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 min-h-16 rounded-[22px] border border-divider px-1.5 flex items-center justify-around select-none shadow-xl"
        style={{ viewTransitionName: "app-dock" }}
      >
        {navItems
          .filter(({ inHeader }) => !inHeader)
          .map((item) => {
            const active = isCurrent(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "nav-item relative flex flex-col items-center justify-center min-w-0 flex-1 max-w-16 h-[52px] text-center transition-colors rounded-2xl",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  active ? "text-accent font-semibold" : "text-ink-soft font-medium",
                )}
              >
                {active && <NavIndicator />}
                <Icon
                  className={cn("relative h-5 w-5", active ? "text-accent" : "text-ink-soft")}
                  aria-hidden="true"
                />
                <span className="relative text-[11px] max-[359px]:text-[10px] leading-tight mt-1 font-medium">
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}
      </nav>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
