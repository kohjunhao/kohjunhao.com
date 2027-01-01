"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useRef, type FocusEvent, type PointerEvent, type RefObject, type WheelEvent } from "react";
import type { Harbour } from "@/harbour/harbour";
import { clock as clockText } from "@/lib/clock";
import type { Spot } from "@/lib/view";

export const TOWN = "Singapore";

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

type Picture = {
  harbour: Harbour | null;
  spot: Spot;
  /** Whether a page is open over the picture. */
  open: boolean;
  router: AppRouterInstance;
  frameRef: RefObject<HTMLDivElement | null>;
  rangeRef: RefObject<HTMLInputElement | null>;
  turnTheClock: () => void;
};

/** Captions, and what the wheel, a finger and a click do to the picture. */
export function usePicturePointer({ harbour, spot, open, router, frameRef, rangeRef, turnTheClock }: Picture) {
  const captionRef = useRef<HTMLDivElement>(null);
  const leaningRef = useRef(0);
  const dragFromRef = useRef<{ id: number; y: number } | null>(null);
  // How far the visitor has pulled back out of the open page, from 0 to 1. `free` is false while a turn of
  // the wheel is still running that started further down a list or has already gone back once.
  const pullRef = useRef({ at: 0, by: 0, free: true, down: false });
  const backAtRef = useRef(0);
  // Set while the page itself moves the focus, so that no caption opens before the camera arrives.
  const returningRef = useRef(false);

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
    captionRef.current?.classList.remove("on");
  }

  function showCaption(over: string, title: string, at: { x: number; top: number; base: number }) {
    const box = captionRef.current;
    if (!box || !frameRef.current) {
      return;
    }
    const [small, strong] = box.children;
    small.textContent = over;
    strong.textContent = title;
    const room = frameRef.current.clientWidth - box.offsetWidth - CAPTION_EDGE;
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
      showCaption(find.over, find.title || `${clockText(Number(rangeRef.current?.value))} in ${TOWN}`, find);
    }
    return find;
  }

  /** What in the harbour lies under the pointer, named in the caption. */
  function look(h: Harbour, e: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>, shown?: boolean) {
    const { x, y } = within(e);
    // The caller may have asked already. The test runs through every leaf of the plant.
    if (!(shown ?? h.shows(x, y))) {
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
    const much = Math.max(0, leaningRef.current + by);
    harbour.spy(null);
    hideCaption();
    if (frameRef.current) {
      frameRef.current.style.cursor = "";
    }
    if (much >= 1) {
      router.push("/log", { scroll: false });
      return;
    }
    leaningRef.current = much;
    harbour.lean(much);
  }

  /** Scrolling up past the top of a page goes back: from an entry to the log, from the log to the window. */
  function pullBack(by: number) {
    const p = pullRef.current;
    p.by = by > 0 && p.free ? p.by + by : 0;
    if (p.by < 1) {
      return;
    }
    p.by = 0;
    p.free = false;
    backAtRef.current = spot.at === "entry" ? 0 : BACK_AT_WINDOW;
    router.push(spot.at === "entry" ? "/log" : "/", { scroll: false });
  }

  function onWheel(e: WheelEvent<HTMLElement>) {
    const p = pullRef.current;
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
      if (dragFromRef.current?.id === e.pointerId) {
        const up = dragFromRef.current.y - e.clientY;
        if (open) {
          pullBack(-up / DRAG_BACK);
        } else {
          leanIn(up / DRAG_TO_WINDOW);
        }
        dragFromRef.current.y = e.clientY;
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
    const shown = harbour.shows(x, y);
    const throughGlass = harbour.room() !== null && shown;
    harbour.spy(throughGlass ? { x, y } : null);
    look(harbour, e, shown);
    if (throughGlass) {
      e.currentTarget.style.cursor = "none";
    }
  }

  function onPictureLeave() {
    dragFromRef.current = null;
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
    if (vessel !== undefined && returningRef.current) {
      harbour.setHot(Number(vessel));
    } else if (vessel !== undefined) {
      nameVessel(harbour, Number(vessel));
    } else if (pane !== undefined) {
      namePane(harbour, Number(pane));
    }
  }

  return {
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
  };
}
