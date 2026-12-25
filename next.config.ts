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
    return ["harbour", "room", "shelf", "logos", "log", "plate", "film", "shorts"].map((folder) => ({
      source: `/${folder}/:file+`,
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }],
    }));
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
