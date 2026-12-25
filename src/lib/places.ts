/** The five parts of the site, each held by something in the picture. */
export type PlaceId = "log" | "portfolio" | "shelf" | "writing" | "contact";

export type Place = { id: PlaceId; name: string; href: string };

/** The key printed under the picture. */
export const places: Place[] = [
  { id: "log", name: "Log", href: "/log" },
  { id: "portfolio", name: "Portfolio", href: "/investments" },
  { id: "shelf", name: "Shelf", href: "/films" },
  { id: "writing", name: "Writing", href: "/articles" },
  { id: "contact", name: "Contact", href: "/contact" },
];

export const place = (id: PlaceId) => places.find((p) => p.id === id)!;
