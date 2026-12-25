"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  type WheelEvent,
} from "react";
import type { Harbour, View } from "@/harbour/harbour";
import type { VesselEntry } from "@/harbour/roads";
import type { Godown } from "@/harbour/town";
import type { RoomContents } from "@/room/room";
import { createSound, type Sound } from "@/room/sound";
import type { Place } from "@/lib/places";
import { plateModel } from "@/lib/plate";
import { oldAnchor, placeOf, spotFor, type Spot } from "@/lib/view";
import { canDraw, isNight, LIVE, NIGHT } from "./front";
import { keepInList } from "./log-list";

const sky = plateModel();
const MINUTES_PER_HOUR = 60;
// The server cannot know the visitor's clock, so its HTML shows noon.
const NOON = 12 * MINUTES_PER_HOUR;
const CLOCK_REFRESH_MS = 20_000;

const TOWN = "Singapore";
const RAINING = `Raining in ${TOWN}`;
const DRY = `Dry in ${TOWN}`;

// Where the desk clock sends the day: to the lamp, or back to the morning.
const EVENING = 21.5 * MINUTES_PER_HOUR;
const MORNING = 10 * MINUTES_PER_HOUR;

const WEATHER_REFRESH_MS = 300_000;
const SOUND_STEP_MS = 100;
/** How hard it rains when the visitor asks for it. */
const A_GOOD_RAIN = 0.85;
/** How far the wheel turns, or a finger drags, to lean from the desk to the window and out of it. */
const WHEEL_TO_WINDOW = 1100;
const DRAG_TO_WINDOW = 260;
const LINE_PX = 16;
/** How far the wheel turns, or a finger drags, to go back out of a page. One notch of a wheel is not enough. */
const WHEEL_BACK = 220;
const ONE_NOTCH = 120;
const DRAG_BACK = 90;
/** How near the window that puts the visitor. */
const BACK_AT_WINDOW = 0.7;
/** A pause this long ends one turn of the wheel and starts another. */
const WHEEL_REST_MS = 180;
const WHEEL_FORGET_MS = 1200;
/** The spyglass and its brass, which captions keep clear of. */
const SPYGLASS_REACH = 110;

const PANE_REACH = 14;
const CAPTION_GAP = 12;
const CAPTION_EDGE = 10;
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
const wheelPixels = (e: WheelEvent) => e.deltaY * (e.deltaMode === 1 ? LINE_PX : 1);

/** Whether anything from here up to the edge of the picture can still scroll up. */
function scrolledDown(from: EventTarget, edge: Element) {
  for (let el = from instanceof Element ? from : null; el && el !== edge; el = el.parentElement) {
    if (el.scrollTop > 0) {
      return true;
    }
  }
  return false;
}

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

  const frame = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLElement>(null);
  const open = spot.at !== "home";
  // The picture is up but the room is not, so the front page shows the harbour in its mount.
  const [roomless, setRoomless] = useState(false);
  const indoors = !open && !roomless;

  const plate = useRef<HTMLElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [harbour, setHarbour] = useState<Harbour | null>(null);
  // Whether the visitor holds the hour, so it no longer follows the clock.
  const [held, setHeld] = useState(false);
  const chosen = useRef<number | null>(null);
  // How hard the gauges in Singapore say it rains, or null while nobody knows.
  const [gauged, setGauged] = useState<number | null>(null);
  // The visitor's own weather, or null for the real one.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const rain = wanted === null ? (gauged ?? 0) : wanted ? A_GOOD_RAIN : 0;
  const [audible, setAudible] = useState(false);
  const sound = useRef<Sound | null>(null);
  const leaning = useRef(0);
  const dragFrom = useRef<{ id: number; y: number } | null>(null);
  // How far the visitor has pulled back out of the open page, from 0 to 1. `free` is false while a turn of
  // the wheel is still running that started further down a list or has already gone back once.
  const pull = useRef({ at: 0, by: 0, free: true, down: false });
  const backAt = useRef(0);
  // Set while the page itself moves the focus, so that no caption opens before the camera arrives.
  const returning = useRef(false);
  const before = useRef(pathname);

  function showMinute(minute: number) {
    root().classList.toggle(NIGHT, isNight(minute));
    if (clock.current) {
      clock.current.textContent = sky.clock(Math.floor(minute));
    }
    if (range.current) {
      range.current.value = String(Math.floor(minute));
    }
  }

  // The front script has done this on a first visit. It doesn't run when the visitor comes from
  // one of the embedded projects.
  useLayoutEffect(() => {
    if (!root().classList.contains(LIVE) && canDraw()) {
      root().classList.add(LIVE);
    }
    return () => root().classList.remove(LIVE);
  }, []);

  useEffect(() => {
    if (!root().classList.contains(LIVE) || !frame.current) {
      return;
    }
    let gone = false;
    let built: Harbour | null = null;
    const giveUp = () => {
      gone = true;
      built?.dispose();
      root().classList.remove(LIVE);
      setHarbour(null);
      // The switch that would silence it goes with the picture.
      sound.current?.dispose();
      sound.current = null;
      setAudible(false);
    };
    const minute = sky.singaporeMinute(new Date());
    showMinute(minute);
    const startsInRoom = spotFor(window.location.pathname).at === "home";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const interior = () => import("@/room/room").then((m) => ({ ...m, furniture: m.orderFurniture() }));
    // In the room, everything is wanted at once. Elsewhere the harbour goes first.
    const early = startsInRoom ? interior() : null;
    early?.catch(() => {});
    import("@/harbour/harbour")
      .then(({ createHarbour }) =>
        createHarbour({
          frame: frame.current!,
          plate: plate.current!,
          startsInRoom,
          furnish: async (renderer, small) => {
            const { createRoom, furniture } = await (early ?? interior());
            return createRoom({ ...room, renderer, furniture, small, still, entries: vessels });
          },
          entries: vessels,
          godowns,
          hour: minute / MINUTES_PER_HOUR,
          still,
          onLost: giveUp,
        }),
      )
      .then((h) => {
        if (gone) {
          h.dispose();
          return;
        }
        built = h;
        if (chosen.current !== null) {
          h.setHour(chosen.current / MINUTES_PER_HOUR);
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
        if (root().classList.contains(LIVE)) {
          console.warn("The 3D picture could not start, so this is the plain page.", error);
          giveUp();
        }
      });
    return () => {
      gone = true;
      built?.dispose();
    };
  }, [vessels, godowns, room]);

  useEffect(() => {
    if (!harbour || !audible) {
      return;
    }
    const timer = window.setInterval(
      () => sound.current?.follow(harbour.travelled(), harbour.raining(), harbour.lamp()),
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
      mount.current?.style.setProperty("--in", harbour.mounted().toFixed(4));
      plate.current?.style.setProperty("--out", harbour.travelled().toFixed(3));
      if (settling) {
        settling = harbour.settling();
      }
      if (settling) {
        showMinute(Math.round(harbour.hourShown() * MINUTES_PER_HOUR) % sky.MINUTES_PER_DAY);
      }
    });
  }, [harbour]);

  useEffect(() => {
    if (held) {
      return;
    }
    const tick = () => {
      const minute = sky.singaporeMinute(new Date());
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
  useEffect(() => () => sound.current?.dispose(), []);

  // The camera goes where the address says.
  useEffect(() => {
    if (!harbour || !plate.current) {
      return;
    }
    const target = spotFor(pathname);
    const view = viewFor(target, vessels);
    const box = plate.current;
    leaning.current = view.name === "home" ? backAt.current : 0;
    backAt.current = 0;
    harbour.lean(leaning.current);
    harbour.sail(view, () => coverOf(box, side.current?.querySelector<HTMLElement>(".sheet") ?? null));
    harbour.setHot(view.name === "entry" ? view.index : -1);
    caption.current?.classList.remove("on");
  }, [harbour, pathname, vessels]);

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
      returning.current = true;
      row?.focus({ preventScroll: true });
      returning.current = false;
      row?.scrollIntoView({ block: "center" });
    }
  }, [pathname, vessels]);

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

  function within(e: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Takes the colour off a vessel the pointer has left. The one whose page is open keeps it. */
  function coolDown(h: Harbour) {
    if (spot.at !== "entry") {
      h.setHot(-1);
    }
  }

  function hideCaption() {
    caption.current?.classList.remove("on");
  }

  function showCaption(over: string, title: string, at: { x: number; top: number; base: number }) {
    const box = caption.current;
    if (!box || !frame.current) {
      return;
    }
    const [small, strong] = box.children;
    small.textContent = over;
    strong.textContent = title;
    const room = frame.current.clientWidth - box.offsetWidth - CAPTION_EDGE;
    const x = Math.max(CAPTION_EDGE, Math.min(room, at.x - box.offsetWidth / 2));
    const above = at.top - box.offsetHeight - CAPTION_GAP;
    const y = above < CAPTION_EDGE ? at.base + CAPTION_GAP : above;
    box.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    box.classList.add("on");
  }

  /** Moves a caption off the spyglass when that is what the visitor looks through. */
  function clearOfGlass(h: Harbour, at: { x: number; top: number; base: number }, y?: number) {
    return y === undefined || !h.room() ? at : { x: at.x, top: y - SPYGLASS_REACH, base: y + SPYGLASS_REACH };
  }

  function nameVessel(h: Harbour, index: number, y?: number) {
    const v = h.vessels[index];
    const { when, status, title } = v.entry;
    h.setHot(index);
    showCaption(status ? `${when}. ${status}` : when, title, clearOfGlass(h, h.boxOf(v), y));
  }

  function namePane(h: Harbour, index: number, y?: number) {
    const pane = h.panes[index];
    const p = h.project(pane.at.x, pane.at.y, pane.at.z);
    showCaption(pane.sector, pane.company, clearOfGlass(h, { x: p.x, top: p.y, base: p.y }, y));
  }

  /** What on the desk or the shelves lies under the pointer, named in the caption. */
  function lookInRoom(h: Harbour, x: number, y: number) {
    const find = h.room()?.hover(x, y) ?? null;
    if (find) {
      coolDown(h);
      showCaption(find.over, find.title || `${sky.clock(Number(range.current?.value))} in ${TOWN}`, find);
    }
    return find;
  }

  function turnTheClock() {
    const minute = isNight(Number(range.current?.value)) ? MORNING : EVENING;
    setHeld(true);
    chosen.current = minute;
    setMinute(minute);
  }

  /** What in the harbour lies under the pointer, named in the caption. */
  function look(h: Harbour, e: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) {
    const { x, y } = within(e);
    if (!h.shows(x, y)) {
      e.currentTarget.style.cursor = "";
      coolDown(h);
      hideCaption();
      return { vessel: null, godown: null };
    }
    const godown = spot.at === "home" || spot.at === "portfolio" ? h.godownAt(x, y) : null;
    const vessel = !godown && (spot.at === "home" || spot.at === "log") ? h.vesselAt(x, y) : null;
    e.currentTarget.style.cursor = godown || vessel ? "pointer" : "";

    if (vessel) {
      nameVessel(h, vessel.index, y);
      return { vessel, godown };
    }
    coolDown(h);
    const pane = godown && h.paneAt(x, y, PANE_REACH);
    if (pane) {
      namePane(h, h.panes.indexOf(pane), y);
    } else if (godown) {
      const top = h.project(godown.at.x, godown.at.y + godown.half, godown.at.z);
      showCaption(
        `${godown.count} companies`,
        godown.sector,
        clearOfGlass(h, { x: top.x, top: top.y, base: top.y }, y),
      );
    } else {
      hideCaption();
    }
    return { vessel, godown };
  }

  /** Leans towards the window, and goes out of it at the end. */
  function leanIn(by: number) {
    if (!harbour?.room()) {
      return;
    }
    const much = Math.max(0, leaning.current + by);
    harbour.spy(null);
    hideCaption();
    if (frame.current) {
      frame.current.style.cursor = "";
    }
    if (much >= 1) {
      router.push("/log", { scroll: false });
      return;
    }
    leaning.current = much;
    harbour.lean(much);
  }

  /** Scrolling up past the top of a page goes back: from an entry to the log, from the log to the window. */
  function pullBack(by: number) {
    const p = pull.current;
    p.by = by > 0 && p.free ? p.by + by : 0;
    if (p.by < 1) {
      return;
    }
    p.by = 0;
    p.free = false;
    backAt.current = spot.at === "entry" ? 0 : BACK_AT_WINDOW;
    router.push(spot.at === "entry" ? "/log" : "/", { scroll: false });
  }

  function onWheel(e: WheelEvent<HTMLElement>) {
    const p = pull.current;
    const rest = e.timeStamp - p.at;
    p.at = e.timeStamp;
    if (!open) {
      p.free ||= rest > WHEEL_REST_MS;
      if (p.free) {
        leanIn(wheelPixels(e) / WHEEL_TO_WINDOW);
      }
      return;
    }
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!harbour || e.ctrlKey || sideways) {
      return;
    }
    // The browser may have scrolled the list already, so a list that was down a moment ago counts too.
    const down = scrolledDown(e.target, e.currentTarget);
    if (rest > WHEEL_FORGET_MS) {
      p.by = 0;
    }
    if (rest > WHEEL_REST_MS) {
      p.free = !down && !p.down;
    }
    p.down = down;
    pullBack(Math.min(-wheelPixels(e), ONE_NOTCH) / WHEEL_BACK);
  }

  function onPictureMove(e: PointerEvent<HTMLDivElement>) {
    if (!harbour) {
      return;
    }
    if (e.pointerType === "touch") {
      if (dragFrom.current?.id === e.pointerId) {
        const up = dragFrom.current.y - e.clientY;
        if (open) {
          pullBack(-up / DRAG_BACK);
        } else {
          leanIn(up / DRAG_TO_WINDOW);
        }
        dragFrom.current.y = e.clientY;
      }
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const { x, y } = within(e);
    harbour.point((x / r.width) * 2 - 1, (y / r.height) * 2 - 1);
    if (lookInRoom(harbour, x, y)) {
      harbour.spy(null);
      e.currentTarget.style.cursor = "pointer";
      return;
    }
    const throughGlass = harbour.room() !== null && harbour.shows(x, y);
    harbour.spy(throughGlass ? { x, y } : null);
    look(harbour, e);
    if (throughGlass) {
      e.currentTarget.style.cursor = "none";
    }
  }

  function onPictureLeave() {
    dragFrom.current = null;
    harbour?.spy(null);
    harbour?.point(0, 0);
    harbour?.room()?.release();
    if (harbour) {
      coolDown(harbour);
    }
    hideCaption();
  }

  function onPictureClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!harbour) {
      return;
    }
    harbour.spy(null);
    const { x, y } = within(e);
    const find = lookInRoom(harbour, x, y);
    if (find) {
      if (find.href) {
        router.push(find.href, { scroll: false });
      } else {
        turnTheClock();
        lookInRoom(harbour, x, y);
      }
      return;
    }
    const { vessel, godown } = look(harbour, e);
    if (vessel) {
      router.push(`/log/${vessel.entry.slug}`, { scroll: false });
    } else if (godown && spot.at !== "portfolio") {
      router.push("/investments", { scroll: false });
    } else if (!godown && open) {
      router.push("/", { scroll: false });
    } else if (harbour.room() && harbour.shows(x, y)) {
      router.push("/log", { scroll: false });
    }
  }

  /** A row in the sheet points out its vessel or window in the picture. */
  function pointOut(e: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) {
    if (!harbour || !(e.target instanceof Element)) {
      return;
    }
    const { vessel, pane } = e.target.closest<HTMLElement>("[data-vessel],[data-pane]")?.dataset ?? {};
    if (vessel !== undefined && returning.current) {
      harbour.setHot(Number(vessel));
    } else if (vessel !== undefined) {
      nameVessel(harbour, Number(vessel));
    } else if (pane !== undefined) {
      namePane(harbour, Number(pane));
    }
  }

  function listen() {
    // Browsers only allow sound that starts from a click.
    sound.current ??= createSound();
    sound.current.toggle(!audible);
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
                chosen.current = null;
                setMinute(sky.singaporeMinute(new Date()));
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
          </span>
          <input
            ref={range}
            type="range"
            min={0}
            max={sky.MINUTES_PER_DAY - 1}
            defaultValue={NOON}
            aria-label="Hour of the day in Singapore"
            onChange={(e) => {
              setHeld(true);
              chosen.current = Number(e.currentTarget.value);
              setMinute(Number(e.currentTarget.value));
            }}
          />
          <span>
            {/* The weather is written before the town, so the town never moves when it arrives. */}
            <span className="town" data-widest={RAINING}>
              <span>{gauged === null ? TOWN : gauged > 0 ? RAINING : DRY}</span>
            </span>
            <b ref={clock}>{sky.clock(NOON)}</b>
          </span>
        </div>
      </header>

      <main ref={plate} className="print" onWheel={onWheel}>
        <div
          ref={frame}
          className="frame"
          onPointerMove={onPictureMove}
          onPointerLeave={onPictureLeave}
          onPointerDown={(e) => {
            // A second finger makes it a pinch, so nothing is dragged any more.
            const drags = e.pointerType === "touch" && e.isPrimary;
            dragFrom.current = drags ? { id: e.pointerId, y: e.clientY } : null;
            pull.current = { at: 0, by: 0, free: true, down: false };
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
        <div ref={mount} className="mount" aria-hidden="true" />
        {indoors && <p className="hint">Click anything. Scroll to lean out of the window.</p>}
        <div ref={caption} className="caption" aria-hidden="true">
          <small />
          <span />
        </div>
        <div ref={side} className="side" onPointerOver={pointOut} onPointerLeave={hideCaption} onFocus={pointOut}>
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
