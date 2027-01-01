import * as THREE from "three";
import type { Spyglass } from "@/room/finish";
import type { Rect, Room } from "@/room/room";
import { governor } from "./governor";
import { lightHour } from "./light";
import { createPicking } from "./picking";
import { clamp, smooth } from "./random";
import type { Berth, VesselEntry } from "./roads";
import { BROW, buildScenery, createGrounds, drawn, HERO_OFFSET, v3 } from "./scene";
import { upload } from "./upload";
import type { Godown } from "./town";
import { AIM, createStands, ease, EYE, spring } from "./voyage";

/** Where the camera can stand. */
export type View =
  | { name: "home" | "log" | "portfolio" | "shelf" | "writing" | "contact" }
  | { name: "entry"; index: number };

export type Vessel = Berth & { length: number; height: number };
export type Point = { x: number; y: number; visible: boolean };
export type Box = { x: number; top: number; base: number; height: number; half: number; visible: boolean };

export type HarbourOptions = {
  /** The element the canvas fills. */
  frame: HTMLElement;
  /** The box inside it that the picture keeps to once the camera is out over the harbour. */
  plate: HTMLElement;
  /** The room on the front page. It loads first for a visitor who starts there, and last for anyone else. */
  furnish: (renderer: THREE.WebGLRenderer, small: boolean) => Promise<Room>;
  startsInRoom: boolean;
  entries: VesselEntry[];
  godowns: Godown[];
  /** The hour in Singapore, 0 to 24. */
  hour: number;
  /** The visitor asked for reduced motion: no swell, no camera travel, and a frame only on change. */
  still: boolean;
  onLost: () => void;
};

const MAX_FRAME_S = 0.05;
/** The windows in which site.css lays sheets over the bottom of the picture; elsewhere they lie at its right. */
const SHEETS_BELOW = "(max-width: 1000px) and (orientation: portrait), (max-width: 820px) and (min-height: 501px)";

const FOV = 34;
const PITCH = Math.atan((EYE[1] - AIM[1]) / -AIM[2]);
const TAN = Math.tan((FOV * Math.PI) / 360);

// The cut-out trees fade as the camera leaves the hill, between these depths.
const HILL_FADE = [-4, -22] as const;
const STAFF_GONE = -34;

const PRINT_S = 2.6;
// The plate prints a few hours early, then the day runs on to the real hour.
const RUN_S = 3.4;
const RUN_HOURS = 3.4;

const CAMERA_PULL = 2.5;
const TRAVEL_PULL = 3.1;
const ARRIVED = 0.0015;
/** How far the camera goes towards the window when the visitor leans in without leaving. */
const LEAN_REACH = 0.4;
const RAIN_PULL = 0.9;
const SPYGLASS_PULL = 9;
/** The mount closes in round the picture over the last part of the way out. */
const MOUNT_FROM = 0.5;
const IDLE_MS = 12_000;
// The shortest wait between two pictures. Fast screens ask for 120 a second, which costs power and looks the same.
const FRAME_MS = 10.5;
const IDLE_FRAME_MS = 27;
/** Behind an open sheet the sea calms down once nobody has touched the picture for this long, and then nothing is drawn. */
const REST_MS = 20_000;
const REST_PULL = 1.6;
/** About a 4K screen's worth. */
const MOST_PIXELS = 9e6;
const ROOM_WAITS_MS = 2000;
const AT_REST = 0.01;
const HELD_REST_MS = 4000;

const LEFT_ASPECT = 1000 / 787;
const RIGHT_ASPECT = 710 / 787;

/** Builds the picture and starts drawing it. Rejects when the browser cannot show it. */
export async function createHarbour(options: HarbourOptions) {
  const { frame, plate, furnish, startsInRoom, entries, godowns, hour, still, onLost } = options;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Inks are mixed as printed colours, which are already in screen space.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  // Asking for errors makes the page wait for every shader in turn, which froze a first visit for seconds.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 9000);
  // A very large window gets fewer pixels for each point, so that graphics memory has a ceiling.
  const densest = Math.max(1, Math.sqrt(MOST_PIXELS / (window.innerWidth * window.innerHeight)));
  const pixels = governor(Math.min(window.devicePixelRatio || 1, densest));
  // Listens from the start, because a phone short of memory can take the context back while the cut-outs load.
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  const grounds = createGrounds(godowns, camera, startsInRoom);
  const { light, town, shared } = grounds;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const { right, left, brow, hill, staff, rainfall, vessels, setHero, hero } = await buildScenery({
    ...grounds,
    renderer,
    canvas,
    lost,
    scene,
    entries,
    small,
  });
  let rainGoal = 0;

  let width = 1;
  let height = 1;
  let dirty = true;
  const below = window.matchMedia(SHEETS_BELOW);
  const isWide = () => !below.matches;
  /** The part of the canvas that shows the harbour: the window of the room, or the plate. */
  let pane: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let settled: Rect = pane;
  const isNarrow = () => pane.w / pane.h < 1;

  let room: Room | null = null;
  // 0 at the desk, 1 out over the harbour.
  const travel = { at: startsInRoom ? 0 : 1, speed: 0 };
  /** How far the visitor leans towards the window, 0 to 1. */
  let lean = 0;
  const spyglass: Spyglass & { held: boolean; toX: number; toY: number } = { x: 0, y: 0, open: 0, held: false, toX: 0, toY: 0 };
  const mounted = () => smooth(MOUNT_FROM, 1, travel.at);

  /** Trims the hill and its trees to the frame, whatever its shape. */
  function dressHill() {
    const aspect = pane.w / pane.h;
    const place = (m: THREE.Mesh, size: number, from: number, shape: number) => {
      const d = -m.position.z;
      const view = 2 * d * TAN;
      m.scale.set(view * size * shape, view * size, 1);
      m.position.x = from * view + m.scale.x / 2;
      m.position.y = EYE[1] - d * Math.tan(PITCH) - view / 2 - 0.035 * view + m.scale.y / 2;
    };
    if (isNarrow()) {
      place(right, 1.1, -aspect / 2 + 0.115, RIGHT_ASPECT);
      place(left, 1.08, -aspect / 2 - 1.28, LEFT_ASPECT);
    } else {
      place(right, 1.13, aspect / 2 - 0.675, RIGHT_ASPECT);
      place(left, 1.1, -aspect / 2 - 0.83, LEFT_ASPECT);
    }
    const edge = left.position.x + left.scale.x / 2;
    const foot = left.position.y - left.scale.y / 2;
    brow.forEach((m, k) => {
      m.scale.set(left.scale.x * BROW[2] * 1.3, left.scale.y * BROW[3], 1);
      m.position.set(edge + m.scale.x * (k + 0.5) - 0.01, foot + m.scale.y / 2, -40);
    });
    const d = 45;
    staff.position.set((isNarrow() ? -0.02 : 0.103) * 2 * d * TAN, EYE[1] - d * Math.tan(PITCH) - d * TAN * 0.82, -d);
    staff.scale.setScalar(isNarrow() ? 1.1 : 1.32);
  }

  function setPixels(ratio: number) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    room?.resize(width, height, ratio);
    shared.uDpr.value = ratio;
    shared.uRes.value.set(width * ratio, height * ratio);
    dirty = true;
  }

  function fit() {
    if (!frame.clientWidth || !frame.clientHeight) {
      return;
    }
    width = frame.clientWidth;
    height = frame.clientHeight;
    const outer = frame.getBoundingClientRect();
    const inner = plate.getBoundingClientRect();
    settled = { x: inner.x - outer.x, y: inner.y - outer.y, w: inner.width, h: inner.height };
    pane = settled;
    dressHill();
    setPixels(pixels.ratio());
  }

  /** Moves the room's camera, and fits the harbour to what shows of it. */
  function framePane() {
    const was = { shape: pane.w / pane.h, narrow: isNarrow() };
    if (room && travel.at < 1) {
      room.stand(travel.at, pointer.easedX, pointer.easedY);
      const hole = room.opening();
      const k = mounted();
      const x = Math.max(hole.x, settled.x * k);
      const y = Math.max(hole.y, settled.y * k);
      const right = Math.min(hole.x + hole.w, width - (width - settled.x - settled.w) * k);
      const bottom = Math.min(hole.y + hole.h, height - (height - settled.y - settled.h) * k);
      pane = { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
    } else {
      pane = settled;
    }
    if (pane.w / pane.h !== was.shape) {
      dressHill();
    }
    if (isNarrow() !== was.narrow) {
      relight();
    }
  }

  function paint(dt: number) {
    const { x, y, w, h } = pane;
    if (room && travel.at < 1) {
      room.render(dt, shared.uTime.value, {
        harbour: (from) => renderer.render(scene, from),
        camera,
        pane,
        shift,
        spyglass,
        strength: 1 - mounted(),
        rain: shared.uRain.value,
      });
      return;
    }
    renderer.setScissorTest(true);
    renderer.setScissor(x, height - y - h, w, h);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  }

  const standFor = createStands(town, staff, vessels, isWide);

  const eye = v3(...EYE);
  const aim = v3(...AIM);
  const eyeSpeed = v3(0, 0, 0);
  const aimSpeed = v3(0, 0, 0);
  let goal = standFor({ name: "home" });
  let atHome = true;
  const shift = { x: 0, y: 0, toX: 0, toY: 0 };
  const pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };
  let hot = -1;
  let pendingHeroOff = 0;

  const travelGoal = () => (atHome && room ? lean * LEAN_REACH : 1);

  type Cover = { right: number; bottom: number };
  let voyage: { view: View; coverOf: () => Cover } | null = null;

  // Settles as soon as the visitor makes for the front page, which needs the room at once.
  let headHome = () => {};
  const headedHome = new Promise<void>((done) => (headHome = done));

  /** Sends the camera somewhere, keeping the subject clear of the open sheet. `coverOf` measures that sheet. */
  function sail(view: View, coverOf: () => Cover) {
    voyage = { view, coverOf };
    if (view.name === "home") {
      headHome();
    }
    const cover = coverOf();
    goal = standFor(view);
    atHome = view.name === "home";
    if (!atHome) {
      lean = 0;
      room?.release();
      spyglass.held = false;
    }
    window.clearTimeout(pendingHeroOff);
    if (view.name === "entry") {
      setHero(view.index);
    } else if (hero() >= 0) {
      // The fine hull stays until the camera is too far off to show the change.
      pendingHeroOff = window.setTimeout(() => {
        setHero(-1);
        redraw();
      }, still ? 0 : 900);
    }
    shift.toX = isWide() ? cover.right / 2 : 0;
    shift.toY = isWide() ? 0 : cover.bottom / 2;
    if (still) {
      travel.at = travelGoal();
      eye.copy(goal.eye);
      aim.copy(goal.aim);
      shift.x = shift.toX;
      shift.y = shift.toY;
    }
    wake();
  }

  // The front page opens on a picture of the room at this hour, so the day stands still there.
  const starts = still || startsInRoom;
  let run = starts ? RUN_S : 0;
  let hourShown = starts ? hour : (hour + 24 - RUN_HOURS) % 24;
  let hourGoal = hour;
  function relight() {
    lightHour(light, hourShown, isNarrow());
    room?.setHour(hourShown);
  }


  function runDay(dt: number) {
    if (run < RUN_S) {
      run = Math.min(RUN_S, run + dt);
      const k = run / RUN_S;
      const eased = k * k * k * (k * (6 * k - 15) + 10);
      hourShown = run < RUN_S ? (hourGoal + 24 - RUN_HOURS * (1 - eased)) % 24 : hourGoal;
      relight();
      return;
    }
    if (hourShown === hourGoal) {
      return;
    }
    // The short way round the clock, so midnight is one step and not a whole day backwards.
    const left = ((hourGoal - hourShown + 36) % 24) - 12;
    hourShown = Math.abs(left) < 0.004 ? hourGoal : (hourShown + left * ease(dt, 5) + 24) % 24;
    relight();
  }

  function goTo(h: number) {
    hourGoal = h;
    if (still) {
      hourShown = h;
      relight();
    }
  }

  /** Brings the rain and the spyglass towards where they are wanted. An infinite `dt` puts them there. */
  function settle(dt: number) {
    const rain = shared.uRain;
    rain.value += (rainGoal - rain.value) * ease(dt, RAIN_PULL);
    if (Math.abs(rainGoal - rain.value) < 0.004) {
      rain.value = rainGoal;
    }
    rainfall.visible = rain.value > 0;
    const k = ease(dt, SPYGLASS_PULL);
    spyglass.open += ((spyglass.held ? 1 : 0) - spyglass.open) * k;
    spyglass.x += (spyglass.toX - spyglass.x) * ease(dt, SPYGLASS_PULL * 2);
    spyglass.y += (spyglass.toY - spyglass.y) * ease(dt, SPYGLASS_PULL * 2);
  }

  function moveCamera(dt: number) {
    for (let k = 0; k < 2; k++) {
      spring(eye, eyeSpeed, goal.eye, dt / 2, CAMERA_PULL);
      spring(aim, aimSpeed, goal.aim, dt / 2, CAMERA_PULL * 1.15);
    }
    const way = travelGoal();
    for (let k = 0; k < 2; k++) {
      travel.speed = (travel.speed - (TRAVEL_PULL ** 2 * (travel.at - way) * dt) / 2) / (1 + TRAVEL_PULL * dt);
      travel.at += (travel.speed * dt) / 2;
    }
    if (Math.abs(travel.at - way) < ARRIVED && Math.abs(travel.speed) < ARRIVED * 10) {
      travel.at = way;
      travel.speed = 0;
    }
    shift.x += (shift.toX - shift.x) * ease(dt, 3.4);
    shift.y += (shift.toY - shift.y) * ease(dt, 3.4);
    pointer.easedX += (pointer.x - pointer.easedX) * ease(dt, 2.6);
    pointer.easedY += (pointer.y - pointer.easedY) * ease(dt, 2.6);
  }

  function pointCamera() {
    framePane();
    const sway = still ? 0 : atHome ? 1.5 : 2.4;
    camera.position.copy(eye);
    camera.position.x += pointer.easedX * sway;
    camera.position.y -= pointer.easedY * sway * 0.3;
    camera.lookAt(aim.x + pointer.easedX * sway * (atHome ? 3.2 : 1), aim.y, aim.z);
    camera.setViewOffset(pane.w, pane.h, shift.x - pane.x, shift.y - pane.y, width, height);
    const fade = smooth(HILL_FADE[0], HILL_FADE[1], camera.position.z);
    for (const m of hill) {
      m.material.uniforms.uFade.value = fade;
      m.visible = fade < 1;
    }
    staff.visible = camera.position.z > STAFF_GONE;
    camera.updateMatrixWorld();
  }

  /** The number the shaders know the coloured vessel by, which differs while its fine hull stands in. */
  const hotCode = () => (hot >= 0 && hot === hero() ? HERO_OFFSET + hot : hot);

  let last = 0;
  let printed = startsInRoom ? PRINT_S : 0;
  let awakeAt = performance.now();
  // Waits for the start of a frame, because a change of size wipes the canvas.
  let nextRatio: number | null = null;
  const listeners = new Set<() => void>();
  /** How fast the sea moves: 1 is its usual swell, 0 is at rest. */
  let swell = 1;
  /** Set while the visitor has switched motion off: the sea, the rain and the flame stand still. */
  let held = false;
  const unwatched = (now: number) => !atHome && now - awakeAt > REST_MS && rainGoal === 0 && shared.uRain.value === 0;
  // A held picture still draws for a moment after a touch, so that a camera flight can finish.
  const idle = (now: number) => (held ? now - awakeAt > HELD_REST_MS && shared.uRain.value === rainGoal : unwatched(now));
  const resting = (now: number) => idle(now) && swell === 0 && hourShown === hourGoal && nextRatio === null;
  let running = false;
  function start() {
    if (!running) {
      running = true;
      renderer.setAnimationLoop(draw);
    }
  }
  function stop() {
    running = false;
    renderer.setAnimationLoop(null);
  }
  function redraw() {
    dirty = true;
    start();
  }

  function wake() {
    redraw();
    awakeAt = performance.now();
  }

  function draw(now: number) {
    if (still) {
      if (!dirty) {
        return;
      }
      dirty = false;
      shared.uCut.value = 1;
      shared.uHotAmt.value = hot >= 0 ? 1 : 0;
      shared.uHot.value = hotCode();
      settle(Infinity);
      pointCamera();
      listeners.forEach((l) => l());
      paint(0);
      return;
    }
    if (resting(now) && !dirty) {
      stop();
      return;
    }
    // Nobody has touched anything for a while: the swell looks the same with fewer frames.
    if (now - last < (now - awakeAt > IDLE_MS ? IDLE_FRAME_MS : FRAME_MS)) {
      return;
    }
    const elapsed = last ? now - last : 16;
    last = now;
    dirty = false;
    const dt = Math.min(MAX_FRAME_S, elapsed / 1000);
    printed += dt;
    const calm = held || unwatched(now);
    swell += ((calm ? 0 : 1) - swell) * ease(dt, REST_PULL);
    if (calm && swell < AT_REST) {
      swell = 0;
    }
    shared.uTime.value += dt * swell;
    shared.uCut.value = 1 - Math.pow(1 - clamp(printed / PRINT_S, 0, 1), 2);
    if (nextRatio !== null) {
      setPixels(nextRatio);
      nextRatio = null;
    }
    runDay(dt);
    moveCamera(dt);
    settle(dt);
    pointCamera();
    if (hot >= 0) {
      if (shared.uHot.value % HERO_OFFSET !== hot) {
        shared.uHotAmt.value = 0;
      }
      shared.uHot.value = hotCode();
    }
    shared.uHotAmt.value += ((hot >= 0 ? 1 : 0) - shared.uHotAmt.value) * ease(dt, 9);
    listeners.forEach((l) => l());
    paint(dt);

    const steady = run >= RUN_S && now - awakeAt < IDLE_MS && elapsed < 200;
    const ratio = steady ? pixels.frame(elapsed) : null;
    if (ratio !== null) {
      nextRatio = ratio;
    }
  }

  const { project, boxOf, vesselAt, godownAt, paneAt } = createPicking(camera, () => ({ width, height }), vessels, town);

  let gone = false;
  async function moveIn() {
    if (gone) {
      return;
    }
    const made = await furnish(renderer, small);
    if (gone) {
      made.dispose();
      return;
    }
    made.resize(width, height, pixels.ratio());
    made.setHour(hourShown);
    made.stand(1, 0, 0);
    await made.prepare(scene, camera);
    await upload(renderer, scene);
    // The window and the hour may both have changed while the room got ready.
    made.resize(width, height, pixels.ratio());
    made.setHour(hourShown);
    room = made;
    if (voyage) {
      sail(voyage.view, voyage.coverOf);
    }
  }

  fit();
  relight();
  // A page away from home puts its own picture up first, then loads the room nobody can see yet.
  let appeared = () => {};
  const onScreen = new Promise<void>((done) => (appeared = done));
  const turn = startsInRoom
    ? Promise.resolve()
    : onScreen.then(() => Promise.race([headedHome, new Promise((done) => setTimeout(done, ROOM_WAITS_MS))]));
  const furnished = turn.then(moveIn).then(
    () => !gone,
    (error: unknown) => {
      console.warn("The room could not load, so the front page is the harbour seen from the hill.", error);
      return false;
    },
  );
  // Through the window the harbour is drawn for the room, which compiles its own copy of the materials.
  const inRoom = startsInRoom && (await furnished);
  if (!inRoom) {
    await renderer.compileAsync(scene, camera);
    travel.at = 1;
  }
  pointCamera();
  paint(0);
  await drawn(renderer.getContext() as WebGL2RenderingContext);
  frame.prepend(canvas);
  appeared();

  const watcher = new ResizeObserver(() => {
    fit();
    relight();
    if (voyage) {
      sail(voyage.view, voyage.coverOf);
    }
    // Resizing wiped the canvas after this frame was drawn, so draw it again before it shows.
    pointCamera();
    paint(0);
  });
  watcher.observe(frame);
  watcher.observe(plate);
  start();
  if (inRoom) {
    // Ready for when the visitor leaves the room.
    void renderer.compileAsync(scene, camera);
  }

  return {
    vessels,
    panes: town.panes,
    /** Settles once the room is ready to stand in, or with false when it never will be. */
    furnished,
    hasRoom: () => room !== null,
    /** The room, while the visitor is standing in it. */
    room: () => (room && atHome && travel.at < LEAN_REACH + 0.05 ? room : null),
    /** How brightly the lamp in the room burns, 0 to 1. */
    lamp: () => room?.lamp() ?? 0,
    /** 0 at the desk, 1 out over the harbour. */
    travelled: () => travel.at,
    /** Leans the visitor towards the window, 0 to 1. */
    lean(much: number) {
      lean = much;
      if (still) {
        travel.at = travelGoal();
      }
      wake();
    },
    /** Holds the spyglass to a point on the canvas, or puts it down with null. */
    spy(at: { x: number; y: number } | null) {
      if (at) {
        spyglass.toX = at.x;
        spyglass.toY = at.y;
        if (spyglass.open < 0.05) {
          spyglass.x = at.x;
          spyglass.y = at.y;
        }
      }
      if (at || spyglass.held) {
        redraw();
      }
      spyglass.held = at !== null;
    },
    raining: () => shared.uRain.value,
    /** 0 is dry, 1 a downpour. */
    setRain(much: number) {
      rainGoal = much;
      redraw();
    },
    /** Whether a point on the canvas shows the harbour. */
    shows: (x: number, y: number) =>
      x > pane.x && x < pane.x + pane.w && y > pane.y && y < pane.y + pane.h && !(room && travel.at < 1 && room.hides(x, y)),
    /** How far the mount has closed in round the picture, 0 to 1. */
    mounted,
    sail,
    project,
    boxOf,
    vesselAt,
    godownAt,
    paneAt,
    wake,
    /** Stops or restarts everything that moves by itself. */
    hold(on: boolean) {
      held = on;
      wake();
    },
    /** Called after every camera move, before the frame is drawn. Returns how to stop. */
    onFrame(l: () => void) {
      listeners.add(l);
      redraw();
      return () => {
        listeners.delete(l);
      };
    },
    hourShown: () => hourShown,
    settling: () => run < RUN_S,
    /** The visitor chose an hour. */
    setHour(h: number) {
      run = RUN_S;
      goTo(h);
      wake();
    },
    /** The clock moved on. An idle picture stays idle. */
    tick(h: number) {
      goTo(h);
      redraw();
    },
    /** Gives one vessel its hand colour, or none with -1. */
    setHot(index: number) {
      hot = index;
      wake();
    },
    point(x: number, y: number) {
      pointer.x = x;
      pointer.y = y;
      awakeAt = performance.now();
      start();
    },
    dispose() {
      gone = true;
      room?.dispose();
      window.clearTimeout(pendingHeroOff);
      watcher.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      stop();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export type Harbour = Awaited<ReturnType<typeof createHarbour>>;
