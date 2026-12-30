import React from "react";

/**
 * Abstract "posters" drawn with gradients, so the public sign-in page shows no real titles and
 * downloads no images.
 */
const cards = [
  { label: "Film", background: "linear-gradient(160deg, #2c4a47, #101c1f)", shape: "sun" },
  { label: "Series", background: "linear-gradient(200deg, #b77549, #4b2418)", shape: "arc" },
  { label: "Anime", background: "linear-gradient(150deg, #d8c7a4, #8f7a55)", shape: "bars" },
  { label: "Film", background: "linear-gradient(190deg, #54406f, #1c1530)", shape: "arc" },
  { label: "Series", background: "linear-gradient(170deg, #1f4d6b, #0c1a26)", shape: "bars" },
  { label: "Anime", background: "linear-gradient(210deg, #a8435f, #381222)", shape: "sun" },
  { label: "Film", background: "linear-gradient(160deg, #dfa16f, #7c4327)", shape: "bars" },
  { label: "Series", background: "linear-gradient(200deg, #3a5e46, #111e17)", shape: "sun" },
] as const;

type Card = (typeof cards)[number];

const shapes: Record<Card["shape"], React.ReactNode> = {
  sun: <circle cx="50" cy="62" r="26" />,
  arc: <path d="M8 96a42 42 0 0 1 84 0M22 96a28 28 0 0 1 56 0M36 96a14 14 0 0 1 28 0" />,
  bars: <path d="M18 100V52M34 100V34M50 100V62M66 100V26M82 100V46" />,
};

/** Each column starts at a different card so equal cards never line up. */
const columnOffsets = [0, 3, 6, 1];

export function LoginWall() {
  return (
    <div className="login-wall" aria-hidden="true">
      {columnOffsets.map((offset) => {
        const run = cards.map((_, index) => cards[(index + offset) % cards.length]);
        return (
          <div key={offset} className="login-wall-column">
            {[...run, ...run].map((card, index) => (
              <div key={index} className="login-wall-card" style={{ background: card.background }}>
                <svg
                  viewBox="0 0 100 130"
                  className="absolute inset-0 h-full w-full opacity-45"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  {shapes[card.shape]}
                </svg>
                <span className="relative text-[11px] font-medium">{card.label}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
