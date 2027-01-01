/** For comparing what is typed with what is written: "cafe" finds "Café". */
export const foldText = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/ς/g, "σ");

/** A place in a longer text, on one line, with what was looked for in the middle. */
export interface Excerpt {
  before: string;
  match: string;
  after: string;
}

// Little before the match, so that it is still visible where the line is cut off on a phone
const BEFORE = 18;
const AFTER = 120;

const onOneLine = (text: string) => text.normalize("NFC").replace(/\s+/g, " ");

/** The first place where the text contains the query, or null. */
export function findExcerpt(text: string, query: string): Excerpt | null {
  const needle = foldText(onOneLine(query.trim()));
  const line = onOneLine(text.trim());
  const first = needle === "" ? -1 : foldText(line).indexOf(needle);
  if (first < 0) return null;

  // Folding can make a character longer or shorter, so count up to the place in the line itself.
  let start = -1;
  let end = line.length;
  let position = 0;
  let folded = 0;
  for (const character of line) {
    const length = character < "\x80" ? 1 : foldText(character).length;
    if (length > 0 && folded >= first + needle.length) {
      end = position;
      break;
    }
    if (start < 0 && folded + length > first) start = position;
    folded += length;
    position += character.length;
  }

  let before = line.slice(0, start);
  if (before.length > BEFORE) {
    const words = before.slice(-BEFORE).replace(/^\p{Surrogate}/u, "");
    before = `…${words.replace(/^\S*\s(?=.)/, "")}`;
  }
  let after = line.slice(end);
  if (after.length > AFTER) {
    const words = after.slice(0, AFTER).replace(/\p{Surrogate}$/u, "");
    after = `${words.replace(/(?<=.)\s\S*$/, "")}…`;
  }
  return { before, match: line.slice(start, end), after };
}
