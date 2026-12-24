import type { RoomContents } from "@/room/room";
import { articles } from "./articles";
import { vesselEntries } from "./log";
import { sectors } from "./portfolio";
import { bookSpines } from "./shelf";
import { site } from "./site";

// The bronze whale on the window sill stands for this entry.
const whale = vesselEntries.find((e) => /hertz whale/.test(e.title));

/** What stands in the room on the front page. */
export const roomContents: RoomContents = {
  name: site.name,
  role: "Analyst at Ouroboros Capital",
  companies: sectors.flatMap(({ sector, companies }) => companies.map((name) => ({ name, sector }))),
  books: bookSpines,
  essays: articles.map((a) => ({ title: a.title, year: a.date.slice(0, 4), href: `/articles/${a.slug}` })),
  whale: whale ? { over: `Log, ${whale.when}`, title: whale.title, href: `/log/${whale.slug}` } : null,
};
