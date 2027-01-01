"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Harbour } from "@/harbour/harbour";
import type { VesselEntry } from "@/harbour/roads";
import type { Godown } from "@/harbour/town";
import { clock as clockText, MINUTES_PER_DAY, singaporeMinute } from "@/lib/clock";
import { spotFor } from "@/lib/view";
import type { RoomContents } from "@/room/room";
import type { Sound } from "@/room/sound";
import { canDraw, CRAMPED, isNight, LIVE, NIGHT } from "./front";

export const MINUTES_PER_HOUR = 60;
const MOST_REBUILDS = 2;
const CLOCK_REFRESH_MS = 20_000;
const WEATHER_REFRESH_MS = 300_000;
const SOUND_STEP_MS = 100;
/** How hard it rains when the visitor asks for it. */
const A_GOOD_RAIN = 0.85;

const root = () => document.documentElement;

/** A phone's keyboard shortens the window, which is no reason to take the picture away. */
const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== "range");
};

// The Motion switch holds for as long as the tab does: through the embedded projects and a reload.
const MOTION_KEY = "motion";
const motionWatchers = new Set<() => void>();
let moving: boolean | null = null;

function isMoving() {
  if (moving === null) {
    try {
      moving = window.sessionStorage.getItem(MOTION_KEY) !== "off";
    } catch {
      moving = true;
    }
  }
  return moving;
}

function setMotion(on: boolean) {
  moving = on;
  try {
    window.sessionStorage.setItem(MOTION_KEY, on ? "on" : "off");
  } catch {}
  motionWatchers.forEach((w) => w());
}

function watchMotion(onChange: () => void) {
  motionWatchers.add(onChange);
  return () => {
    motionWatchers.delete(onChange);
  };
}

/** Builds the 3D picture, and keeps its hour, its weather and its sound. */
export function useHarbour({ vessels, godowns, room }: { vessels: VesselEntry[]; godowns: Godown[]; room: RoomContents }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const clockRef = useRef<HTMLElement>(null);
  // The picture is up but the room is not, so the front page shows the harbour in its mount.
  const [roomless, setRoomless] = useState(false);
  const plateRef = useRef<HTMLElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const [harbour, setHarbour] = useState<Harbour | null>(null);
  // Whether the visitor holds the hour, so it no longer follows the clock.
  const [held, setHeld] = useState(false);
  const chosenRef = useRef<number | null>(null);
  // How hard the gauges in Singapore say it rains, or null while nobody knows.
  const [gauged, setGauged] = useState<number | null>(null);
  // The visitor's own weather, or null for the real one.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const rain = wanted === null ? (gauged ?? 0) : wanted ? A_GOOD_RAIN : 0;
  const [audible, setAudible] = useState(false);
  const motion = useSyncExternalStore(watchMotion, isMoving, () => true);
  const [tries, setTries] = useState(0);
  // Counts the times the window has become too small for the picture, or large enough again.
  const [resized, setResized] = useState(0);
  // Set once the picture has given up for good, so that a change of size doesn't bring it back.
  const failedRef = useRef(false);
  const soundRef = useRef<Sound | null>(null);

  function showMinute(minute: number) {
    root().classList.toggle(NIGHT, isNight(minute));
    if (clockRef.current) {
      clockRef.current.textContent = clockText(Math.floor(minute));
    }
    if (rangeRef.current) {
      rangeRef.current.value = String(Math.floor(minute));
      rangeRef.current.setAttribute("aria-valuetext", clockText(Math.floor(minute)));
    }
  }

  // The front script has done this on a first visit. It doesn't run when the visitor comes from
  // one of the embedded projects.
  useLayoutEffect(() => {
    if (!root().classList.contains(LIVE) && !window.matchMedia(CRAMPED).matches && canDraw()) {
      root().classList.add(LIVE);
    }
    return () => root().classList.remove(LIVE);
  }, []);

  useEffect(() => {
    if (!root().classList.contains(LIVE) || !frameRef.current) {
      return;
    }
    let gone = false;
    let built: Harbour | null = null;
    // The browser can take the graphics memory back, mostly while the page is in the background.
    // The picture is built again once it is in view, and after that the page does without it.
    const rebuild = () => {
      if (!document.hidden) {
        document.removeEventListener("visibilitychange", rebuild);
        setTries(tries + 1);
      }
    };
    const lose = () => {
      if (tries >= MOST_REBUILDS) {
        giveUp();
        return;
      }
      gone = true;
      built?.dispose();
      built = null;
      setHarbour(null);
      document.addEventListener("visibilitychange", rebuild);
      rebuild();
    };
    const giveUp = () => {
      failedRef.current = true;
      gone = true;
      built?.dispose();
      root().classList.remove(LIVE);
      setHarbour(null);
      // The switch that would silence it goes with the picture.
      soundRef.current?.dispose();
      soundRef.current = null;
      setAudible(false);
    };
    // A rebuilt picture keeps the hour the visitor chose.
    const minute = chosenRef.current ?? singaporeMinute(new Date());
    showMinute(minute);
    const startsInRoom = spotFor(window.location.pathname).at === "home";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const interior = () => import("@/room/room").then((m) => ({ ...m, furniture: m.orderFurniture(room.books) }));
    // In the room, everything is wanted at once. Elsewhere the harbour goes first.
    const early = startsInRoom ? interior() : null;
    early?.catch(() => {});
    import("@/harbour/harbour")
      .then(({ createHarbour }) =>
        createHarbour({
          frame: frameRef.current!,
          plate: plateRef.current!,
          startsInRoom,
          furnish: async (renderer, small) => {
            const { createRoom, furniture } = await (early ?? interior());
            return createRoom({ ...room, renderer, furniture, small, still, entries: vessels });
          },
          entries: vessels,
          godowns,
          hour: minute / MINUTES_PER_HOUR,
          still,
          onLost: lose,
        }),
      )
      .then((h) => {
        if (gone) {
          h.dispose();
          return;
        }
        built = h;
        if (chosenRef.current !== null) {
          h.setHour(chosenRef.current / MINUTES_PER_HOUR);
        }
        setHarbour(h);
        setRoomless(!h.hasRoom());
        h.furnished.then((ready) => {
          if (ready && !gone) {
            setRoomless(false);
          }
        });
      })
      .catch((error: unknown) => {
        // A build that was abandoned, such as one whose graphics memory went, isn't a failure.
        if (!gone && root().classList.contains(LIVE)) {
          console.warn("The 3D picture could not start, so this is the plain page.", error);
          giveUp();
        }
      });
    return () => {
      gone = true;
      built?.dispose();
      document.removeEventListener("visibilitychange", rebuild);
    };
  }, [vessels, godowns, room, tries, resized]);

  // A window too small for the picture gets the plain page until it grows again.
  useEffect(() => {
    const cramped = window.matchMedia(CRAMPED);
    const onChange = () => {
      const live = root().classList.contains(LIVE);
      if (cramped.matches && live && !typing()) {
        root().classList.remove(LIVE);
        setHarbour(null);
        // The switch that would silence it goes with the picture.
        soundRef.current?.dispose();
        soundRef.current = null;
        setAudible(false);
      } else if (!cramped.matches && !live && !failedRef.current && canDraw()) {
        root().classList.add(LIVE);
      } else {
        return;
      }
      // Building again, or clearing away what was built, is the effect above.
      setResized((n) => n + 1);
    };
    cramped.addEventListener("change", onChange);
    return () => cramped.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!harbour || !audible) {
      return;
    }
    const timer = window.setInterval(
      () => soundRef.current?.follow(harbour.travelled(), harbour.raining(), harbour.lamp()),
      SOUND_STEP_MS,
    );
    return () => window.clearInterval(timer);
  }, [harbour, audible]);

  // The mount closes in as the camera leaves the room, and the clock follows the day as it runs on to now.
  useEffect(() => {
    if (!harbour) {
      return;
    }
    let settling = true;
    return harbour.onFrame(() => {
      mountRef.current?.style.setProperty("--in", harbour.mounted().toFixed(4));
      // The hint alone fades as the camera leaves. A variable on the whole picture would restyle the open page too.
      const faded = String(Math.max(0, 1 - harbour.travelled() * 9).toFixed(3));
      if (hintRef.current && hintRef.current.style.opacity !== faded) {
        hintRef.current.style.opacity = faded;
      }
      if (settling) {
        settling = harbour.settling();
      }
      if (settling) {
        showMinute(Math.round(harbour.hourShown() * MINUTES_PER_HOUR) % MINUTES_PER_DAY);
      }
    });
  }, [harbour]);

  useEffect(() => {
    if (held) {
      return;
    }
    const tick = () => {
      const minute = singaporeMinute(new Date());
      showMinute(minute);
      harbour?.tick(minute / MINUTES_PER_HOUR);
    };
    const timer = window.setInterval(tick, CLOCK_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [harbour, held]);

  useEffect(() => {
    let gone = false;
    const ask = () =>
      fetch("/weather")
        .then((r) => r.json())
        .then(({ rain: much }: { rain: number | null }) => {
          if (!gone) {
            setGauged(much);
          }
        })
        .catch(() => {});
    void ask();
    const timer = window.setInterval(ask, WEATHER_REFRESH_MS);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => harbour?.setRain(rain), [harbour, rain]);
  useEffect(() => harbour?.hold(!motion), [harbour, motion]);
  useEffect(() => () => soundRef.current?.dispose(), []);

  return {
    frameRef,
    plateRef,
    mountRef,
    hintRef,
    rangeRef,
    clockRef,
    harbour,
    roomless,
    held,
    setHeld,
    chosenRef,
    gauged,
    wanted,
    setWanted,
    rain,
    audible,
    setAudible,
    motion,
    setMotion,
    soundRef,
    showMinute,
  };
}
