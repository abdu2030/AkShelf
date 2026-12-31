"use client";

import React, { useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, Plus, TagIcon, X } from "lucide-react";
import { changeTagsAction } from "@/actions/tags";
import { useToast } from "@/components/ui/toast";
import { tagHref } from "@/lib/library/filters";
import {
  applyTagChange,
  suggestTags,
  TAG_COLORS,
  TAG_LIMIT,
  tagKey,
  toTagName,
  type ShelfTag,
  type TagChange,
  type TagColor,
} from "@/lib/tags/tag";
import { cn } from "@/lib/utils/cn";
import type { TaggedTitle } from "@/lib/validation/tags";

export interface TagEditorProps extends TaggedTitle {
  titleName: string;
  /** Every tag in use, also those of other titles. */
  tags: ShelfTag[];
}

const COLOR_NAMES: Record<TagColor, string> = {
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  purple: "Purple",
  pink: "Pink",
};

const never = () => () => {};
const reveal = (list: HTMLElement | null) => list?.scrollIntoView({ block: "nearest" });

/** Moves the focus along a row of buttons with the arrow keys. */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll("button")];
  const index = buttons.findIndex((button) => button === document.activeElement);
  buttons.at((index + step) % buttons.length)?.focus();
}

/** The tags of a title. A change shows at once, and is taken back if it cannot be saved. */
export function TagEditor({ source, id, titleName, tags: tagsOfPage }: TagEditorProps) {
  const [lastPage, setLastPage] = useState(tagsOfPage);
  const [saved, setSaved] = useState(tagsOfPage);
  const [changes, setChanges] = useState<TagChange[]>([]);
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [coloring, setColoring] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const { showToast } = useToast();
  // React would drop anything typed into the page from the server before it has taken over.
  const isReady = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

  if (lastPage !== tagsOfPage) {
    setLastPage(tagsOfPage);
    setSaved(tagsOfPage);
  }

  const tags = changes.reduce(applyTagChange, saved);
  const chips = tags.filter((tag) => tag.isOnTitle);
  const colored = chips.find((tag) => tagKey(tag.name) === coloring);

  // The first option is what was typed, so Enter never adds something else.
  const name = toTagName(text);
  const known = tags.find((tag) => tagKey(tag.name) === tagKey(name));
  const isTooLong = name.length > TAG_LIMIT;
  const typed = name && !isTooLong && !known?.isOnTitle ? (known?.name ?? name) : null;
  const isNew = typed !== null && !known?.uses;
  const suggestions = suggestTags(tags, text);
  const options: Array<Pick<ShelfTag, "name" | "color" | "uses">> = [
    ...(typed ? [{ name: typed, color: known?.color ?? null, uses: known?.uses ?? 0 }] : []),
    ...suggestions,
  ];
  const isExpanded = isOpen && options.length > 0;
  const activeIndex = Math.max(
    options.findIndex((option) => tagKey(option.name) === activeKey),
    typed ? 0 : -1,
  );
  const optionId = (index: number) => `${baseId}-option-${index}`;

  const hint = isTooLong
    ? `A tag can have at most ${TAG_LIMIT} characters.`
    : known?.isOnTitle && name
      ? `“${known.name}” is already on this title.`
      : "";

  const save = async (change: TagChange) => {
    setChanges((all) => [...all, change]);
    let error: string | undefined;
    try {
      const result = await changeTagsAction({ source, id, change });
      if (result.success) setSaved(result.tags);
      else error = result.error;
    } catch (thrown) {
      // The proxy refuses changes with a message for the reader. A failed connection is a TypeError.
      error =
        thrown instanceof Error && !(thrown instanceof TypeError) && thrown.message
          ? thrown.message
          : "Could not save the tag. Check your connection and try again.";
    }
    setChanges((all) => all.filter((other) => other !== change));
    if (error) {
      setMessage("");
      showToast({ type: "error", message: error });
      if (change.type === "add") setText((current) => current || change.name);
    }
  };

  const add = (tagName: string) => {
    setText("");
    setActiveKey(null);
    setIsOpen(false);
    setMessage(`Added ${tagName}.`);
    void save({ type: "add", name: tagName });
  };

  const remove = (tagName: string, event: React.MouseEvent<HTMLButtonElement>) => {
    // The button is about to go. With a keyboard, the next one takes over the focus.
    if (event.detail === 0) {
      const chip = event.currentTarget.closest("li");
      const next = [chip?.nextElementSibling, chip?.previousElementSibling]
        .map((other) => other?.querySelector<HTMLElement>("[data-remove]"))
        .find(Boolean);
      (next ?? inputRef.current)?.focus();
    }
    if (coloring === tagKey(tagName)) setColoring(null);
    setMessage(`Removed ${tagName}.`);
    void save({ type: "remove", name: tagName });
  };

  const closeColors = () => {
    chipsRef.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
    setColoring(null);
  };

  const pickColor = (tag: ShelfTag, color: TagColor | null) => {
    closeColors();
    if (color === tag.color) return;
    setMessage(`${tag.name} is ${color ? COLOR_NAMES[color].toLowerCase() : "without a colour"}.`);
    void save({ type: "color", name: tag.name, color });
  };

  const moveTo = (index: number) => {
    const next = (index + options.length) % options.length;
    setActiveKey(tagKey(options[next].name));
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setIsOpen(true);
      const isDown = event.key === "ArrowDown";
      if (!isExpanded || activeIndex < 0) moveTo(isDown ? 0 : -1);
      else moveTo(activeIndex + (isDown ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = isExpanded ? options[activeIndex]?.name : typed;
      if (option) add(option);
    } else if (event.key === "Escape") {
      if (isExpanded) setIsOpen(false);
      else setText("");
      setActiveKey(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <label
        htmlFor={`${baseId}-input`}
        className="flex w-fit items-center gap-1.5 text-xs font-medium text-ink-muted"
      >
        <TagIcon className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        Tags
        <span className="sr-only"> on {titleName}</span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        {chips.length > 0 && (
          <ul ref={chipsRef} role="list" aria-label={`Tags on ${titleName}`} className="contents">
            {chips.map((tag) => {
              const key = tagKey(tag.name);
              const isColoring = coloring === key;
              return (
                <li key={key} data-tag-color={tag.color} className="tag-chip">
                  <button
                    type="button"
                    aria-label={`Colour of ${tag.name}`}
                    aria-expanded={isColoring}
                    aria-controls={isColoring ? `${baseId}-colors` : undefined}
                    onClick={() => (isColoring ? closeColors() : setColoring(key))}
                    className="tag-button rounded-l-full pl-1"
                  >
                    <span className="tag-dot h-3 w-3" />
                  </button>
                  <Link
                    href={tagHref(tag.name)}
                    dir="auto"
                    title={`Show everything tagged ${tag.name}`}
                    className="min-w-0 truncate rounded-sm underline-offset-4 hover:underline focus-visible:outline-offset-2"
                  >
                    {tag.name}
                  </Link>
                  <button
                    type="button"
                    data-remove
                    aria-label={`Remove tag ${tag.name}`}
                    onClick={(event) => remove(tag.name, event)}
                    className="tag-button rounded-r-full pr-1 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="relative">
          <Plus
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id={`${baseId}-input`}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setActiveKey(null);
              setIsOpen(true);
              setMessage("");
            }}
            onClick={() => setIsOpen(true)}
            onBlur={() => setIsOpen(false)}
            onKeyDown={onKeyDown}
            readOnly={!isReady}
            role="combobox"
            aria-expanded={isExpanded}
            aria-controls={isExpanded ? `${baseId}-list` : undefined}
            aria-activedescendant={
              isExpanded && activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            aria-autocomplete="list"
            aria-describedby={`${baseId}-hint`}
            aria-invalid={isTooLong || undefined}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="done"
            dir="auto"
            placeholder="Add a tag"
            className={cn(
              "h-9 w-48 rounded-full border border-dashed border-divider bg-transparent pl-8 pr-3",
              "text-base text-ink transition-colors placeholder:text-ink-muted sm:text-sm",
              "hover:border-accent/60 focus:border-solid focus:border-transparent",
              "focus:outline-none focus:ring-2 focus:ring-accent",
              isTooLong && "border-error focus:ring-error",
            )}
          />

          {isExpanded && (
            <ul
              ref={reveal}
              id={`${baseId}-list`}
              role="listbox"
              aria-label="Tags to add"
              // A click must not take the focus out of the field, which would close the list first.
              onMouseDown={(event) => event.preventDefault()}
              className={cn(
                "tag-list absolute left-0 top-full z-50 mt-2 max-h-72 w-64 overflow-y-auto overscroll-contain",
                "rounded-xl border border-divider bg-surface p-1.5 shadow-2xl",
                // Clear of the bar at the bottom of a phone
                "scroll-mb-28 md:scroll-mb-4",
              )}
            >
              {options.map((option, index) => (
                <li
                  key={tagKey(option.name)}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  data-tag-color={option.color}
                  onClick={() => add(option.name)}
                  onPointerMove={() => setActiveKey(tagKey(option.name))}
                  className={cn(
                    "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm",
                    index === activeIndex ? "bg-accent/15 text-ink" : "text-ink-soft",
                  )}
                >
                  {index === 0 && isNew ? (
                    <Plus className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : (
                    <span className="tag-dot mx-px h-3 w-3" />
                  )}
                  <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
                    {index === 0 && isNew ? `Add “${option.name}”` : option.name}
                  </span>
                  {option.uses > 0 && (
                    <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                      {option.uses}
                      <span className="sr-only">{option.uses === 1 ? " title" : " titles"}</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {colored && (
        <div
          id={`${baseId}-colors`}
          role="group"
          aria-label={`Colour of ${colored.name}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") closeColors();
            else moveFocus(event);
          }}
          className="tag-colors flex flex-wrap items-center gap-1"
        >
          <span dir="auto" className="mr-1 max-w-full truncate text-xs text-ink-muted">
            Colour of {colored.name}
          </span>
          {[null, ...TAG_COLORS].map((color) => {
            const isCurrent = color === colored.color;
            return (
              <button
                key={color ?? "none"}
                type="button"
                data-tag-color={color}
                aria-label={color ? COLOR_NAMES[color] : "No colour"}
                aria-pressed={isCurrent}
                title={color ? COLOR_NAMES[color] : "No colour"}
                autoFocus={isCurrent}
                onClick={() => pickColor(colored, color)}
                className="tag-button h-9 w-9 rounded-full"
              >
                <span className="tag-dot flex h-6 w-6 items-center justify-center">
                  {isCurrent && (
                    <Check
                      className={cn("h-3.5 w-3.5", color ? "text-canvas" : "text-ink")}
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <p
        id={`${baseId}-hint`}
        role="status"
        className={cn(hint ? "text-xs" : "sr-only", isTooLong ? "text-error" : "text-ink-muted")}
      >
        {hint || message}
      </p>
    </div>
  );
}
