import React from "react";
import Link from "next/link";
import { Columns, shortMonth } from "@/components/insights/charts";
import { FilmReel } from "@/components/insights/film-reel";
import { RollingNumber } from "@/components/motion/rolling-number";
import { ArchiveImage } from "@/components/ui/archive-image";
import { buttonVariants } from "@/components/ui/button";
import { nameDayOfYear, shareOf, tellSlide } from "@/lib/insights/describe";
import type { Review, Slide, StoryTitle } from "@/lib/insights/review";
import { formatNumber, formatRating, plural } from "@/lib/utils/format";
import { withVars } from "@/lib/utils/with-vars";
import { factsOf, marksOf } from "./contents";

type Of<Kind extends Slide["kind"]> = Extract<Slide, { kind: Kind }>;

const columns = [0, 1, 2, 3, 4, 5];

/** The posters of the year behind the text. A few are large, because a wall would repeat them. */
function PosterWall({ posters, isFirst }: { posters: StoryTitle[]; isFirst: boolean }) {
  if (posters.length === 0) return null;
  if (posters.length < columns.length)
    return (
      <div className="story-panels" aria-hidden="true">
        {posters.map(({ id, title, posterUrl }) => (
          <div key={id}>
            <ArchiveImage
              src={posterUrl}
              alt={title}
              sizes={`${Math.round(110 / posters.length)}vw`}
              priority={isFirst}
              decorative
            />
          </div>
        ))}
      </div>
    );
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

function Marks({ slide }: { slide: Of<"counts"> }) {
  const { marks, unit } = marksOf(slide);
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
  return (
    <dl className="story-facts">
      {factsOf(slide).map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Picture({ slide, year }: { slide: Slide; year: number }) {
  switch (slide.kind) {
    case "opening":
    case "time":
      return null;
    case "counts":
      return <Marks slide={slide} />;
    case "cast":
      return (
        <ol className="story-cast" style={withVars({ "--n": slide.titles.length })}>
          {slide.titles.map((title, index) => (
            <li key={title.id} style={withVars({ "--i": index })}>
              <Poster {...title} />
              {/* A single one is in the headline */}
              {slide.titles.length > 1 && (
                <>
                  <span className="line-clamp-3">{title.title}</span>
                  <span>
                    {title.isFilm
                      ? nameDayOfYear(title.firstDay)
                      : plural(title.viewings, "episode")}
                  </span>
                </>
              )}
            </li>
          ))}
        </ol>
      );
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
