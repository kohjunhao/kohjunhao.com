import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Sheet } from "@/components/sheet";
import { entries, type LogRow } from "@/lib/log";
import { pageMetadata } from "@/lib/metadata";

type Params = { slug: string };

// The thumbnails scripts/build-log-media.mjs makes.
const IMAGE = { width: 800, height: 500 };

const find = (slug: string) => entries.find((e) => e.slug === slug);

export const dynamicParams = false;

export async function generateStaticParams() {
  return entries.map(({ slug }) => ({ slug }));
}

export async function generateMetadata(props: { params: Promise<Params> }): Promise<Metadata> {
  const entry = find((await props.params).slug);
  if (!entry) {
    return {};
  }
  return pageMetadata({
    title: entry.title,
    description: entry.deck,
    path: `/log/${entry.slug}`,
    card: `/cards/log/${entry.slug}`,
  });
}

function Out({ link }: { link: NonNullable<LogRow["link"]> }) {
  return link.href.startsWith("/") ? (
    <Link className="link" href={link.href}>
      {link.text}
    </Link>
  ) : (
    <a className="link" href={link.href}>
      {link.text}
    </a>
  );
}

export default async function EntryPage(props: { params: Promise<Params> }) {
  const entry = find((await props.params).slug);
  if (!entry) {
    notFound();
  }
  const index = entries.indexOf(entry);
  const older = entries[index + 1];
  const newer = entries[index - 1];
  const over = (
    <>
      {entry.date}
      {entry.status && <span className={`st ${entry.status.tone}`}>{entry.status.label}</span>}
    </>
  );

  return (
    <Sheet kind="card" title={entry.title} over={over} back={{ href: "/log", text: "Log" }}>
      {entry.image && (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized thumbnails; the optimiser would only re-encode them
        <img className="shot" src={entry.image} width={IMAGE.width} height={IMAGE.height} alt="" />
      )}
      <p className="deck">{entry.deck}</p>
      {entry.link && <Out link={entry.link} />}
      <nav className="pager" aria-label="Log entries">
        {older && (
          <Link href={`/log/${older.slug}`} rel="prev">
            <small>Older</small>
            {older.title}
          </Link>
        )}
        {newer && (
          <Link className="newer" href={`/log/${newer.slug}`} rel="next">
            <small>Newer</small>
            {newer.title}
          </Link>
        )}
      </nav>
    </Sheet>
  );
}
