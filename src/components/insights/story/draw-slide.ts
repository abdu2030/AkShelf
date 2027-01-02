import mark from "@/lib/brand/mark.json";
import { nameDayOfYear, shareOf, tellSlide } from "@/lib/insights/describe";
import type { Review, Slide, StoryTitle } from "@/lib/insights/review";
import { formatNumber, formatRating, formatShortNumber, plural } from "@/lib/utils/format";
import { factsOf, marksOf } from "./contents";
import { MOODS } from "./moods";

/** As high as a phone, which is what stories are made for. Every screen saves the same image. */
export const WIDTH = 1080;
export const HEIGHT = 1920;
const EDGE = 84;
const INNER = WIDTH - 2 * EDGE;
/** The words and the picture stay between these. The name of the app is below. */
const TOP = 120;
const BOTTOM = HEIGHT - 190;
const GAP = 52;

/** The colours and the font of the page */
export interface Ink {
  family: string;
  primary: string;
  secondary: string;
  muted: string;
  accent: string;
  badge: string;
  onBadge: string;
  surface: string;
  film: string;
  episode: string;
}

export type Pictures = ReadonlyMap<string, HTMLImageElement>;

/** Everything on a slide is a block. They are stacked, and the stack is centred. */
interface Block {
  height: number;
  draw: (top: number) => void;
}

interface Style {
  size: number;
  weight?: number;
  colour: string;
  /** In parts of the size */
  spacing?: number;
  lineHeight?: number;
  width?: number;
  /** The text gets smaller, down to 60%, and then it is cut. */
  maxLines?: number;
}

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);

class Drawing {
  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly ink: Ink,
    private readonly pictures: Pictures,
  ) {}

  slide(slide: Slide, review: Review) {
    const { context } = this;
    context.textBaseline = "alphabetic";
    context.fillStyle = "#07090c";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    this.lights(MOODS[slide.kind]);
    if (slide.kind === "opening" || slide.kind === "closing") this.posters(slide.posters);
    if (slide.kind === "time") this.reel();

    const blocks = [...this.words(slide, review), ...this.picture(slide)];
    const height = blocks.reduce((sum, block) => sum + block.height, GAP * (blocks.length - 1));
    // Long titles can need more than there is. Then everything gets a little smaller.
    const scale = Math.min(1, (BOTTOM - TOP) / height);
    context.save();
    context.translate(WIDTH / 2, (TOP + BOTTOM) / 2);
    context.scale(scale, scale);
    context.translate(-WIDTH / 2, -height / 2);
    let top = 0;
    for (const block of blocks) {
      block.draw(top);
      top += block.height + GAP;
    }
    context.restore();
    this.signature();
  }

  // ---------------------------------------------------------------- Behind the words

  private lights([top, bottom]: [string, string]) {
    const { context } = this;
    for (const [colour, x, y] of [
      [top, WIDTH * 0.92, HEIGHT * 0.02],
      [bottom, WIDTH * 0.06, HEIGHT],
    ] as const) {
      const light = context.createRadialGradient(x, y, 0, x, y, HEIGHT * 0.56);
      light.addColorStop(0, colour);
      light.addColorStop(1, `${colour}00`);
      context.globalAlpha = 0.7;
      context.fillStyle = light;
      context.fillRect(0, 0, WIDTH, HEIGHT);
    }
    context.globalAlpha = 1;
  }

  /** A wall of many posters, or a few that are as high as the image */
  private posters(all: StoryTitle[]) {
    const shown = all.flatMap(({ posterUrl }) => this.pictures.get(posterUrl ?? "") ?? []);
    if (shown.length === 0) return;
    const { context } = this;
    const isWall = shown.length > 5;
    const columns = isWall ? 5 : shown.length;
    const gap = 26;
    const width = (WIDTH * 1.36 - gap * (columns - 1)) / columns;
    const height = isWall ? width * 1.5 : HEIGHT * 1.24;
    const rows = isWall ? Math.ceil((HEIGHT * 1.4) / (height + gap)) : 1;
    context.save();
    context.globalAlpha = 0.68;
    context.translate(WIDTH / 2, HEIGHT / 2);
    context.rotate(((isWall ? -11 : -6) * Math.PI) / 180);
    for (const column of upTo(columns)) {
      for (const row of upTo(rows)) {
        const x = (column - columns / 2) * (width + gap) + gap / 2;
        // Every other column is lower, as on the page where they move
        const shift = isWall && column % 2 ? height / 2 : 0;
        const y = (row - rows / 2) * (height + gap) + shift;
        this.cover(shown[(column * rows + row) % shown.length], x, y, width, height, 24);
      }
    }
    context.restore();
    const shade = context.createRadialGradient(
      WIDTH / 2,
      HEIGHT * 0.48,
      0,
      WIDTH / 2,
      HEIGHT * 0.48,
      HEIGHT * 0.62,
    );
    shade.addColorStop(0, "#07090cd1");
    shade.addColorStop(0.55, "#07090cb3");
    shade.addColorStop(1, "#07090c26");
    context.fillStyle = shade;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    // Below, where the name of the app is
    const floor = context.createLinearGradient(0, HEIGHT - 420, 0, HEIGHT);
    floor.addColorStop(0, "#07090c00");
    floor.addColorStop(1, "#07090ce6");
    context.fillStyle = floor;
    context.fillRect(0, HEIGHT - 420, WIDTH, 420);
  }

  private reel() {
    const { context, ink } = this;
    const radius = WIDTH * 0.56;
    context.save();
    context.translate(WIDTH / 2, (TOP + BOTTOM) / 2);
    context.globalAlpha = 0.1;
    context.strokeStyle = ink.accent;
    context.lineWidth = radius * 0.06;
    this.ring(0, 0, radius * 0.94);
    this.ring(0, 0, radius * 0.11);
    for (const hole of upTo(5)) {
      const angle = (hole * 72 * Math.PI) / 180;
      this.ring(Math.sin(angle) * radius * 0.53, -Math.cos(angle) * radius * 0.53, radius * 0.25);
    }
    context.restore();
  }

  private ring(x: number, y: number, radius: number) {
    this.context.beginPath();
    this.context.arc(x, y, radius, 0, Math.PI * 2);
    this.context.stroke();
  }

  private signature() {
    const { context, ink } = this;
    const size = 60;
    const gap = 18;
    context.font = "400 50px Georgia, serif";
    this.space(-0.05, 50);
    const left = (WIDTH - size - gap - context.measureText("AkShelf").width) / 2;
    const top = HEIGHT - 84 - size;
    context.fillStyle = ink.primary;
    context.textAlign = "left";
    context.fillText("AkShelf", left + size + gap, top + 47);
    context.save();
    context.translate(left, top);
    context.scale(size / 48, size / 48);
    this.box(0, 0, 48, 48, 12, mark.background);
    context.fillStyle = mark.accent;
    context.fill(new Path2D(mark.monogram), "evenodd");
    context.fillStyle = mark.shelf;
    context.fill(new Path2D(mark.shelfPath));
    context.restore();
  }

  // ---------------------------------------------------------------- Words

  private words(slide: Slide, review: Review): Block[] {
    const { ink } = this;
    const { eyebrow, headline, detail } = tellSlide(slide, review);
    // The image is alone, without the slides before it, so it has to name the year.
    const hasYear = slide.kind === "opening" || slide.kind === "closing";
    return [
      this.text((hasYear ? eyebrow : `${review.year} · ${eyebrow}`).toUpperCase(), {
        size: 34,
        weight: 600,
        colour: ink.accent,
        spacing: 0.14,
        maxLines: 1,
      }),
      ...this.headline(slide, review.year, headline),
      ...(detail ? [this.text(detail, { size: 46, colour: ink.secondary, lineHeight: 1.45 })] : []),
    ];
  }

  private headline(slide: Slide, year: number, text: string): Block[] {
    switch (slide.kind) {
      case "opening":
        return [this.giant([{ text: String(year) }])];
      case "time": {
        const hours = Math.floor(slide.minutes / 60);
        const rest = slide.minutes % 60;
        const unit =
          hours === 0
            ? "minutes"
            : `${hours === 1 ? "hour" : "hours"}${rest > 0 ? ` and ${plural(rest, "minute")}` : ""}`;
        return [this.giant([{ text: formatNumber(hours || rest), unit }])];
      }
      case "counts": {
        const { films, episodes } = slide;
        return [
          this.giant([
            ...(films > 0
              ? [
                  {
                    text: formatNumber(films),
                    unit: films === 1 ? "film" : "films",
                    mark: "film" as const,
                  },
                ]
              : []),
            ...(episodes > 0
              ? [
                  {
                    text: formatNumber(episodes),
                    unit: episodes === 1 ? "episode" : "episodes",
                    mark: "episode" as const,
                  },
                ]
              : []),
          ]),
        ];
      }
      case "streak":
        return [this.giant([{ text: formatNumber(slide.days), unit: "days in a row" }])];
      default:
        return [
          this.text(text, {
            size: 112,
            weight: 600,
            colour: this.ink.primary,
            spacing: -0.035,
            lineHeight: 1.06,
            maxLines: 4,
          }),
        ];
    }
  }

  private space(spacing: number, size: number) {
    // Some browsers do not know it. Then the letters are a little further apart.
    if ("letterSpacing" in this.context) this.context.letterSpacing = `${spacing * size}px`;
  }

  private font({ size, weight = 500, spacing = 0 }: Pick<Style, "size" | "weight" | "spacing">) {
    this.context.font = `${weight} ${size}px ${this.ink.family}`;
    this.space(spacing, size);
  }

  /** Breaks at spaces, and in the middle of a word only if that is wider than a line */
  private wrap(text: string, width: number): string[] {
    const isTooWide = (line: string) => this.context.measureText(line).width > width;
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (!isTooWide(longer)) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const letter of word) {
        if (line && isTooWide(line + letter)) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    return [...lines, line];
  }

  /** Sets the font, and returns the lines and the size in which they fit */
  private fit(text: string, style: Style) {
    const { width = INNER, maxLines = Infinity } = style;
    let { size } = style;
    this.font({ ...style, size });
    let lines = this.wrap(text, width);
    while (lines.length > maxLines && size > style.size * 0.6) {
      size -= 2;
      this.font({ ...style, size });
      lines = this.wrap(text, width);
    }
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      let last = lines[maxLines - 1];
      while (last && this.context.measureText(`${last}…`).width > width) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
    // Lines of about the same length, instead of a last one with a single word
    for (let narrower = width - 24; lines.length > 1 && narrower > width / 2; narrower -= 24) {
      const balanced = this.wrap(text, narrower);
      if (balanced.length > lines.length || lines.at(-1)!.endsWith("…")) break;
      lines = balanced;
    }
    return { size, lines };
  }

  /** Centred, if nothing else is said */
  private text(text: string, style: Style, x = WIDTH / 2): Block {
    const { lines, size } = this.fit(text, style);
    const line = size * (style.lineHeight ?? 1.25);
    return {
      height: line * lines.length,
      draw: (top) => {
        const { context } = this;
        this.font({ ...style, size });
        context.fillStyle = style.colour;
        context.textAlign = "center";
        lines.forEach((words, index) =>
          context.fillText(words, x, top + line * (index + 0.5) + size * 0.36),
        );
      },
    };
  }

  /** On one line, from the left or up to the right */
  private label(text: string, x: number, baseline: number, style: Style, align: CanvasTextAlign) {
    const { lines, size } = this.fit(text, { ...style, maxLines: 1 });
    this.font({ ...style, size });
    this.context.fillStyle = style.colour;
    this.context.textAlign = align;
    this.context.fillText(lines[0], x, baseline);
  }

  /** One or two numbers as large as the width allows, each above its unit */
  private giant(numbers: { text: string; unit?: string; mark?: "film" | "episode" }[]): Block {
    const { context, ink } = this;
    const gap = 110;
    const set = (size: number) => this.font({ size, weight: 600, spacing: -0.055 });
    const unitStyle = { size: 60, weight: 500, spacing: -0.02 };
    set(100);
    const widths = numbers.map(({ text }) => context.measureText(text).width);
    const all = widths.reduce((sum, width) => sum + width, 0);
    const free = INNER - gap * (numbers.length - 1);
    const size = Math.min(numbers.length > 1 ? 300 : 430, (free / all) * 100);
    this.font(unitStyle);
    const columns = numbers.map(({ unit = "", mark }, index) =>
      Math.max((widths[index] * size) / 100, context.measureText(unit).width + (mark ? 60 : 0)),
    );
    const height = size * 0.74;
    const hasUnit = numbers.some(({ unit }) => unit);
    return {
      height: height + (hasUnit ? 110 : 0),
      draw: (top) => {
        let left =
          (WIDTH - columns.reduce((sum, width) => sum + width, gap * (columns.length - 1))) / 2;
        numbers.forEach(({ text, unit, mark }, index) => {
          const middle = left + columns[index] / 2;
          set(size);
          context.fillStyle = ink.primary;
          context.textAlign = "center";
          // The space after the last letter is part of the width
          context.fillText(text, middle - size * 0.027, top + height);
          if (unit) {
            this.font(unitStyle);
            context.fillStyle = ink.secondary;
            const shift = mark ? 28 : 0;
            context.fillText(unit, middle + shift, top + height + 100);
            const start = middle + shift - context.measureText(unit).width / 2;
            if (mark) this.mark(mark, start - (mark === "film" ? 60 : 48), top + height + 64, 30);
          }
          left += columns[index] + gap;
        });
      },
    };
  }

  // ---------------------------------------------------------------- Shapes

  private box(x: number, y: number, w: number, h: number, radius: number, colour: string) {
    const { context } = this;
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fillStyle = colour;
    context.fill();
  }

  private mark(kind: "film" | "episode" | "day", x: number, y: number, size: number) {
    const { ink } = this;
    if (kind === "film") this.box(x, y, size * 1.5, size, size / 5, ink.film);
    else if (kind === "day") this.box(x, y, size, size, size * 0.28, ink.accent);
    else this.box(x, y, size, size, size / 2, ink.episode);
  }

  /** As large as they fit into a part of the image */
  private marks(kinds: ("film" | "episode" | "day")[], largest: number): Block {
    const highest = 560;
    const layOut = (size: number) => {
      const gap = Math.max(6, Math.min(14, size * 0.4));
      const rows: { kind: (typeof kinds)[number]; x: number }[][] = [[]];
      const ends: number[] = [0];
      let x = 0;
      for (const kind of kinds) {
        const width = kind === "film" ? size * 1.5 : size;
        if (x > 0 && x + width > INNER) {
          rows.push([]);
          ends.push(0);
          x = 0;
        }
        rows.at(-1)!.push({ kind, x });
        ends[ends.length - 1] = x + width;
        x += width + gap;
      }
      return { gap, rows, ends, height: rows.length * (size + gap) - gap };
    };
    let size = largest;
    let plan = layOut(size);
    while (plan.height > highest && size > 8) plan = layOut((size -= 2));
    return {
      height: plan.height,
      draw: (top) =>
        plan.rows.forEach((row, index) =>
          row.forEach(({ kind, x }) =>
            this.mark(
              kind,
              (WIDTH - plan.ends[index]) / 2 + x,
              top + index * (size + plan.gap),
              size,
            ),
          ),
        ),
    };
  }

  /** Fills the box and is cut at its edges, like `object-fit: cover` */
  private cover(
    image: HTMLImageElement,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ) {
    const { context } = this;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const [w, h] = [width / scale, height / scale];
    context.save();
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.clip();
    context.drawImage(
      image,
      (image.naturalWidth - w) / 2,
      (image.naturalHeight - h) / 2,
      w,
      h,
      x,
      y,
      width,
      height,
    );
    context.restore();
  }

  /** Centred on the given point, which is also what it turns around. */
  private poster(
    title: StoryTitle,
    {
      x,
      y,
      width,
      turn = 0,
      badge,
    }: Record<"x" | "y" | "width", number> & { turn?: number; badge?: string },
  ) {
    const { context, ink } = this;
    const height = width * 1.5;
    const radius = width * 0.07;
    context.save();
    context.translate(x, y);
    context.rotate((turn * Math.PI) / 180);
    context.save();
    context.shadowColor = "#000000c0";
    context.shadowBlur = 70;
    context.shadowOffsetY = 34;
    this.box(-width / 2, -height / 2, width, height, radius, ink.surface);
    context.restore();
    const image = title.posterUrl ? this.pictures.get(title.posterUrl) : undefined;
    if (image) this.cover(image, -width / 2, -height / 2, width, height, radius);
    else {
      const name = this.text(
        title.title,
        { size: width * 0.11, colour: ink.secondary, width: width * 0.8, maxLines: 6 },
        0,
      );
      name.draw(-name.height / 2);
    }
    context.beginPath();
    context.roundRect(-width / 2, -height / 2, width, height, radius);
    context.strokeStyle = "#ffffff2e";
    context.lineWidth = 2;
    context.stroke();
    if (badge) {
      this.font({ size: 38, weight: 600 });
      const wide = Math.max(108, context.measureText(badge).width + 52);
      this.box(-wide / 2, -height / 2 - 34, wide, 68, 34, ink.badge);
      context.fillStyle = ink.onBadge;
      context.textAlign = "center";
      context.fillText(badge, 0, -height / 2 + 14);
    }
    context.restore();
  }

  // ---------------------------------------------------------------- Pictures

  private picture(slide: Slide): Block[] {
    const { context, ink } = this;
    switch (slide.kind) {
      case "opening":
      case "time":
        return [];
      case "counts": {
        const { marks, unit } = marksOf(slide);
        const size = Math.min(120, Math.max(26, 660 / marks.length));
        return [
          this.marks(marks, size),
          ...(unit > 1
            ? [this.text(`Each mark stands for ${unit}.`, { size: 36, colour: ink.muted })]
            : []),
        ];
      }
      case "streak":
        return [
          this.marks(
            upTo(slide.days).map(() => "day"),
            Math.min(146, Math.max(26, 1130 / slide.days)),
          ),
        ];
      case "cast": {
        const { titles } = slide;
        if (titles.length === 1)
          return [
            {
              height: 840,
              draw: (top) => this.poster(titles[0], { x: WIDTH / 2, y: top + 420, width: 540 }),
            },
          ];
        const gap = 36;
        const width = Math.min(340, (INNER - gap * (titles.length - 1)) / titles.length);
        const left = (WIDTH - width * titles.length - gap * (titles.length - 1)) / 2;
        const columns = titles.map((title, index) => {
          const x = left + index * (width + gap) + width / 2;
          const name = { size: 32, weight: 600, colour: ink.primary, width, maxLines: 3 };
          const when = title.isFilm
            ? nameDayOfYear(title.firstDay)
            : plural(title.viewings, "episode");
          return {
            title,
            x,
            name: this.text(title.title, name, x),
            when: this.text(when, { size: 30, colour: ink.secondary, width, maxLines: 2 }, x),
          };
        });
        const height = width * 1.5;
        return [
          {
            height:
              height + 32 + Math.max(...columns.map((c) => c.name.height + c.when.height + 8)),
            draw: (top) =>
              columns.forEach(({ title, x, name, when }) => {
                this.poster(title, { x, y: top + height / 2, width });
                name.draw(top + height + 32);
                when.draw(top + height + 40 + name.height);
              }),
          },
        ];
      }
      case "edges": {
        const { first, last } = slide;
        return [
          {
            height: 690,
            draw: (top) => {
              const y = top + 330;
              if (!last) return this.poster(first, { x: WIDTH / 2, y, width: 420, turn: -3 });
              this.poster(first, { x: WIDTH / 2 - 215, y: y - 20, width: 390, turn: -5 });
              this.poster(last, { x: WIDTH / 2 + 215, y: y + 40, width: 390, turn: 6 });
            },
          },
        ];
      }
      case "months": {
        const plot = 460;
        const step = INNER / slide.months.length;
        const highest = slide.best.films + slide.best.episodes;
        return [
          {
            height: plot + 130,
            draw: (top) => {
              const ground = top + 60 + plot;
              this.box(EDGE, ground, INNER, 2, 0, "#ffffff3d");
              slide.months.forEach(({ month, films, episodes }, index) => {
                const count = films + episodes;
                const middle = EDGE + step * (index + 0.5);
                const isBest = month === slide.best.month;
                const height = Math.max(6, (count / highest) * plot);
                const style = { size: 30, weight: 600, colour: ink.primary, width: step };
                if (count > 0) {
                  const colour = isBest ? ink.accent : ink.muted;
                  context.beginPath();
                  context.roundRect(middle - 24, ground - height, 48, height, [10, 10, 0, 0]);
                  context.fillStyle = colour;
                  context.fill();
                  this.label(
                    formatShortNumber(count),
                    middle,
                    ground - height - 16,
                    style,
                    "center",
                  );
                }
                const name = monthLetter.format(new Date(month));
                const colour = isBest ? ink.accent : ink.muted;
                this.label(name, middle, ground + 50, { ...style, colour }, "center");
              });
            },
          },
        ];
      }
      case "series": {
        const row = 92;
        const name = {
          size: 42,
          weight: 600,
          colour: ink.primary,
          width: INNER - 330,
          maxLines: 1,
        };
        // All as small as the longest one needs
        name.size = Math.min(...slide.series.map(({ title }) => this.fit(title, name).size));
        return [
          {
            height: 520,
            draw: (top) =>
              this.poster(slide.series[0], { x: WIDTH / 2, y: top + 250, width: 320, turn: -3 }),
          },
          {
            height: row * slide.series.length,
            draw: (top) =>
              slide.series.forEach(({ title, episodes }, index) => {
                const baseline = top + row * index + 60;
                const quiet = { size: 34, colour: ink.secondary };
                const count = plural(episodes, "episode");
                this.label(String(index + 1), EDGE, baseline, quiet, "left");
                this.label(count, WIDTH - EDGE, baseline, { ...quiet, width: 260 }, "right");
                this.label(title, EDGE + 60, baseline, name, "left");
                this.box(EDGE, top + row * (index + 1) - 2, INNER, 2, 0, "#ffffff24");
              }),
          },
        ];
      }
      case "genres":
        // The first one is in the headline
        return slide.genres.slice(1).map(({ name, titles }) => {
          const style = {
            size: 50 + (titles / slide.genres[0].titles) * 84,
            weight: 600,
            spacing: -0.03,
            colour: ink.primary,
            width: INNER - 180,
            maxLines: 1,
          };
          const { lines, size } = this.fit(name, style);
          const width = context.measureText(lines[0]).width;
          const share = shareOf(titles, slide.titles);
          return {
            height: size * 0.72,
            draw: (top) => {
              const baseline = top + size * 0.72;
              this.font({ size: 42, weight: 500 });
              const left = (WIDTH - width - 24 - context.measureText(share).width) / 2;
              this.label(name, left, baseline, style, "left");
              const quiet = { size: 42, colour: ink.secondary };
              this.label(share, left + width + 24, baseline, quiet, "left");
            },
          };
        });
      case "ratings": {
        const { best } = slide;
        const width = best.length > 3 ? 270 : best.length > 1 ? 330 : 460;
        const step = Math.min(width * 0.76, (INNER - width) / Math.max(1, best.length - 1));
        const middle = (best.length - 1) / 2;
        const drop = middle * middle * 20;
        return [
          {
            height: width * 1.5 + 60 + drop,
            draw: (top) =>
              // The best one lies on top
              [...best.entries()].reverse().forEach(([index, title]) => {
                const turn = index - middle;
                this.poster(title, {
                  x: WIDTH / 2 + turn * step,
                  y: top + 50 + width * 0.75 + turn * turn * 20,
                  width,
                  turn: turn * 7,
                  badge: formatRating(title.rating).replace("/10", ""),
                });
              }),
          },
        ];
      }
      case "closing": {
        const facts = factsOf(slide);
        const gap = 24;
        const half = (INNER - gap) / 2;
        const high = 146;
        const rows = Math.ceil(facts.length / 2);
        return [
          {
            height: rows * (high + gap) - gap,
            draw: (top) =>
              facts.forEach(([name, value], index) => {
                // The last one is as wide as two if it is alone
                const isAlone = index % 2 === 0 && index === facts.length - 1;
                const width = isAlone ? INNER : half;
                const x = EDGE + (index % 2) * (half + gap);
                const y = top + Math.floor(index / 2) * (high + gap);
                this.box(x, y, width, high, 30, "#0b0e12c7");
                context.strokeStyle = "#ffffff24";
                context.lineWidth = 2;
                context.stroke();
                const inside = width - 72;
                const quiet = { size: 32, colour: ink.muted, width: inside };
                this.label(name, x + 36, y + 56, quiet, "left");
                const strong = { size: 48, weight: 600, colour: ink.primary, width: inside };
                this.label(value, x + 36, y + 112, strong, "left");
              }),
          },
        ];
      }
    }
  }
}

const monthLetter = new Intl.DateTimeFormat("en-US", { month: "narrow", timeZone: "UTC" });

/** The titles whose posters a slide shows, each once */
export function postersOf(slide: Slide): string[] {
  const titles = (): StoryTitle[] => {
    switch (slide.kind) {
      case "opening":
      case "closing":
        return slide.posters;
      case "cast":
        return slide.titles;
      case "edges":
        return slide.last ? [slide.first, slide.last] : [slide.first];
      case "series":
        return slide.series.slice(0, 1);
      case "ratings":
        return slide.best;
      default:
        return [];
    }
  };
  return [...new Set(titles().flatMap(({ posterUrl }) => posterUrl ?? []))];
}

/** Draws a slide of the Year in Review with the words that it has on the page. */
export function drawSlide(
  context: CanvasRenderingContext2D,
  slide: Slide,
  review: Review,
  { ink, pictures }: { ink: Ink; pictures: Pictures },
) {
  new Drawing(context, ink, pictures).slide(slide, review);
}
