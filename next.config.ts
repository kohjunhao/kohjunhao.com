import type { NextConfig } from "next";

// The essays first lived here under short slugs of their own; they now use Paragraph's.
const OLD_ARTICLE_SLUGS: Record<string, string> = {
  "convex-writeup": "write-up-on-convex",
  "web3-state-and-improvements": "web3-s-current-state-and-improvements",
  "new-protocols-q2-2022": "new-protocols-to-look-out-for-q2-2022",
  "defi-1-problems-and-road-back": "defi-1-0-the-problems-and-the-road-back-up",
};

// Projects that had a page of their own and are now a line in the log.
const OLD_PROJECTS = "kohjunhao-com|aizome|x-likes-aggregator|alfred|compendium";

const nextConfig: NextConfig = {
  devIndicators: false,
  async headers() {
    // These files keep their names when they change, so a browser uses its copy for a day and then checks behind the page.
    const cached = ["harbour", "room", "shelf", "log", "plate", "film", "shorts"].map((folder) => ({
      // The log's entry pages live under /log too, so only its pictures count there.
      source: folder === "log" ? "/log/:file(.+\\.(?:jpg|png|webp))" : `/${folder}/:file+`,
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }],
    }));
    // One folder deeper than an essay's own address, so that the pages don't match.
    const essayPictures = { source: "/articles/:slug/:file", headers: cached[0].headers };
    // The embedded projects have pages of their own under /projects, so search engines should list those.
    return [...cached, essayPictures, { source: "/embeds/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  },
  async redirects() {
    const essays = Object.entries(OLD_ARTICLE_SLUGS).map(([from, to]) => ({
      source: `/articles/${from}`,
      destination: `/articles/${to}`,
      permanent: true,
    }));
    // The projects index was folded into the log, which links each project.
    return [
      ...essays,
      { source: "/projects", destination: "/log", permanent: true },
      { source: `/projects/:old(${OLD_PROJECTS})`, destination: "/log", permanent: true },
    ];
  },
};

export default nextConfig;
