import { companyCount } from "./portfolio";

/** The five parts of the site, each held by something in the picture. */
export type PlaceId = "log" | "portfolio" | "shelf" | "writing" | "contact";

export type Place = { id: PlaceId; name: string; href: string; key: string };

/** The key printed under the picture. */
export const places: Place[] = [
  { id: "log", name: "Log", href: "/log", key: "What I've been making" },
  {
    id: "portfolio",
    name: "Portfolio",
    href: "/investments",
    key: `The ${companyCount} I've backed`,
  },
  { id: "shelf", name: "Shelf", href: "/films", key: "Films, games and books" },
  {
    id: "writing",
    name: "Writing",
    href: "/articles",
    key: "Essays on crypto",
  },
  { id: "contact", name: "Contact", href: "/contact", key: "Say hello" },
];

export const place = (id: PlaceId) => places.find((p) => p.id === id)!;
