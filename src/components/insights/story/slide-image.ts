import artworkLoader from "@/lib/images/loader";
import { tellSlide } from "@/lib/insights/describe";
import type { Review, Slide } from "@/lib/insights/review";
import { drawSlide, HEIGHT, postersOf, WIDTH, type Ink } from "./draw-slide";

/** After this, the image is made without a poster that has not come. */
const PATIENCE_MS = 8000;

/**
 * A poster that may be drawn. The one on the page may not: the browser got it without asking TMDB
 * for permission, and would give us that copy again. With another address, it asks.
 */
async function loadPoster(posterUrl: string): Promise<HTMLImageElement | null> {
  const address = new URL(artworkLoader({ src: posterUrl, width: 500 }), window.location.href);
  address.searchParams.set("save", "1");
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = address.href;
  const isThere = await Promise.race([
    image.decode().then(
      () => true,
      () => false,
    ),
    new Promise<false>((resolve) => setTimeout(resolve, PATIENCE_MS, false)),
  ]);
  return isThere ? image : null;
}

/** The colours and the font that an element of the page has */
function readInk(element: Element): Ink {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    family: style.fontFamily,
    primary: read("--text-primary"),
    secondary: read("--text-secondary"),
    muted: read("--text-muted"),
    accent: read("--accent"),
    badge: read("--accent-fill"),
    onBadge: read("--accent-ink"),
    surface: read("--surface-1"),
    film: read("--viz-movie"),
    episode: read("--viz-tv"),
  };
}

/** Makes a PNG of a slide here, in the browser. Nothing is sent to anybody. */
export async function makeSlideImage(slide: Slide, review: Review, like: Element): Promise<File> {
  const ink = readInk(like);
  const { eyebrow, headline, detail } = tellSlide(slide, review);
  const addresses = postersOf(slide);
  const [posters] = await Promise.all([
    Promise.all(addresses.map(loadPoster)),
    // The words decide which parts of the font are needed.
    ...[500, 600].map((weight) =>
      document.fonts.load(`${weight} 40px ${ink.family}`, `${eyebrow}${headline}${detail}0`),
    ),
  ]);
  const pictures = new Map(
    addresses.flatMap((address, index) => {
      const poster = posters[index];
      return poster ? [[address, poster] as const] : [];
    }),
  );

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw");
  drawSlide(context, slide, review, { ink, pictures });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The image is empty");
  return new File([blob], `akshelf-${review.year}-${slide.kind}.png`, { type: blob.type });
}
