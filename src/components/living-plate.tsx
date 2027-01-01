"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { View } from "@/harbour/harbour";
import type { VesselEntry } from "@/harbour/roads";
import type { Godown } from "@/harbour/town";
import type { RoomContents } from "@/room/room";
import { createSound } from "@/room/sound";
import type { Place } from "@/lib/places";
import { clock as clockText, MINUTES_PER_DAY, singaporeMinute } from "@/lib/clock";
import { oldAnchor, placeOf, spotFor, type Spot } from "@/lib/view";
import { isNight, LIVE } from "./front";
import { keepInList } from "./log-list";
import { MINUTES_PER_HOUR, useHarbour } from "./use-harbour";
import { TOWN, usePicturePointer } from "./use-picture-pointer";

// The server cannot know the visitor's clock, so its HTML shows noon.
const NOON = 12 * MINUTES_PER_HOUR;
const MINUTES_PER_ARROW = 15;
const ARROW_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

const RAINING = `Raining in ${TOWN}`;
const DRY = `Dry in ${TOWN}`;

// Where the desk clock sends the day: to the lamp, or back to the morning.
const EVENING = 21.5 * MINUTES_PER_HOUR;
const MORNING = 10 * MINUTES_PER_HOUR;

/** On a phone a sheet can cover nearly everything; the picture is centred as if it covered no more than this. */
const MOST_COVER = 0.62;

type Props = {
  name: string;
  lead: ReactNode;
  places: Place[];
  vessels: VesselEntry[];
  godowns: Godown[];
  room: RoomContents;
  children: ReactNode;
};

const root = () => document.documentElement;

/** How many pixels of the plate the open sheet covers, from the right and from the bottom. */
function coverOf(plate: HTMLElement, sheet: HTMLElement | null) {
  if (!sheet) {
    return { right: 0, bottom: 0 };
  }
  const right = plate.clientWidth - sheet.offsetLeft;
  const bottom = Math.max(0, plate.clientHeight - sheet.offsetTop);
  return { right, bottom: Math.min(bottom, plate.clientHeight * MOST_COVER) };
}

function viewFor(spot: Spot, vessels: VesselEntry[]): View {
  if (spot.at !== "entry") {
    return { name: spot.at };
  }
  const index = vessels.findIndex((v) => v.slug === spot.slug);
  return index < 0 ? { name: "log" } : { name: "entry", index };
}

export function LivingPlate({ name, lead, places, vessels, godowns, room, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const spot = spotFor(pathname);
  const place = placeOf(spot);

  const side = useRef<HTMLDivElement>(null);
  const open = spot.at !== "home";
  const {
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
  } = useHarbour({ vessels, godowns, room });
  const indoors = !open && !roomless;
  // Whether this page belongs to the same section as the one before it.
  const [last, setLast] = useState({ pathname, at: spot.at, same: false });
  if (last.pathname !== pathname) {
    setLast({ pathname, at: spot.at, same: last.at === spot.at });
  }

  const before = useRef(pathname);
  const {
    captionRef,
    leaningRef,
    dragFromRef,
    pullRef,
    backAtRef,
    returningRef,
    hideCaption,
    onWheel,
    onPictureMove,
    onPictureLeave,
    onPictureClick,
    pointOut,
  } = usePicturePointer({ harbour, spot, open, router, frameRef, rangeRef, turnTheClock });

  // The camera goes where the address says.
  useEffect(() => {
    if (!harbour || !plateRef.current) {
      return;
    }
    const target = spotFor(pathname);
    const view = viewFor(target, vessels);
    const box = plateRef.current;
    leaningRef.current = view.name === "home" ? backAtRef.current : 0;
    backAtRef.current = 0;
    harbour.lean(leaningRef.current);
    harbour.sail(view, () => coverOf(box, side.current?.querySelector<HTMLElement>(".sheet") ?? null));
    harbour.setHot(view.name === "entry" ? view.index : -1);
    captionRef.current?.classList.remove("on");
  }, [harbour, pathname, vessels, plateRef, leaningRef, backAtRef, captionRef]);

  // Focus moves with the visitor: into the sheet that opened, or back to what opened it.
  useEffect(() => {
    const from = before.current;
    before.current = pathname;
    if (from === pathname || !root().classList.contains(LIVE)) {
      return;
    }
    const was = spotFor(from);
    const now = spotFor(pathname);
    if (now.at === "home") {
      document.querySelector<HTMLElement>(`.key [data-place="${placeOf(was)}"]`)?.focus({ preventScroll: true });
      return;
    }
    side.current?.querySelector<HTMLElement>(".sheet-body")?.focus({ preventScroll: true });
    if (now.at === "entry") {
      const opened = vessels.find((v) => v.slug === now.slug);
      if (opened) {
        keepInList(opened.kind);
      }
    }
    if (now.at === "log" && was.at === "entry") {
      const row = side.current?.querySelector<HTMLElement>(`[href="/log/${was.slug}"]`);
      returningRef.current = true;
      row?.focus({ preventScroll: true });
      returningRef.current = false;
      row?.scrollIntoView({ block: "center" });
    }
  }, [pathname, vessels, returningRef]);

  useEffect(() => {
    const target = pathname === "/" ? oldAnchor(window.location.hash) : null;
    if (target) {
      router.replace(target);
    }
  }, [pathname, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== "range";
      if (e.key !== "Escape" || typing || !root().classList.contains(LIVE)) {
        return;
      }
      const here = spotFor(pathname);
      if (here.at !== "home") {
        router.push(here.at === "entry" ? "/log" : "/", { scroll: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname, router]);

  function turnTheClock() {
    chooseMinute(isNight(Number(rangeRef.current?.value)) ? MORNING : EVENING);
  }

  /** The visitor picks an hour, and the clock stays on it. */
  function chooseMinute(minute: number) {
    setHeld(true);
    chosenRef.current = minute;
    setMinute(minute);
  }

  function listen() {
    // Browsers only allow sound that starts from a click.
    soundRef.current ??= createSound();
    soundRef.current.toggle(!audible);
    harbour?.wake();
    setAudible(!audible);
  }

  function setMinute(minute: number) {
    showMinute(minute);
    harbour?.setHour(minute / MINUTES_PER_HOUR);
  }

  return (
    <div className={indoors ? "page indoors" : open ? "page away" : "page"}>
      <header className="top">
        <Link className="name" href="/">
          {name}
        </Link>
        {lead}
        <div className="clock">
          {(held || wanted !== null) && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setHeld(false);
                setWanted(null);
                chosenRef.current = null;
                setMinute(singaporeMinute(new Date()));
              }}
            >
              Now
            </button>
          )}
          <span className={audible ? "toggles audible" : "toggles"}>
            <button type="button" className="toggle" aria-pressed={rain > 0} onClick={() => setWanted(rain === 0)}>
              Rain
            </button>
            <button type="button" className="toggle" aria-pressed={audible} onClick={listen}>
              Sound
            </button>
            <button type="button" className="toggle motion" aria-pressed={motion} onClick={() => setMotion(!motion)}>
              Motion
            </button>
          </span>
          <input
            ref={rangeRef}
            type="range"
            min={0}
            max={MINUTES_PER_DAY - 1}
            defaultValue={NOON}
            aria-label="Hour of the day in Singapore"
            aria-valuetext={clockText(NOON)}
            onChange={(e) => chooseMinute(Number(e.currentTarget.value))}
            onKeyDown={(e) => {
              // With a modifier held, the arrows are the browser's, such as Back. The slider would
              // still take them for itself, so Back and Forward are passed on here.
              if (e.altKey || e.metaKey) {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  window.history.go(e.key === "ArrowLeft" ? -1 : 1);
                }
                return;
              }
              const step = e.ctrlKey ? 0 : ARROW_STEPS[e.key];
              if (step) {
                e.preventDefault();
                const minute = Number(e.currentTarget.value) + step * MINUTES_PER_ARROW;
                chooseMinute(Math.max(0, Math.min(MINUTES_PER_DAY - 1, minute)));
              }
            }}
          />
          <span>
            {/* The weather is written before the town, so the town never moves when it arrives. */}
            <span className="town" data-widest={RAINING}>
              <span>{gauged === null ? TOWN : gauged > 0 ? RAINING : DRY}</span>
            </span>
            <b ref={clockRef}>{clockText(NOON)}</b>
          </span>
        </div>
      </header>

      <main ref={plateRef} className="print" onWheel={onWheel}>
        <div
          ref={frameRef}
          className="frame"
          onPointerMove={onPictureMove}
          onPointerLeave={onPictureLeave}
          onPointerDown={(e) => {
            // A second finger makes it a pinch, so nothing is dragged any more.
            const drags = e.pointerType === "touch" && e.isPrimary;
            dragFromRef.current = drags ? { id: e.pointerId, y: e.clientY } : null;
            pullRef.current = { at: 0, by: 0, free: true, down: false };
          }}
          onClick={onPictureClick}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- two pre-sized WebP files; the optimiser would only re-encode them */}
          <img
            className="still"
            src="/plate/singapore-1828-1300.webp"
            srcSet="/plate/singapore-1828-1300.webp 1300w, /plate/singapore-1828-2600.webp 2600w"
            sizes="100vw"
            width={2600}
            height={787}
            alt="An 1828 engraving of Singapore harbour"
            loading="lazy"
          />
        </div>
        <div ref={mountRef} className="mount" aria-hidden="true" />
        {indoors && <p ref={hintRef} className="hint">Click anything. Scroll to lean out of the window.</p>}
        <div ref={captionRef} className="caption" aria-hidden="true">
          <small />
          <span />
        </div>
        <div ref={side} className={last.same ? "side same" : "side"} onPointerOver={pointOut} onPointerLeave={hideCaption} onFocus={pointOut}>
          {children}
        </div>
      </main>

      <nav className="key" aria-label="Key to the picture">
        {places.map((p) => (
          <Link key={p.id} href={p.href} data-place={p.id} aria-current={p.id === place ? "true" : undefined}>
            <strong>{p.name}</strong>
          </Link>
        ))}
      </nav>
    </div>
  );
}
