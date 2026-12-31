"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  CornerDownLeft,
  Download,
  Film,
  History,
  LayoutDashboard,
  Library,
  Loader2,
  PlayCircle,
  Search,
  Settings,
  ShieldCheck,
  SunMoon,
} from "lucide-react";
import type { SearchResultItem } from "@/app/api/search/route";
import { useTheme } from "@/components/layout/theme";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { statusConfig } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils/cn";
import { formatMediaType } from "@/lib/utils/format";

const SEARCH_DELAY_MS = 220;
const MIN_QUERY_LENGTH = 2;
const MAX_TITLES = 6;
const MIN_NAME_LENGTH = 4;

interface PaletteEntry {
  key: string;
  label: string;
  hint?: string;
  hintClass?: string;
  icon?: React.ReactNode;
  posterUrl?: string | null;
  run: () => void;
}

interface PaletteCommand extends PaletteEntry {
  keywords: string;
}

interface TitleSearch {
  query: string;
  onShelf: SearchResultItem[];
  results: SearchResultItem[];
  failed: boolean;
}

const NO_SEARCH: TitleSearch = { query: "", onShelf: [], results: [], failed: false };

const isNamedLike = (item: SearchResultItem, query: string) =>
  item.title.toLowerCase().includes(query.toLowerCase());

/**
 * Picks the titles to list. "Did I watch this?" is the question being asked, so shelf titles lead
 * when their name matches. Those that only mention the query in their description or genres go
 * last: there can be many, and they would push out the title that was typed.
 */
export function mergeTitleResults(
  onShelf: SearchResultItem[],
  results: SearchResultItem[],
  query: string,
): SearchResultItem[] {
  const needle = query.toLowerCase();
  const rank = (item: SearchResultItem, isOnShelf: boolean) => {
    const name = item.title.toLowerCase();
    if (name === needle) return 0;
    if (!isOnShelf) return 3;
    if (name.startsWith(needle)) return 1;
    return name.includes(needle) ? 2 : 4;
  };
  return [
    ...onShelf.map((item) => ({ item, rank: rank(item, true) })),
    ...results.map((item) => ({ item, rank: rank(item, false) })),
  ]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_TITLES)
    .map(({ item }) => item);
}

/** True when the query is the start of a command's name, such as "watchl" for the watchlist. */
export function namesCommand(commandKey: string, query: string): boolean {
  return query.length >= MIN_NAME_LENGTH && commandKey.startsWith(query.toLowerCase());
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showClose={false}
        aria-describedby={undefined}
        className="max-w-xl self-start mt-[8vh] p-0 overflow-hidden rounded-[22px]"
      >
        <DialogTitle className="sr-only">Quick find</DialogTitle>
        <PaletteBody onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

export function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  const [input, setInput] = useState("");
  // A key, not a position: results that arrive later must not move the selection to another entry.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [search, setSearch] = useState<TitleSearch>(NO_SEARCH);

  const query = input.trim();
  const canSearch = query.length >= MIN_QUERY_LENGTH;
  const isSearching = canSearch && search.query !== query;

  useEffect(() => {
    if (!canSearch) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Search failed with status ${response.status}`);
        const data = await response.json();
        setSearch({
          query,
          onShelf: data.onShelf ?? [],
          results: data.results ?? [],
          failed: false,
        });
      } catch {
        if (!controller.signal.aborted) setSearch({ ...NO_SEARCH, query, failed: true });
      }
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, canSearch]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    const icon = "h-4 w-4";
    return [
      {
        key: "home",
        label: "Home",
        keywords: "dashboard start",
        icon: <LayoutDashboard className={icon} />,
        run: go("/"),
      },
      {
        key: "library",
        label: "My Library",
        keywords: "collection shelf titles",
        icon: <Library className={icon} />,
        run: go("/library"),
      },
      {
        key: "watching",
        label: "Continue watching",
        keywords: "in progress resume episodes",
        icon: <PlayCircle className={icon} />,
        run: go("/library?status=WATCHING"),
      },
      {
        key: "watchlist",
        label: "Watchlist",
        keywords: "plan to watch later backlog",
        icon: <Bookmark className={icon} />,
        run: go("/watchlist"),
      },
      {
        key: "history",
        label: "History",
        keywords: "activity log timeline",
        icon: <History className={icon} />,
        run: go("/history"),
      },
      {
        key: "settings",
        label: "Settings",
        keywords: "password preferences account",
        icon: <Settings className={icon} />,
        run: go("/settings"),
      },
      {
        key: "security",
        label: "Devices and activity",
        keywords: "security sign out sessions log",
        icon: <ShieldCheck className={icon} />,
        run: go("/settings/security"),
      },
      {
        key: "theme",
        label: resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        keywords: "appearance mode dark light",
        icon: <SunMoon className={icon} />,
        run: () => {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
          onClose();
        },
      },
      {
        key: "backup",
        label: "Download JSON backup",
        keywords: "export data save",
        icon: <Download className={icon} />,
        run: () => {
          onClose();
          window.location.assign("/api/export/json");
        },
      },
    ];
  }, [onClose, resolvedTheme, router, setTheme]);

  const needle = query.toLowerCase();
  const visibleCommands = commands.filter((command) =>
    `${command.label} ${command.keywords}`.toLowerCase().includes(needle),
  );

  // While a new search runs, keep only the earlier results that still match what is typed now.
  // Enter would otherwise open a title that belongs to the previous text.
  const stillMatches = (item: SearchResultItem) => !isSearching || isNamedLike(item, query);
  const titles = canSearch
    ? mergeTitleResults(
        search.onShelf.filter(stillMatches),
        search.results.filter(stillMatches),
        query,
      )
    : [];
  const titleEntries: PaletteEntry[] = titles.map((item) => ({
    key: `title-${item.type}-${item.id}`,
    label: item.title,
    hint: item.status
      ? statusConfig[item.status].label
      : [formatMediaType(item.type), item.year].filter(Boolean).join(" · "),
    hintClass: item.status ? statusConfig[item.status].textClass : undefined,
    icon: <Film className="h-4 w-4" />,
    posterUrl: item.posterUrl,
    run: () => {
      onClose();
      router.push(`/title/${item.id}?type=${item.type}`);
    },
  }));

  const fullSearch: PaletteEntry[] = canSearch
    ? [
        {
          key: "full-search",
          label: `See all results for “${query}”`,
          icon: <Search className="h-4 w-4" />,
          run: () => {
            onClose();
            router.push(`/search?q=${encodeURIComponent(query)}`);
          },
        },
      ]
    : [];

  // Titles lead, unless the query names a page or an action.
  const named = visibleCommands.filter((command) => namesCommand(command.key, query));
  const others = visibleCommands.filter((command) => !named.includes(command));
  const groups = [
    { label: "Best match", entries: named },
    { label: "Titles", entries: [...titleEntries, ...fullSearch] },
    { label: query ? "Commands" : "Go to", entries: others },
  ].filter((group) => group.entries.length > 0);
  const entries = groups.flatMap((group) => group.entries);
  const selectedIndex = Math.max(
    entries.findIndex((entry) => entry.key === activeKey),
    0,
  );
  const optionId = (index: number) => `${listId}-option-${index}`;

  const moveTo = (index: number) => {
    const next = (index + entries.length) % entries.length;
    setActiveKey(entries[next].key);
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  let status = "";
  if (canSearch && !isSearching) {
    if (search.failed) status = "Title search is unavailable right now.";
    else if (titles.length === 0) status = "No titles match. Try the full search.";
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (entries.length === 0 || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(selectedIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(selectedIndex - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      entries[selectedIndex].run();
    }
  };

  // Clicking anything but the field would take the focus away from it, and the arrow keys with it.
  const keepFocus = (event: React.MouseEvent) => {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  };

  return (
    <div onKeyDown={onKeyDown} onMouseDown={keepFocus}>
      <div className="flex items-center gap-3 border-b border-divider px-5">
        {isSearching ? (
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent" aria-hidden="true" />
        ) : (
          <Search className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        )}
        <input
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setActiveKey(null);
          }}
          role="combobox"
          aria-label="Find a title or command"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={entries.length > 0 ? optionId(selectedIndex) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          placeholder="Did I watch… ?"
          className="h-16 w-full min-w-0 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted"
        />
        <kbd className="hidden shrink-0 rounded-md border border-divider px-1.5 py-0.5 text-[10px] text-ink-muted sm:block">
          Esc
        </kbd>
      </div>

      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Results"
        className="max-h-[min(56vh,460px)] overflow-y-auto overscroll-contain p-2"
      >
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="pb-1">
            <p className="px-3 pb-1.5 pt-3 text-[11px] font-semibold text-ink-muted" aria-hidden>
              {group.label}
            </p>
            {group.entries.map((entry) => {
              const index = entries.indexOf(entry);
              const isActive = index === selectedIndex;
              return (
                <div
                  key={entry.key}
                  id={optionId(index)}
                  data-index={index}
                  role="option"
                  aria-selected={isActive}
                  onClick={entry.run}
                  onPointerMove={() => setActiveKey(entry.key)}
                  className={cn(
                    "relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-sm transition-colors",
                    isActive ? "bg-accent/15 text-ink" : "text-ink-soft",
                  )}
                >
                  {entry.posterUrl !== undefined ? (
                    <span className="relative h-12 w-8 shrink-0 overflow-hidden rounded-md bg-surface-elevated">
                      {entry.posterUrl && (
                        <Image
                          src={entry.posterUrl}
                          alt=""
                          fill
                          sizes="32px"
                          className="object-cover"
                        />
                      )}
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5",
                        isActive && "text-accent",
                      )}
                      aria-hidden="true"
                    >
                      {entry.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{entry.label}</span>
                  {entry.hint && (
                    <span className={cn("shrink-0 text-xs text-ink-muted", entry.hintClass)}>
                      {entry.hint}
                    </span>
                  )}
                  {isActive && (
                    <CornerDownLeft
                      className="hidden h-3.5 w-3.5 shrink-0 text-accent sm:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <p role="status" className={cn("px-5 pb-4 text-xs text-ink-muted", !status && "sr-only")}>
        {status}
      </p>
    </div>
  );
}
