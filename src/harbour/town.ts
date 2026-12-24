import * as THREE from "three";
import { groundY, QUAY, river, shoreAt } from "./ground";
import { clamp } from "./random";

type Rgb = [r: number, g: number, b: number];
type Vec4 = [number, number, number, number];
type Loc = [number, number, number];

export type Godown = { sector: string; companies: string[] };

/** A godown on the quay. `at` is the middle of its front, `reach` half its width. */
export type GodownSpot = { sector: string; count: number; at: THREE.Vector3; reach: number; half: number };
/** One company's window. */
export type Pane = { company: string; sector: string; at: THREE.Vector3 };

const LIME: Rgb = [1, 0.97, 0.88];
const TILE: Rgb = [0.95, 0.77, 0.6];
const ATAP: Rgb = [0.9, 0.82, 0.62];

const WINDOW_BAY = 2.05;
const STOREY = 3.1;
const GODOWN_DEPTH = 9;
const GODOWN_GAP = 3.4;
const FIRST_GODOWN_X = 9;
/** More companies than this and the godown gets a third floor. */
const TWO_FLOORS_HOLD = 12;

const LIBRARY = { x: -33, z: -176 };
const PRINTING_HOUSE = { x: 27, z: -150 };

const PLOTS = 250;
const PLOT_TRIES = 6000;

// How the shader reads the window attribute's fourth number.
const ROOF_FACE = -1;
/** Windows with a lamp in some of them. A negative count lights exactly that many. */
const SOME_LAMPS = 99;
const FEW_LAMPS = 0.1;

const NO_WINDOWS: Vec4 = [0, 0, 0, 0];
const ROOF: Vec4 = [0, 0, 0, ROOF_FACE];
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

type House = {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  turn?: number;
  y?: number;
  roof?: "hip" | "gable";
  rise?: number;
  cols?: number;
  rows?: number;
  /** Minus the number of windows that are always lit, for buildings where each one counts. */
  lit?: number;
  tile?: Rgb;
  tone?: number;
  eave?: number;
};

type Face = { points: THREE.Vector3[]; local: Loc[]; windows: Vec4[]; tone: number; wash: Rgb };

export function buildTown(godowns: Godown[], rand: () => number) {
  const position: number[] = [];
  const normal: number[] = [];
  const tone: number[] = [];
  const wash: number[] = [];
  const local: number[] = [];
  const windows: number[] = [];
  const part: number[] = [];
  const edges: number[] = [];

  function face(place: THREE.Matrix4, id: number, f: Face) {
    const p = f.points.map((q) => q.clone().applyMatrix4(place));
    const n = v3(0, 0, 0)
      .subVectors(p[1], p[0])
      .cross(v3(0, 0, 0).subVectors(p[2], p[0]))
      .normalize();
    const corners = p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of corners) {
      position.push(p[i].x, p[i].y, p[i].z);
      normal.push(n.x, n.y, n.z);
      tone.push(f.tone);
      wash.push(...f.wash);
      local.push(...f.local[i]);
      windows.push(...f.windows[i]);
      part.push(id);
    }
    const lift = 0.04;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      for (const q of [a, b]) {
        edges.push(q.x + n.x * lift, q.y + n.y * lift, q.z + n.z * lift);
      }
    });
  }

  function house(o: House) {
    const { x, z, w, d, h, turn = 0, roof = "hip", rise = 3.2, cols = 4, rows = 1, lit = 0 } = o;
    const { tile = TILE, tone: wallTone = 0.98, eave = 0.7 } = o;
    const roofTone = 0.44 + rand() * 0.24;
    const id = rand() * 90;
    const y = o.y ?? groundY(x, z) - 0.1;
    const place = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    const a = w / 2;
    const b = d / 2;

    const wall = (p: [number, number], q: [number, number], len: number, bays: number, lamps: number) =>
      face(place, id, {
        points: [v3(p[0], 0, p[1]), v3(q[0], 0, q[1]), v3(q[0], h, q[1]), v3(p[0], h, p[1])],
        local: [[0, 0, 0], [len, 0, 0], [len, h, 0], [0, h, 0]],
        windows: [[0, 0, lamps, bays], [bays, 0, lamps, bays], [bays, rows, lamps, bays], [0, rows, lamps, bays]],
        tone: wallTone,
        wash: LIME,
      });
    const sideBays = Math.max(1, Math.round((cols * d) / w));
    const sideLamps = lit ? FEW_LAMPS : SOME_LAMPS;
    wall([-a, b], [a, b], w, cols, lit || SOME_LAMPS);
    wall([a, b], [a, -b], d, sideBays, sideLamps);
    wall([a, -b], [-a, -b], w, cols, SOME_LAMPS);
    wall([-a, -b], [-a, b], d, sideBays, sideLamps);

    const A = a + eave;
    const B = b + eave;
    const low = h - 0.15;
    const top = h + rise;
    const gable = roof === "gable";
    const ridge = gable ? A : Math.max(0, A - B);
    const slope = Math.hypot(B, rise);
    for (const s of [1, -1]) {
      face(place, id, {
        points: [v3(-A * s, low, B * s), v3(A * s, low, B * s), v3(ridge * s, top, 0), v3(-ridge * s, top, 0)],
        local: [[-A * s, 0, 0], [A * s, 0, 0], [ridge * s, slope, 0], [-ridge * s, slope, 0]],
        windows: [ROOF, ROOF, ROOF, ROOF],
        tone: roofTone,
        wash: tile,
      });
      const end = gable ? NO_WINDOWS : ROOF;
      face(place, id, {
        points: [v3(A * s, low, B * s), v3(A * s, low, -B * s), v3(ridge * s, top, 0)],
        local: [[B * s, 0, 0], [-B * s, 0, 0], [0, slope, 0]],
        windows: [end, end, end],
        tone: gable ? wallTone : roofTone - 0.03,
        wash: gable ? LIME : tile,
      });
    }
  }

  const taken: [x: number, z: number, reach: number][] = [];
  const spots: GodownSpot[] = [];
  const panes: Pane[] = [];

  function quay() {
    let x = FIRST_GODOWN_X;
    for (const { sector, companies } of godowns) {
      const rows = companies.length > TWO_FLOORS_HOLD ? 3 : 2;
      const cols = Math.ceil(companies.length / rows);
      const w = cols * WINDOW_BAY + 1.4;
      const h = rows * STOREY + 1;
      const mid = x + w / 2;
      const z = shoreAt(mid) + 15;
      house({ x: mid, z, w, d: GODOWN_DEPTH, h, y: QUAY, roof: "gable", rise: 3.4, cols, rows, lit: -companies.length });
      spots.push({ sector, count: companies.length, at: v3(mid, h / 2 + 3, z + 4), reach: Math.max(6, w / 2), half: h * 0.75 });
      taken.push([mid, z, w / 2 + 3]);
      const left = x;
      companies.forEach((company, i) => {
        const across = left + (((i % cols) + 0.5) * w) / cols;
        const up = QUAY + ((Math.floor(i / cols) + 0.52) * h) / rows;
        panes.push({ company, sector, at: v3(across, up, z + 4.6) });
      });
      x += w + GODOWN_GAP;
    }
    return x;
  }

  function library() {
    const { x, z } = LIBRARY;
    const y = QUAY + 0.1;
    taken.push([x, z, 21]);
    house({ x, z, w: 30, d: 13, h: 8.4, y, rise: 3.6, cols: 9, rows: 2 });
    house({ x, z: z + 8.4, w: 13, d: 5, h: 9.4, y, rise: 0.01, cols: 5, lit: -5, tone: 0.7, eave: 0.5 });
    face(new THREE.Matrix4().setPosition(x, y, z + 11.6), 1, {
      points: [v3(-7.4, 9.2, 0), v3(7.4, 9.2, 0), v3(0, 12.6, 0)],
      local: [[-7, 0, 0], [7, 0, 0], [0, 4, 0]],
      windows: [NO_WINDOWS, NO_WINDOWS, NO_WINDOWS],
      tone: 1,
      wash: LIME,
    });
    for (let i = 0; i < 6; i++) {
      house({ x: x - 6 + i * 2.4, z: z + 11.2, w: 0.85, d: 0.85, h: 9.2, y, rise: 0.01, cols: 0, rows: 0, eave: 0.12 });
    }
    house({ x, z, w: 5, d: 5, h: 5.2, y: y + 9.4, rise: 3.4, cols: 3 });
  }

  function printingHouse() {
    const { x, z } = PRINTING_HOUSE;
    const y = QUAY + 0.1;
    taken.push([x, z, 14]);
    house({ x, z, w: 17, d: 9, h: 6.4, y, roof: "gable", rise: 4, cols: 6, rows: 2 });
    house({ x: x - 10.6, z: z + 1, w: 5, d: 5, h: 13.6, y, rise: 7.4, cols: 2, rows: 4, eave: 0.35 });
  }

  function dwellings() {
    for (let t = 0; taken.length < PLOTS && t < PLOT_TRIES; t++) {
      const x = (rand() * 2 - 1) * 205;
      const z = -112 - rand() * 104;
      const big = rand();
      const w = 4.8 + big * 5.4;
      const d = 4.2 + rand() * 2.2;
      const wet = [x, x + w / 2, x - w / 2].some((q) => river(q, z) > 0.02);
      if (z < shoreAt(x) + 7 || wet) {
        continue;
      }
      const libraryLawn = z > -166 && Math.abs(x - LIBRARY.x) < 21;
      // The godowns open on a square, so that every company's window can be seen.
      const square = z < -160 && x > 6 && x < quayEnd;
      const beforeGodowns = x > 24 && x < 112;
      if (libraryLawn || square || (beforeGodowns && rand() < 0.55)) {
        continue;
      }
      const crowded = taken.some(
        ([a, b, r]) => Math.abs(a - x) < r + w / 2 + 0.6 && Math.abs(b - z) < Math.min(r, 7) + d / 2 + 0.9,
      );
      if (crowded) {
        continue;
      }
      const thatched = rand() < 0.3;
      const twoFloors = big > 0.55;
      house({
        x,
        z,
        w,
        d,
        h: 2.5 + (twoFloors ? 2.2 : 0) + rand() * 0.8,
        turn: (rand() - 0.5) * 0.34 + (rand() < 0.22 ? Math.PI / 2 : 0),
        roof: rand() < 0.55 ? "hip" : "gable",
        rise: 1.8 + rand() * 1.2,
        cols: Math.round(w / 1.9),
        rows: twoFloors ? 2 : 1,
        tile: thatched ? ATAP : TILE,
        tone: 0.9 + rand() * 0.1,
      });
      taken.push([x, z, w / 2]);
    }
  }

  const quayEnd = quay();
  library();
  printingHouse();
  const landmarks = taken.length;
  dwellings();

  /** Whether a tree may stand here without growing through a landmark or hiding its front. */
  function clearForTree(x: number, z: number) {
    if (z < shoreAt(x) + 6 || river(x, z) > 0.02) {
      return false;
    }
    return !taken.slice(0, landmarks).some(([a, b, r], i) => {
      const isLibrary = i === landmarks - 2;
      const isPrinter = i === landmarks - 1;
      const margin = isPrinter ? 16 : 3;
      const lawn = isLibrary ? 20 : 40;
      return Math.abs(a - x) < r + margin && z > b - 6 && z < b + lawn;
    });
  }

  const solid = new THREE.BufferGeometry();
  const set = (name: string, data: number[], size: number) =>
    solid.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  set("position", position, 3);
  set("normal", normal, 3);
  set("aTone", tone, 1);
  set("aWash", wash, 3);
  set("aLocal", local, 3);
  set("aWin", windows, 4);
  set("aPart", part, 1);
  const outline = new THREE.BufferGeometry();
  outline.setAttribute("position", new THREE.Float32BufferAttribute(edges, 3));

  const lamplight = [
    ...spots.map((g) => v3(g.at.x, g.at.z + 0.6, g.reach)),
    v3(LIBRARY.x, LIBRARY.z + 11.5, 7),
    v3(PRINTING_HOUSE.x, PRINTING_HOUSE.z + 4.6, 8),
  ];

  return {
    solid,
    outline,
    godowns: spots,
    panes,
    /** Pools of light on the ground at night: x, z, half width. */
    lamplight,
    clearForTree,
    quayside: v3(clamp((FIRST_GODOWN_X + quayEnd) / 2, 0, 120), 9, -192),
    library: v3(LIBRARY.x, 14, LIBRARY.z + 4),
    printingHouse: v3(PRINTING_HOUSE.x - 3, 13, PRINTING_HOUSE.z),
  };
}

export type Town = ReturnType<typeof buildTown>;
