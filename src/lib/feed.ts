// No imports here: the tests load this file straight into Node.

export type FeedEntry = {
  /** From the site's root, such as `/log/first-version-of-this-site`. */
  path: string;
  title: string;
  summary: string;
  /** ISO day in Singapore. */
  day: string;
};

export type Feed = {
  title: string;
  /** One line on what the feed carries. */
  subtitle: string;
  /** The site's address, without a slash at the end. */
  site: string;
  /** Where the feed itself is served. */
  path: string;
  author: string;
  entries: FeedEntry[];
};

export const FEED_PATH = "/feed.xml";
export const FEED_TYPE = "application/atom+xml";

const NO_ENTRIES_DAY = "1970-01-01";

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The log records days, so every entry is stamped at the start of its day in Singapore.
const stamp = (day: string) => `${day}T00:00:00+08:00`;

/** The site as an Atom feed, newest entry first, for feed readers. */
export function atomFeed(feed: Feed) {
  const entries = [...feed.entries].sort((a, b) => b.day.localeCompare(a.day));
  const updated = entries[0]?.day ?? NO_ENTRIES_DAY;
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `<title>${escapeXml(feed.title)}</title>`,
    `<subtitle>${escapeXml(feed.subtitle)}</subtitle>`,
    `<id>${escapeXml(feed.site)}/</id>`,
    `<updated>${stamp(updated)}</updated>`,
    `<link href="${escapeXml(feed.site)}/"/>`,
    `<link rel="self" type="${FEED_TYPE}" href="${escapeXml(feed.site + feed.path)}"/>`,
    `<author><name>${escapeXml(feed.author)}</name></author>`,
  ];
  for (const entry of entries) {
    const url = escapeXml(`${feed.site}${entry.path}`);
    lines.push(
      "<entry>",
      `<title>${escapeXml(entry.title)}</title>`,
      `<link href="${url}"/>`,
      `<id>${url}</id>`,
      `<updated>${stamp(entry.day)}</updated>`,
      `<summary>${escapeXml(entry.summary)}</summary>`,
      "</entry>",
    );
  }
  lines.push("</feed>", "");
  return lines.join("\n");
}
