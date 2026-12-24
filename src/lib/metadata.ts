import type { Metadata } from "next";
import { site } from "./site";

type Page = { title: string; description: string; path: string; publishedTime?: string };

// Setting openGraph on a page drops the card that app/opengraph-image.tsx gives the whole site.
const SHARE_CARD = { url: "/opengraph-image", width: 1200, height: 630 };

/** What a page tells search engines and link previews about itself. */
export function pageMetadata({ title, description, path, publishedTime }: Page): Metadata {
  const shared = { title: `${title} · ${site.name}`, description };
  const about = { ...shared, url: path, siteName: site.name, images: [SHARE_CARD] };
  return {
    title,
    description,
    openGraph: publishedTime ? { ...about, type: "article", publishedTime } : { ...about, type: "website" },
    twitter: { ...shared, card: "summary_large_image", images: [SHARE_CARD] },
  };
}
