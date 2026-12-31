// How wide artwork is shown, for the browser to pick a file. Phones have up to three pixels per
// point: the values for them are below the real width, because the next larger file takes three
// times as long and looks the same.

export const CARD_POSTER_SIZES =
  "(max-width: 479px) 38vw, (max-width: 767px) 30vw, (max-width: 1279px) 20vw, 16vw";

export const BACKDROP_SIZES = "(max-width: 767px) 60vw, 80vw";
