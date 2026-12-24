import type { PlaceId } from "./places";

/** What the picture shows for a page's address. No imports that run: the tests load this file straight into Node. */
export type Spot = { at: "home" } | { at: PlaceId } | { at: "entry"; slug: string };

const FIRST_SEGMENT: Record<string, PlaceId> = {
  log: "log",
  investments: "portfolio",
  films: "shelf",
  games: "shelf",
  books: "shelf",
  articles: "writing",
  contact: "contact",
};

export function spotFor(pathname: string): Spot {
  const [first = "", second] = pathname.split("/").filter(Boolean);
  if (first === "log" && second) {
    return { at: "entry", slug: second };
  }
  return { at: FIRST_SEGMENT[first] ?? "home" };
}

/** The section of the key a page belongs to, or null on the front page. */
export function placeOf(spot: Spot): PlaceId | null {
  if (spot.at === "home") {
    return null;
  }
  return spot.at === "entry" ? "log" : spot.at;
}

// The last version of the site kept its sections on the front page, as /#log and so on.
const OLD_ANCHORS: Record<string, string> = {
  log: "/log",
  portfolio: "/investments",
  shelf: "/films",
  writing: "/articles",
  contact: "/contact",
};

export const oldAnchor = (hash: string): string | null => OLD_ANCHORS[hash.replace(/^#/, "")] ?? null;
