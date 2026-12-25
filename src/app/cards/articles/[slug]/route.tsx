import { notFound } from "next/navigation";
import { articles, getArticle } from "@/lib/articles";
import { fullDate } from "@/lib/format";
import { pageCard } from "@/og/card";

export const dynamicParams = false;

export function generateStaticParams() {
  return articles.map(({ slug }) => ({ slug }));
}

/** The share card of one essay. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) {
    notFound();
  }
  return pageCard({ title: article.title, date: fullDate(article.date) });
}
