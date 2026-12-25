import { notFound } from "next/navigation";
import { entries } from "@/lib/log";
import { pageCard } from "@/og/card";

export const dynamicParams = false;

export function generateStaticParams() {
  return entries.map(({ slug }) => ({ slug }));
}

/** The share card of one log entry. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = entries.find((e) => e.slug === slug);
  if (!entry) {
    notFound();
  }
  return pageCard({ title: entry.title, date: entry.date });
}
