"use client";

import { useEffect, useRef, type SyntheticEvent } from "react";
import { hostName } from "@/lib/format";
import type { Short } from "@/lib/shorts";
import { Out } from "./out";

const FIRST_STILLS = 2;

type Props = { films: Short[]; size: { width: number; height: number } };

/** Starting one film stops any other, so two never play over each other. */
function quietTheRest(e: SyntheticEvent<HTMLVideoElement>) {
  for (const video of document.querySelectorAll<HTMLVideoElement>(".shorts video")) {
    if (video !== e.currentTarget) {
      video.pause();
    }
  }
}

/** The films side by side. Each shows a still until it is played, and loads nothing before that. */
export function ShortsWall({ films, size }: Props) {
  const wall = useRef<HTMLUListElement>(null);
  // The stills further down are fetched as the visitor gets within a screen of them.
  useEffect(() => {
    const near = new IntersectionObserver(
      (seen) => {
        for (const { target, isIntersecting } of seen) {
          if (isIntersecting && target instanceof HTMLVideoElement) {
            target.poster = target.dataset.poster!;
            near.unobserve(target);
          }
        }
      },
      { rootMargin: "100%" },
    );
    wall.current?.querySelectorAll("video[data-poster]").forEach((video) => near.observe(video));
    return () => near.disconnect();
  }, []);

  return (
    <ul ref={wall} className="shorts">
      {films.map((film, i) => (
        <li key={film.slug}>
          <video
            controls
            playsInline
            preload="none"
            poster={i < FIRST_STILLS ? film.poster : undefined}
            data-poster={i < FIRST_STILLS ? undefined : film.poster}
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
          {film.href && (
            <Out className="link" href={film.href}>
              {film.href.startsWith("/") ? "Open it" : hostName(film.href)}
            </Out>
          )}
        </li>
      ))}
    </ul>
  );
}
