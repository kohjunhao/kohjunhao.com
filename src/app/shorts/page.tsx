import Link from "next/link";
import { ShortsWall } from "@/components/shorts-wall";
import { pageMetadata } from "@/lib/metadata";
import { SHORT_SIZE, shorts } from "@/lib/shorts";
import { site } from "@/lib/site";

const TITLE = "Short films";
const DESCRIPTION = "Short films of things I've built.";
// Under the heading "Short films", so it doesn't say so again.
const DECK = "Things I've built, on film.";

export const metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/shorts" });

export default function ShortsPage() {
  return (
    <main className="reel">
      <header>
        <Link className="name" href="/">
          {site.name}
        </Link>
        <Link className="link" href="/log">
          Log
        </Link>
      </header>
      <h1>{TITLE}</h1>
      <p className="deck">{DECK}</p>
      <ShortsWall films={shorts} size={SHORT_SIZE} />
      <p className="more">
        The year has a film too, at <Link href="/2026">2026</Link>.
      </p>
    </main>
  );
}
