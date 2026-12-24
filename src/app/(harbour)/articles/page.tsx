import Link from "next/link";
import { Sheet } from "@/components/sheet";
import { articles, PARAGRAPH_URL, readingTime, writingSummary } from "@/lib/articles";
import { fullDate } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata({ title: "Writing", description: writingSummary, path: "/articles" });

export default function ArticlesPage() {
  return (
    <Sheet kind="leaflet" title="Writing" lines={[writingSummary]}>
      <ul className="essays">
        {articles.map((a) => (
          <li key={a.slug}>
            <Link href={`/articles/${a.slug}`}>
              <span>{a.title}</span>
              <small>
                {fullDate(a.date)}. {readingTime(a)}.
              </small>
            </Link>
          </li>
        ))}
      </ul>
      <a className="link" href={PARAGRAPH_URL}>
        More on Paragraph
      </a>
    </Sheet>
  );
}
