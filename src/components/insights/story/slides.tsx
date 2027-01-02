import React from "react";
import Link from "next/link";
import { Columns, shortMonth, withVars } from "@/components/insights/charts";
import { FilmReel } from "@/components/insights/film-reel";
import { RollingNumber } from "@/components/motion/rolling-number";
import { ArchiveImage } from "@/components/ui/archive-image";
import { buttonVariants } from "@/components/ui/button";
import { shareOf, tellSlide } from "@/lib/insights/describe";
import type { Review, Slide, StoryTitle } from "@/lib/insights/review";
import { formatNumber, formatRating, plural } from "@/lib/utils/format";

type Of<Kind extends Slide["kind"]> = Extract<Slide, { kind: Kind }>;

const columns = [0, 1, 2, 3, 4, 5];

/** The posters of the year behind the text. With a few, every column would be the same. */
function PosterWall({ posters, isFirst }: { posters: StoryTitle[]; isFirst: boolean }) {
  if (posters.length < columns.length) return null;
  const perColumn = Math.min(4, Math.floor(posters.length / 2));
  return (
    <div className="story-wall" aria-hidden="true">
      {columns.map((column) => {
        const run = Array.from(
          { length: perColumn },
          (_, index) => posters[(column * perColumn + index) % posters.length],
        );
        return (
          <div key={column}>
            {[...run, ...run].map(({ title, posterUrl }, index) => (
              <div key={index} className="story-poster">
                <ArchiveImage
                  src={posterUrl}
                  alt={title}
                  sizes="180px"
                  priority={isFirst}
                  decorative
                />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Hidden from a screen reader, because the title is always beside it */
const Poster = ({ title, posterUrl }: StoryTitle) => (
  <div className="story-poster" aria-hidden="true">
    <ArchiveImage src={posterUrl} alt={title} sizes="(min-width: 640px) 260px, 180px" />
  </div>
);

/** A number as large as the screen allows */
const Giant = ({ value }: { value: number | string }) => (
  <RollingNumber
    value={typeof value === "number" ? formatNumber(value) : value}
    className="story-giant"
  />
);

/** More marks than these would be too small to see one. */
const MARKS = 240;
const UNITS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

function Marks({ films, episodes }: { films: number; episodes: number }) {
  const unit = UNITS.find((size) => (films + episodes) / size <= MARKS) ?? UNITS.at(-1)!;
  const marksFor = (count: number) => (count > 0 ? Math.max(1, Math.round(count / unit)) : 0);
  const marks = [
    ...Array<string>(marksFor(films)).fill("film"),
    ...Array<string>(marksFor(episodes)).fill("episode"),
  ];
  return (
    <>
      <div className="story-marks" aria-hidden="true" style={withVars({ "--n": marks.length })}>
        {marks.map((kind, index) => (
          <span key={index} data-kind={kind} style={withVars({ "--i": index })} />
        ))}
      </div>
      {unit > 1 && <p className="text-sm text-ink-muted">Each mark stands for {unit}.</p>}
    </>
  );
}

function Facts({ slide }: { slide: Of<"closing"> }) {
  const facts: [name: string, value: string | number | null | false][] = [
    ["Hours", slide.minutes >= 60 && formatNumber(Math.floor(slide.minutes / 60))],
    ["Films", slide.films && formatNumber(slide.films)],
    ["Episodes", slide.episodes && formatNumber(slide.episodes)],
    ["Longest streak", slide.streak > 1 && plural(slide.streak, "day")],
    ["Genre", slide.genre],
    ["Most watched series", slide.series],
    ["Highest rated", slide.best],
  ];
  return (
    <dl className="story-facts">
      {facts.map(
        ([name, value]) =>
          value && (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Picture({ slide, year }: { slide: Slide; year: number }) {
  switch (slide.kind) {
    case "opening":
    case "time":
      return null;
    case "counts":
      return <Marks films={slide.films} episodes={slide.episodes} />;
    case "edges":
      return (
        <div className="story-pair">
          <Poster {...slide.first} />
          {slide.last && <Poster {...slide.last} />}
        </div>
      );
    case "months":
      return (
        <div className="w-full max-w-xl" aria-hidden="true">
          <Columns
            className="chart-columns-tall"
            color="var(--text-muted)"
            shortName={1}
            items={slide.months.map(({ month, films, episodes, isToCome }) => ({
              name: shortMonth.format(new Date(month)),
              count: films + episodes,
              isToCome,
              isBest: month === slide.best.month,
            }))}
          />
        </div>
      );
    case "series":
      return (
        <div className="story-ranks">
          <Poster {...slide.series[0]} />
          <ol>
            {slide.series.map((series, index) => (
              <li key={series.id} style={withVars({ "--i": index })}>
                <span aria-hidden="true">{index + 1}</span>
                <span className="line-clamp-2">{series.title}</span>
                <span>
                  {formatNumber(series.episodes)}
                  <span className="max-sm:sr-only">
                    {series.episodes === 1 ? " episode" : " episodes"}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      );
    case "genres":
      return (
        <ol className="story-words">
          {/* The first one is in the headline */}
          {slide.genres.slice(1).map(({ name, titles }, index) => (
            <li
              key={name}
              style={withVars({ "--i": index, "--size": titles / slide.genres[0].titles })}
            >
              {name} <span>{shareOf(titles, slide.titles)}</span>
            </li>
          ))}
        </ol>
      );
    case "ratings":
      return (
        <ol className="story-fan" style={withVars({ "--n": slide.best.length })}>
          {slide.best.map((title, index) => (
            <li key={title.id} style={withVars({ "--i": index })}>
              <Poster {...title} />
              <span className="sr-only">{title.title}</span>
              <span className="story-badge">{formatRating(title.rating).replace("/10", "")}</span>
            </li>
          ))}
        </ol>
      );
    case "streak":
      return (
        <div className="story-marks" aria-hidden="true" style={withVars({ "--n": slide.days })}>
          {Array.from({ length: slide.days }, (_, index) => (
            <span key={index} data-kind="day" style={withVars({ "--i": index })} />
          ))}
        </div>
      );
    case "closing":
      return (
        <>
          <Facts slide={slide} />
          <Link
            href={`/insights?year=${year}`}
            replace
            className={buttonVariants({ size: "large", pill: true })}
          >
            See all numbers
          </Link>
        </>
      );
  }
}

/** What is so large that it replaces the headline. It says the same. */
function Headline({ slide, year, text }: { slide: Slide; year: number; text: string }) {
  switch (slide.kind) {
    case "opening":
      return (
        <h1>
          <span className="sr-only">Your </span>
          <Giant value={String(year)} />
        </h1>
      );
    case "time": {
      const hours = Math.floor(slide.minutes / 60);
      const rest = slide.minutes % 60;
      return (
        <h2>
          <span className="sr-only">You watched for </span>
          <Giant value={hours || rest} />
          <span className="story-unit">
            {hours === 0
              ? "minutes"
              : `${hours === 1 ? "hour" : "hours"}${rest > 0 ? ` and ${plural(rest, "minute")}` : ""}`}
          </span>
        </h2>
      );
    }
    case "counts":
      return (
        <h2 className="story-counts">
          {(
            [
              ["film", slide.films],
              ["episode", slide.episodes],
            ] as const
          ).map(
            ([name, count]) =>
              count > 0 && (
                <span key={name} data-kind={name}>
                  <Giant value={count} />
                  <span className="story-unit">{count === 1 ? name : `${name}s`}</span>
                </span>
              ),
          )}
        </h2>
      );
    case "streak":
      return (
        <h2>
          <Giant value={slide.days} />
          <span className="story-unit">days in a row</span>
        </h2>
      );
    default:
      return <h2 className="story-headline">{text}</h2>;
  }
}

/** A slide that can be seen without JavaScript. `data-in` on it plays its entrance. */
export function StorySlide({ slide, review }: { slide: Slide; review: Review }) {
  const { eyebrow, headline, detail } = tellSlide(slide, review);
  const hasPicture = slide.kind !== "opening" && slide.kind !== "time";
  return (
    <>
      <div className="story-back">
        {(slide.kind === "opening" || slide.kind === "closing") && (
          <PosterWall posters={slide.posters} isFirst={slide.kind === "opening"} />
        )}
        {slide.kind === "time" && <FilmReel />}
      </div>
      <div className="story-frame">
        <div className="story-text">
          <p className="story-eyebrow">{eyebrow}</p>
          <Headline slide={slide} year={review.year} text={headline} />
          {detail && <p className="story-detail">{detail}</p>}
        </div>
        {hasPicture && (
          <div className="story-picture">
            <Picture slide={slide} year={review.year} />
          </div>
        )}
      </div>
    </>
  );
}
