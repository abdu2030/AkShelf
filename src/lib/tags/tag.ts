import { foldText } from "@/lib/utils/excerpt";

export const TAG_LIMIT = 40;

export const TAG_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const toTagColor = (color: string | null): TagColor | null =>
  TAG_COLORS.find((known) => known === color) ?? null;

/** A tag that is in use, as the page of a title needs it. */
export interface ShelfTag {
  name: string;
  /** Belongs to the tag, so it is the same on every title. */
  color: TagColor | null;
  /** On how many titles it is. */
  uses: number;
  isOnTitle: boolean;
}

/** A tag that is in use, as the library needs it. */
export interface LibraryTag extends Pick<ShelfTag, "name" | "color"> {
  /** Ids of the cards in the library that have it. */
  itemIds: string[];
}

export type TagChange =
  | { type: "add"; name: string }
  | { type: "remove"; name: string }
  | { type: "color"; name: string; color: TagColor | null };

const BROKEN = /[\p{Cc}\p{Surrogate}]/gu;
/** Characters without a shape, which would make two tags look the same. Emoji need U+200D. */
const INVISIBLE = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** The form in which a name is stored, or an empty text if nothing of it can be seen. */
export function toTagName(text: string): string {
  const name = text
    .replace(INVISIBLE, "")
    .replace(BROKEN, " ")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
  return VISIBLE.test(name) ? name : "";
}

/** "Cosy" and "cosy" are the same tag. The database has the last word on this. */
export const tagKey = (name: string) => name.toLowerCase();

const collator = new Intl.Collator("en", { numeric: true });
export const sortTags = <T extends { name: string }>(tags: T[]) =>
  tags.toSorted((a, b) => collator.compare(a.name, b.name));

/** What a change makes of the tags, to show it before the server has answered. */
export function applyTagChange(tags: ShelfTag[], change: TagChange): ShelfTag[] {
  const key = tagKey(change.name);
  const tag = tags.find(({ name }) => tagKey(name) === key);
  const replaceWith = (next: Partial<ShelfTag>) =>
    tags.map((other) => (other === tag ? { ...other, ...next } : other));

  switch (change.type) {
    case "add":
      if (!tag) {
        return sortTags([...tags, { name: change.name, color: null, uses: 1, isOnTitle: true }]);
      }
      return tag.isOnTitle ? tags : replaceWith({ isOnTitle: true, uses: tag.uses + 1 });
    case "remove":
      return tag?.isOnTitle ? replaceWith({ isOnTitle: false, uses: tag.uses - 1 }) : tags;
    case "color":
      return replaceWith({ color: change.color });
  }
}

/** The tags whose name contains a text: those that start with it first, then the most used ones. */
export function findTags<T extends { name: string; uses: number }>(tags: T[], text: string): T[] {
  const needle = foldText(toTagName(text));
  const rank = ({ name }: T) => {
    const position = foldText(name).indexOf(needle);
    if (position <= 0) return position;
    return foldText(name).includes(` ${needle}`) ? 1 : 2;
  };
  return tags
    .map((tag) => ({ tag, rank: rank(tag) }))
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank || b.tag.uses - a.tag.uses)
    .map(({ tag }) => tag);
}

/**
 * Tags to offer for a text. Without one, the most used ones.
 * Leaves out the tags of this title, and the one that was typed in full.
 */
export function suggestTags(tags: ShelfTag[], text: string, limit = 8): ShelfTag[] {
  const typed = tagKey(toTagName(text));
  const offered = tags.filter(
    (tag) => !tag.isOnTitle && tag.uses > 0 && tagKey(tag.name) !== typed,
  );
  return findTags(offered, text).slice(0, limit);
}
