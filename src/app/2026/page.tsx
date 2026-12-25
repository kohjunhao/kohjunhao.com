import type { Metadata } from "next";
import Link from "next/link";
import { spreads } from "@/content/film-2026";
import { pageMetadata } from "@/lib/metadata";
import { site } from "@/lib/site";

const TITLE = "2026, the year I made things with Claude";
const DECK = "My year as a paper pop-up book. The film is 80 seconds long and has music.";
const FILM = { src: "/film/2026.mp4", poster: "/film/2026.jpg", width: 1920, height: 1080 };
const CARD = { url: "/film/2026-card.jpg", width: 1200, height: 630 };

const base = pageMetadata({ title: TITLE, description: DECK, path: "/2026" });

export const metadata: Metadata = {
  ...base,
  openGraph: { ...base.openGraph, images: [CARD] },
  twitter: { ...base.twitter, images: [CARD] },
};

export default function FilmPage() {
  return (
    <main className="film">
      <header>
        <Link className="name" href="/">
          {site.name}
        </Link>
        <Link className="link" href="/log">
          Log
        </Link>
      </header>
      <video controls playsInline preload="metadata" poster={FILM.poster} width={FILM.width} height={FILM.height}>
        <source src={FILM.src} type="video/mp4" />
        <a href={FILM.src}>Download the film</a>
      </video>
      <h1>{TITLE}</h1>
      <p className="deck">{DECK}</p>
      <ol>
        {spreads.map((s) => (
          <li key={s.words}>
            <small>{s.when}</small>
            {s.words}
          </li>
        ))}
      </ol>
    </main>
  );
}
