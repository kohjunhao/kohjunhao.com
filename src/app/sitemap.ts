import type { MetadataRoute } from "next";
import { articles } from "@/lib/articles";
import { entries } from "@/lib/log";
import { SHELF_ORDER } from "@/lib/shelf";
import { projects } from "@/lib/stock";

const ORIGIN = "https://kohjunhao.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "",
    "/2026",
    "/shorts",
    "/log",
    ...entries.map((e) => `/log/${e.slug}`),
    ...SHELF_ORDER.map((id) => `/${id}`),
    "/investments",
    "/articles",
    ...articles.map((a) => `/articles/${a.slug}`),
    ...projects.map((p) => `/projects/${p.slug}`),
    "/contact",
  ];
  return paths.map((path) => ({ url: `${ORIGIN}${path}` }));
}
