import { Marked } from "marked";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Sheet } from "@/components/sheet";
import { articles, getArticle, readingTime, type Article } from "@/lib/articles";
import { fullDate } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

type Params = { slug: string };

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Raw HTML in an essay is dropped, and a picture standing alone in its paragraph becomes a
// figure captioned with its alt text. The picture carries its size, so the text below it
// doesn't jump when it loads.
const markdownFor = (pictures: Article["pictures"]) =>
  new Marked({
    renderer: {
      html: () => "",
      paragraph({ tokens }) {
        const [only] = tokens;
        // A line that is bold from end to end is a heading written without the mark.
        if (tokens.length === 1 && only.type === "strong") {
          return `<h2>${this.parser.parseInline(only.tokens ?? [])}</h2>\n`;
        }
        if (tokens.length !== 1 || only.type !== "image") {
          return false;
        }
        const alt = escapeHtml(only.text.replace(/\\(.)/g, "$1"));
        const caption = alt ? `<figcaption>${alt}</figcaption>` : "";
        const size = pictures.find((p) => p.src === only.href);
        const sized = size ? ` width="${size.w}" height="${size.h}"` : "";
        return `<figure><img src="${escapeHtml(only.href)}"${sized} alt="${alt}" loading="lazy" decoding="async">${caption}</figure>\n`;
      },
    },
  });

function renderEssay(article: Article) {
  const html = markdownFor(article.pictures).parse(article.markdown, { async: false });
  return html.replace(/<(script|iframe)\b[\s\S]*?(<\/\1>|$)/gi, "");
}

export async function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata(props: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await props.params;
  const article = getArticle(slug);
  if (!article) {
    return {};
  }
  return pageMetadata({
    title: article.title,
    description: article.description,
    path: `/articles/${article.slug}`,
    publishedTime: article.date,
    card: `/cards/articles/${article.slug}`,
  });
}

export default async function ArticlePage(props: { params: Promise<Params> }) {
  const { slug } = await props.params;
  const article = getArticle(slug);
  if (!article) {
    notFound();
  }

  const index = articles.indexOf(article);
  const older = articles[index + 1];
  const newer = articles[index - 1];

  return (
    <Sheet
      kind="leaflet"
      title={article.title}
      over={<time dateTime={article.date}>{fullDate(article.date)}</time>}
      lines={[readingTime(article)]}
      back={{ href: "/articles", text: "Writing" }}
    >
      <article className="prose" dangerouslySetInnerHTML={{ __html: renderEssay(article) }} />
      <nav className="pager" aria-label="Essays">
        {older && (
          <Link href={`/articles/${older.slug}`} rel="prev">
            <small>Older</small>
            {older.title}
          </Link>
        )}
        {newer && (
          <Link className="newer" href={`/articles/${newer.slug}`} rel="next">
            <small>Newer</small>
            {newer.title}
          </Link>
        )}
      </nav>
    </Sheet>
  );
}
