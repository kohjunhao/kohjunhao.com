import type { Metadata } from "next";
import { FEED_PATH, FEED_TYPE } from "./feed";
import { leadText } from "./lead";
import { site } from "./site";

type Page = {
  title: string;
  description: string;
  path: string;
  publishedTime?: string;
  /** The address of a share card of its own, for a page that has one. */
  card?: string;
};

// Setting openGraph on a page drops the card that app/opengraph-image.tsx gives the whole site.
const CARD_SIZE = { width: 1200, height: 630 };
const SHARE_CARD = "/opengraph-image";
// What the site card shows, as app/opengraph-image.tsx describes it.
const SHARE_CARD_ALT = `${site.name}. ${leadText}`;

/** The one official address of a page, and the feed. */
export const canonicalAt = (path: string): Metadata["alternates"] => ({
  canonical: path,
  types: { [FEED_TYPE]: FEED_PATH },
});

/** What a page tells search engines and link previews about itself. */
export function pageMetadata({ title, description, path, publishedTime, card }: Page): Metadata {
  const shared = { title: `${title} · ${site.name}`, description };
  // A page's own card shows its title; the site card shows the lead.
  const images = [{ url: card ?? SHARE_CARD, ...CARD_SIZE, alt: card ? shared.title : SHARE_CARD_ALT }];
  const about = { ...shared, url: path, siteName: site.name, images };
  return {
    title,
    description,
    // Next replaces `alternates` whole, so the feed has to be named again beside the canonical address.
    alternates: canonicalAt(path),
    openGraph: publishedTime ? { ...about, type: "article", publishedTime } : { ...about, type: "website" },
    twitter: { ...shared, card: "summary_large_image", images },
  };
}
