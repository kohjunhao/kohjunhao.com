"use client";

import Link from "next/link";
import type { SyntheticEvent } from "react";
import { hostName } from "@/lib/format";
import type { Short } from "@/lib/shorts";

type Props = { films: Short[]; size: { width: number; height: number } };

/** Starting one film stops any other, so two never play over each other. */
function quietTheRest(e: SyntheticEvent<HTMLVideoElement>) {
  for (const video of document.querySelectorAll<HTMLVideoElement>(".shorts video")) {
    if (video !== e.currentTarget) {
      video.pause();
    }
  }
}

function Out({ href }: { href: string }) {
  return href.startsWith("/") ? (
    <Link className="link" href={href}>
      Open it
    </Link>
  ) : (
    <a className="link" href={href}>
      {hostName(href)}
    </a>
  );
}

/** The films side by side. Each shows a still until it is played, and loads nothing before that. */
export function ShortsWall({ films, size }: Props) {
  return (
    <ul className="shorts">
      {films.map((film) => (
        <li key={film.slug}>
          <video
            controls
            playsInline
            preload="none"
            poster={film.poster}
            width={size.width}
            height={size.height}
            aria-label={`${film.title}, a short film`}
            onPlay={quietTheRest}
          >
            <source src={film.video} type="video/mp4" />
            <a href={film.video}>Download the film</a>
          </video>
          <h2>{film.title}</h2>
          <p>{film.line}</p>
          {film.href && <Out href={film.href} />}
        </li>
      ))}
    </ul>
  );
}
