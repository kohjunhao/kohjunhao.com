import { articles } from "@/lib/articles";
import { atomFeed, FEED_PATH, FEED_TYPE, type FeedEntry } from "@/lib/feed";
import { feedEntries } from "@/lib/log";
import { site } from "@/lib/site";

export const dynamic = "force-static";

const FEED_SUBTITLE = "Every entry in my log and every essay I've written.";

const essays: FeedEntry[] = articles.map((a) => ({
  path: `/articles/${a.slug}`,
  title: a.title,
  summary: a.description,
  day: a.date,
}));

/** The log and the essays, for feed readers. */
export function GET() {
  const xml = atomFeed({
    title: site.name,
    subtitle: FEED_SUBTITLE,
    site: site.origin,
    path: FEED_PATH,
    author: site.name,
    entries: [...feedEntries, ...essays],
  });
  return new Response(xml, { headers: { "Content-Type": `${FEED_TYPE}; charset=utf-8` } });
}
