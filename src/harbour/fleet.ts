import * as THREE from "three";

// The vessels in Singapore roads, 1828, built in code. The bow points to +x, y = 0 is the waterline and
// z runs across the deck. The engraving shader reads three things besides shape: how light a surface is
// (aTone), what it is made of (aPart) and the tint of the paper under it (aWash).

export type Rig = "ship" | "brig" | "schooner" | "junk" | "prahu" | "lugger" | "sampan";

export type RigModel = {
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  length: number;
  height: number;
  draft: number;
};

type Vec = readonly [number, number, number];
type Side = 1 | -1;
type Paint = { tone: number; part: number; wash: Vec };
type SurfaceAt = (u: number, v: number) => Vec;

/** The values the shader expects in aPart. */
const PART = { timber: 0, cloth: 1, spar: 2 } as const;

const SIDES: readonly Side[] = [1, -1];

const OAK: Vec = [0.92, 0.82, 0.68];
const CREAM: Vec = [0.98, 0.92, 0.77];
const COPPER: Vec = [0.86, 0.72, 0.58];
const CANVAS: Vec = [1, 0.96, 0.88];
const MATTING: Vec = [0.98, 0.88, 0.7];
const VERMILION: Vec = [0.93, 0.66, 0.52];

const timber = (tone: number, wash: Vec = OAK): Paint => ({ tone, part: PART.timber, wash });
const cloth = (tone: number, wash: Vec = CANVAS): Paint => ({ tone, part: PART.cloth, wash });

const PAINT = {
  tar: timber(0.3),
  bottom: timber(0.36, COPPER),
  plank: timber(0.5),
  paleBand: timber(0.92, CREAM),
  opening: timber(0.04),
  deck: timber(0.68, [0.96, 0.88, 0.74]),
  rail: timber(0.6),
  house: timber(0.72, [0.95, 0.88, 0.72]),
  thatch: timber(0.62, [0.93, 0.84, 0.62]),
  red: timber(0.5, VERMILION),
  white: timber(1, [1, 0.99, 0.94]),
  shirt: timber(0.85, CREAM),
  figure: timber(0.42, [0.86, 0.78, 0.68]),
  spar: { tone: 0.42, part: PART.spar, wash: [0.88, 0.76, 0.6] },
  rope: { tone: 0.2, part: PART.spar, wash: [0.86, 0.78, 0.66] },
  canvas: cloth(0.9),
  oldCanvas: cloth(0.85, [0.99, 0.94, 0.84]),
  matSail: cloth(0.84, MATTING),
  tanSail: cloth(0.8, [0.97, 0.84, 0.68]),
  flag: cloth(0.6, VERMILION),
} satisfies Record<string, Paint>;

type Detail = {
  fine: boolean;
  /** Cuts along the length of a hull. */
  stations: number;
  /** Multiplies the rows asked for in each hull band. */
  rowScale: number;
  sparSides: number;
  ropeRadius: number;
};

// Far ropes are cut thicker than life so that a pixel can still catch them.
const NEAR: Detail = { fine: true, stations: 52, rowScale: 1, sparSides: 8, ropeRadius: 0.034 };
const FAR: Detail = { fine: false, stations: 13, rowScale: 0.34, sparSides: 3, ropeRadius: 0.05 };

const ROPE_SIDES = 3;
const TAU = Math.PI * 2;

// Numbers and vectors

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function smooth(from: number, to: number, x: number) {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
}

const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const size = (a: Vec) => Math.hypot(a[0], a[1], a[2]);

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function unit(a: Vec): Vec {
  const n = size(a);
  return n > 0 ? times(a, 1 / n) : [0, 1, 0];
}

/** `count + 1` even steps from 0 to 1. */
const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

const count = (n: number) => Array.from({ length: n }, (_, i) => i);

// The mesh under construction

const SLOPE_STEP = 0.004;
const POLE_NUDGE = 0.03;
const FLAT_AREA = 1e-9;

class Builder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly tones: number[] = [];
  private readonly parts: number[] = [];
  private readonly washes: number[] = [];
  private readonly indices: number[] = [];

  constructor(readonly detail: Detail) {}

  private vertex(p: Vec, n: Vec, paint: Paint, tone = paint.tone) {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.tones.push(tone);
    this.parts.push(paint.part);
    this.washes.push(paint.wash[0], paint.wash[1], paint.wash[2]);
    return this.tones.length - 1;
  }

  /** A flat, convex face. */
  face(corners: readonly Vec[], paint: Paint) {
    const n = unit(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
    const ids = corners.map((p) => this.vertex(p, n, paint));

    for (let i = 2; i < ids.length; i++) {
      this.indices.push(ids[0], ids[i - 1], ids[i]);
    }
  }

  /** A curved sheet over u and v in 0..1, with normals taken from the curve itself. */
  surface(us: readonly number[], vs: readonly number[], at: SurfaceAt, paint: Paint, toneAt?: SurfaceTone) {
    const first = this.tones.length;

    for (const v of vs) {
      for (const u of us) {
        this.vertex(at(u, v), surfaceNormal(at, u, v), paint, toneAt?.(u, v));
      }
    }

    const width = us.length;
    for (let r = 0; r + 1 < vs.length; r++) {
      for (let c = 0; c + 1 < width; c++) {
        const a = first + r * width + c;
        this.indices.push(a, a + 1, a + width + 1, a, a + width + 1, a + width);
      }
    }
  }

  /** A round bar through the points. `radius` gives the thickness at each point. */
  tube(points: readonly Vec[], radius: number | readonly number[], paint: Paint, sides = this.detail.sparSides) {
    const first = this.tones.length;
    const last = points.length - 1;

    points.forEach((p, i) => {
      const along = unit(minus(points[Math.min(i + 1, last)], points[Math.max(i - 1, 0)]));
      const across = unit(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(across, along);
      const r = typeof radius === "number" ? radius : radius[i];

      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU;
        const n = plus(times(across, Math.cos(a)), times(up, Math.sin(a)));
        this.vertex(plus(p, times(n, r)), n, paint);
      }
    });

    for (let i = 0; i < last; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * sides + k;
        const b = first + i * sides + ((k + 1) % sides);
        this.indices.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
  }

  rope(from: Vec, to: Vec) {
    this.tube([from, to], this.detail.ropeRadius, PAINT.rope, ROPE_SIDES);
  }

  /** Six faces between two four cornered ends. */
  block(bottom: readonly Vec[], top: readonly Vec[], paint: Paint) {
    this.face(bottom, paint);
    this.face(top, paint);

    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face([bottom[i], bottom[j], top[j], top[i]], paint);
    }
  }

  /** An upright box standing on `foot`; `draw` below 1 tapers its top. */
  box(foot: Vec, length: number, height: number, width: number, paint: Paint, draw = 1) {
    const ring = (y: number, k: number): Vec[] => [
      [foot[0] - (length / 2) * k, y, foot[2] - (width / 2) * k],
      [foot[0] + (length / 2) * k, y, foot[2] - (width / 2) * k],
      [foot[0] + (length / 2) * k, y, foot[2] + (width / 2) * k],
      [foot[0] - (length / 2) * k, y, foot[2] + (width / 2) * k],
    ];
    this.block(ring(foot[1], 1), ring(foot[1] + height, draw), paint);
  }

  /** A flat board cut to a convex outline in the x, y plane. */
  board(outline: readonly (readonly [number, number])[], z: number, thickness: number, paint: Paint) {
    const sheet = (offset: number): Vec[] => outline.map(([x, y]) => [x, y, z + offset]);
    const front = sheet(thickness / 2);
    const back = sheet(-thickness / 2);
    this.face(front, paint);
    this.face(back, paint);

    front.forEach((p, i) => {
      const j = (i + 1) % front.length;
      this.face([p, front[j], back[j], back[i]], paint);
    });
  }

  finish() {
    const geometry = new THREE.BufferGeometry();
    const attribute = (name: string, values: number[], width: number) =>
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), width));

    attribute("position", this.positions, 3);
    attribute("normal", this.normals, 3);
    attribute("aTone", this.tones, 1);
    attribute("aPart", this.parts, 1);
    attribute("aWash", this.washes, 3);
    geometry.setIndex(this.indices);
    return geometry;
  }
}

type SurfaceTone = (u: number, v: number) => number;

function slopeNormal(at: SurfaceAt, u: number, v: number) {
  const across = minus(at(Math.min(1, u + SLOPE_STEP), v), at(Math.max(0, u - SLOPE_STEP), v));
  const along = minus(at(u, Math.min(1, v + SLOPE_STEP)), at(u, Math.max(0, v - SLOPE_STEP)));
  return cross(across, along);
}

function surfaceNormal(at: SurfaceAt, u: number, v: number) {
  const n = slopeNormal(at, u, v);
  if (size(n) > FLAT_AREA) {
    return unit(n);
  }
  // A side of the sheet has shrunk to a point here, as at the head of a jib, so read the slope just inside it.
  return unit(slopeNormal(at, lerp(u, 0.5, POLE_NUDGE), lerp(v, 0.5, POLE_NUDGE)));
}

// Hulls

/** Lengthwise position `s` runs 0 at the stern to 1 at the bow, height `t` runs 0 at the keel to 1 at the rail. */
type Hull = {
  stern: number;
  bow: number;
  beam: number;
  draft: number;
  rail: (s: number) => number;
  /** Depth of the bulwark, from the rail down to the deck. */
  bulwark: number;
  /** How far the keel lifts at each end. */
  rocker: number;
  /** Overhang of the rail beyond the keel, and how curved that profile is. */
  sternRake: number;
  bowRake: number;
  bowCurve: number;
  /** Breadth of the flat stern and bow, as a share of the beam. Zero closes to an edge. */
  sternWidth: number;
  bowWidth: number;
  /** Height at which a flat stern or bow starts to open out. */
  tuck: number;
  /** Where along the hull it is widest. */
  widest: number;
  /** Bluntness of the bow in plan at the rail: 2 is sharp, 4 is an apple cheek. */
  fullness: number;
  /** Squareness of the midship section: 2 is a half circle, 4 is a box with rounded corners. */
  bilge: number;
  /** Share of the breadth lost again near the rail. */
  tumblehome: number;
};

type Band = { to: number; rows: number; paint: Paint };

const FINE_ENTRY = 1.5;
const RUN_LOW = 1.5;
const RUN_HIGH = 2.6;
const STERN_CURVE = 1.6;

function sheer(low: number, stern: number, bow: number, lowest = 0.55, power = 2.2) {
  return (s: number) => {
    if (s < lowest) {
      return lerp(low, stern, Math.pow(1 - s / lowest, power));
    }
    return lerp(low, bow, Math.pow((s - lowest) / (1 - lowest), power));
  };
}

const keelAt = (h: Hull, s: number) => -h.draft + h.rocker * Math.pow(Math.abs(2 * s - 1), 4);
const stationAt = (h: Hull, x: number) => clamp01((x - h.stern) / (h.bow - h.stern));

function planBreadth(h: Hull, s: number, t: number) {
  const opening = smooth(h.tuck, 1, t);

  if (s < h.widest) {
    const aft = 1 - s / h.widest;
    return 1 - (1 - h.sternWidth * opening) * Math.pow(aft, lerp(RUN_LOW, RUN_HIGH, t));
  }
  const fore = (s - h.widest) / (1 - h.widest);
  const drop = Math.pow(fore, lerp(FINE_ENTRY, h.fullness, t));
  return 1 - (1 - h.bowWidth * opening) * (1 - Math.pow(1 - Math.min(drop, 1), 0.72));
}

function halfBreadth(h: Hull, s: number, t: number) {
  const section = Math.pow(1 - Math.pow(1 - t, h.bilge), 1 / h.bilge);
  return (h.beam / 2) * planBreadth(h, s, t) * section * (1 - h.tumblehome * smooth(0.55, 1, t));
}

function hullPoint(h: Hull, s: number, t: number, across: number): Vec {
  const aftX = h.stern + h.sternRake * Math.pow(1 - t, STERN_CURVE);
  const foreX = h.bow - h.bowRake * Math.pow(1 - t, h.bowCurve);
  return [lerp(aftX, foreX, s), lerp(keelAt(h, s), h.rail(s), t), across * halfBreadth(h, s, t)];
}

const heightShare = (h: Hull, s: number, y: number) => clamp01((y - keelAt(h, s)) / (h.rail(s) - keelAt(h, s)));
const deckHeight = (h: Hull, x: number) => h.rail(stationAt(h, x)) - h.bulwark;

function deckPoint(h: Hull, s: number, across: number): Vec {
  const y = h.rail(s) - h.bulwark;
  const p = hullPoint(h, s, heightShare(h, s, y), across * 0.99);
  return [p[0], y, p[2]];
}

function shell(b: Builder, h: Hull, bands: readonly Band[]) {
  const stations = steps(b.detail.stations);
  let from = 0;

  for (const band of bands) {
    const { to } = band;
    const start = from;
    const rows = steps(Math.max(1, Math.round(band.rows * b.detail.rowScale))).map((v) => lerp(start, to, v));

    for (const side of SIDES) {
      b.surface(stations, rows, (s, t) => hullPoint(h, s, t, side), band.paint);
    }
    endWall(b, h, 0, h.sternWidth, rows, band.paint);
    endWall(b, h, 1, h.bowWidth, rows, band.paint);
    from = to;
  }
}

/** The flat stern, or the flat bow of a Chinese hull. */
function endWall(b: Builder, h: Hull, s: number, width: number, rows: readonly number[], paint: Paint) {
  if (width <= 0) {
    return;
  }
  b.surface([0, 1], rows, (u, t) => hullPoint(h, s, t, 2 * u - 1), paint);
}

function moulding(b: Builder, h: Hull, t: number, radius: number, paint: Paint, from = 0, to = 1) {
  const stations = steps(b.detail.stations).map((s) => lerp(from, to, s));

  for (const side of SIDES) {
    const line = stations.map((s) => hullPoint(h, s, t, side));
    b.tube(line, radius, paint, b.detail.fine ? 5 : ROPE_SIDES);
  }
}

function deck(b: Builder, h: Hull, paint: Paint = PAINT.deck) {
  b.surface(steps(b.detail.stations), [0, 1], (s, v) => deckPoint(h, s, 2 * v - 1), paint);
}

function hullWithDeck(b: Builder, h: Hull, bands: readonly Band[], railRadius: number) {
  shell(b, h, bands);
  deck(b, h);
  moulding(b, h, 1, railRadius, PAINT.rail);

  if (h.sternWidth > 0) {
    b.tube([hullPoint(h, 0, 1, -1), hullPoint(h, 0, 1, 1)], railRadius, PAINT.rail);
  }
  if (h.bowWidth > 0) {
    b.tube([hullPoint(h, 1, 1, -1), hullPoint(h, 1, 1, 1)], railRadius, PAINT.rail);
  }
}

const PROUD = 0.05;

/** A painted patch lying just outside the planking, such as a gunport. */
function sidePatch(b: Builder, h: Hull, side: Side, s: readonly [number, number], t: readonly [number, number], paint: Paint) {
  const lift: Vec = [0, 0, side * PROUD];
  b.surface([0, 1], [0, 1], (u, v) => plus(hullPoint(h, lerp(s[0], s[1], u), lerp(t[0], t[1], v), side), lift), paint);
}

function sternPatch(b: Builder, h: Hull, across: readonly [number, number], t: readonly [number, number], paint: Paint) {
  const lift: Vec = [-PROUD, 0, 0];
  b.surface([0, 1], [0, 1], (u, v) => plus(hullPoint(h, 0, lerp(t[0], t[1], v), lerp(across[0], across[1], u)), lift), paint);
}

function gunports(b: Builder, h: Hull, ports: number, s: readonly [number, number], t: readonly [number, number], width: number) {
  const half = width / 2 / (h.bow - h.stern);

  for (const side of SIDES) {
    for (const i of count(ports)) {
      const centre = lerp(s[0], s[1], i / (ports - 1));
      sidePatch(b, h, side, [centre - half, centre + half], t, PAINT.opening);
    }
  }
}

function sternWindows(b: Builder, h: Hull, windows: number, reach: number, t: readonly [number, number]) {
  const pitch = (2 * reach) / windows;

  for (const i of count(windows)) {
    const left = -reach + i * pitch;
    sternPatch(b, h, [left + pitch * 0.16, left + pitch * 0.84], t, PAINT.opening);
  }
}

function hatch(b: Builder, h: Hull, x: number, length: number, width: number) {
  const y = deckHeight(h, x) - 0.05;
  b.box([x, y, 0], length, 0.4, width, PAINT.rail);
  b.box([x, y + 0.4, 0], length * 0.86, 0.04, width * 0.84, PAINT.opening);
}

/** Posts and a top rail that carry a stern higher than its planking. */
function balustrade(b: Builder, h: Hull, from: number, height: number, posts: number) {
  const foot = (i: number, side: Side) => hullPoint(h, lerp(0, from, i / (posts - 1)), 1, side);
  const raise = (p: Vec): Vec => [p[0], p[1] + height, p[2]];
  const radius = b.detail.fine ? 0.06 : 0.08;

  for (const side of SIDES) {
    const feet = count(posts).map((i) => foot(i, side));
    b.tube(feet.map(raise), radius, PAINT.rail, 4);

    if (b.detail.fine) {
      feet.forEach((p) => b.tube([p, raise(p)], radius * 0.8, PAINT.rail, 4));
    }
  }
  b.tube([raise(foot(0, -1)), raise(foot(0, 1))], radius, PAINT.rail, 4);
}

// People, who give the hulls their size

function person(b: Builder, foot: Vec, height: number, hands?: Vec) {
  const at = (x: number, y: number, z: number): Vec => [foot[0] + height * x, foot[1] + height * y, foot[2] + height * z];
  const girth = (k: number) => height * k;
  const sides = b.detail.fine ? 6 : 4;

  for (const side of SIDES) {
    const hip = at(0, 0.5, side * 0.045);
    const shoulder = at(0, 0.79, side * 0.1);
    b.tube([at(side * 0.05, 0, side * 0.07), hip], [girth(0.035), girth(0.06)], PAINT.figure, sides);
    b.tube([shoulder, hands ?? at(0.07, 0.46, side * 0.15)], [girth(0.04), girth(0.026)], PAINT.figure, sides);
  }
  b.tube([at(0, 0.46, 0), at(0, 0.62, 0), at(0, 0.8, 0), at(0, 0.85, 0)], [0.08, 0.075, 0.1, 0.035].map(girth), PAINT.shirt, sides);
  b.tube([at(0, 0.84, 0), at(0, 0.92, 0), at(0, 1, 0)], [0.035, 0.065, 0.02].map(girth), PAINT.figure, sides);
}

/** The wide cone of plaited palm worn on the water. */
function sunHat(b: Builder, foot: Vec, height: number) {
  const up = (k: number): Vec => [foot[0], foot[1] + height * k, foot[2]];
  b.tube([up(0.93), up(1.09)], [height * 0.2, 0], PAINT.house, 8);
}

function crew(b: Builder, h: Hull, places: readonly (readonly [number, number])[], height: number) {
  if (!b.detail.fine) {
    return;
  }
  for (const [x, z] of places) {
    person(b, [x, deckHeight(h, x), z], height);
  }
}

// Masts, spars and standing rigging

type Mast = { x: number; foot: number; head: number; radius: number; /** Lean aft for each unit of height. */ rake: number };

const onMast = (m: Mast, y: number): Vec => [m.x - m.rake * (y - m.foot), y, 0];

function pole(b: Builder, m: Mast) {
  const heights = [m.foot, lerp(m.foot, m.head, 0.5), m.head];
  b.tube(heights.map((y) => onMast(m, y)), [m.radius, m.radius * 0.8, m.radius * 0.35], PAINT.spar);
  b.tube([onMast(m, m.head), onMast(m, m.head + m.radius * 0.9)], [m.radius * 0.7, 0], PAINT.spar, 4);
}

/** A spar that is thickest a little way in from each end. */
function spar(b: Builder, from: Vec, to: Vec, radius: number, ends = 0.5) {
  const points = b.detail.fine ? [0, 0.3, 0.7, 1] : [0, 0.5, 1];
  const thickness = points.map((t) => (t === 0 || t === 1 ? radius * ends : radius));
  b.tube(points.map((t) => mix(from, to, t)), thickness, PAINT.spar);
}

const RUNG_GAP = 0.62;

/** Ropes fanning from one point to several feet, with rungs tied across them. */
function ladder(b: Builder, top: Vec, feet: readonly Vec[]) {
  feet.forEach((p) => b.rope(p, top));

  if (!b.detail.fine) {
    return;
  }
  const rungs = Math.floor((top[1] - feet[0][1]) / RUNG_GAP);
  for (let i = 1; i < rungs - 1; i++) {
    const t = i / rungs;
    b.rope(mix(feet[0], top, t), mix(feet[feet.length - 1], top, t));
  }
}

function shrouds(b: Builder, h: Hull, m: Mast, y: number, ropes: number, spread: number) {
  const lines = b.detail.fine ? ropes : Math.min(ropes, 3);

  for (const side of SIDES) {
    const feet = count(lines).map((i): Vec => {
      const x = m.x + spread * 0.15 - (spread * i) / (lines - 1);
      const p = hullPoint(h, stationAt(h, x), 0.94, side);
      return [p[0], p[1], p[2] + side * 0.2];
    });
    ladder(b, onMast(m, y), feet);

    if (b.detail.fine) {
      b.tube([feet[0], feet[feet.length - 1]], 0.09, PAINT.rail, 4);
    }
  }
}

const TOP_THICKNESS = 0.16;

/** The platform where one mast is stepped on the next, with the rigging of the upper mast spread from its edges. */
function fightingTop(b: Builder, m: Mast, y: number, width: number, upperY: number) {
  const centre = onMast(m, y);
  b.box([centre[0], y, 0], width * 0.62, TOP_THICKNESS, width, PAINT.spar);

  for (const side of SIDES) {
    const feet = (b.detail.fine ? [0.2, 0, -0.2] : [0]).map((dx): Vec => [
      centre[0] + dx * width - 0.1,
      y + TOP_THICKNESS,
      (side * width) / 2,
    ]);
    ladder(b, onMast(m, upperY), feet);
  }
}

// Sails

const SEAM_WIDTH = 0.012;
const SEAM_SHADE = 0.3;
const REEF_WIDTH = 0.012;

/** Knots that put a dark thread exactly on each line, with clear cloth on both sides of it. */
function threadKnots(lines: readonly number[], width: number) {
  const inner = lines.filter((x) => x > width && x < 1 - width);
  return [0, ...inner.flatMap((x) => [x - width, x, x + width]), 1];
}

type SailCut = {
  paint: Paint;
  /** Widths of canvas sewn side by side. */
  cloths: number;
  /** Heights, from 0 at the head to 1 at the foot, of the reef bands. */
  reefs?: readonly number[];
};

const isThread = (x: number, lines: readonly number[]) => lines.some((l) => Math.abs(l - x) < 1e-6);

function sail(b: Builder, at: SurfaceAt, cut: SailCut) {
  if (!b.detail.fine) {
    b.surface(steps(4), steps(4), at, cut.paint);
    return;
  }
  const seams = steps(cut.cloths).slice(1, -1);
  const reefs = cut.reefs ?? [];
  const us = threadKnots(seams, SEAM_WIDTH);
  const vs = [...new Set([...steps(10), ...threadKnots(reefs, REEF_WIDTH)])].sort((p, q) => p - q);
  const { tone } = cut.paint;

  b.surface(us, vs, at, cut.paint, (u, v) => (isThread(u, seams) || isThread(v, reefs) ? tone - SEAM_SHADE : tone));
  boltRope(b, at);
  reefPoints(b, at, reefs, cut.cloths);
}

function boltRope(b: Builder, at: SurfaceAt) {
  const run = steps(10);
  const edges = [run.map((t) => at(0, t)), run.map((t) => at(1, t)), run.map((t) => at(t, 1))];
  edges.forEach((edge) => b.tube(edge, 0.03, { ...PAINT.rope, part: PART.cloth }, ROPE_SIDES));
}

function reefPoints(b: Builder, at: SurfaceAt, reefs: readonly number[], cloths: number) {
  const line = { ...PAINT.rope, part: PART.cloth };

  for (const v of reefs) {
    for (const i of count(cloths)) {
      const u = (i + 0.5) / cloths;
      b.tube([at(u, v), plus(at(u, Math.min(1, v + 0.07)), [0.04, 0, 0.04])], 0.026, line, ROPE_SIDES);
    }
  }
}

// The wind blows from the port bow, so every sail fills towards +z and every flag streams aft and to +z.
const FLAG_DRIFT: Vec = unit([-0.86, -0.06, 0.5]);

/** How full a sail is at height v: nothing at the head, most below the middle, some left at the foot. */
const fill = (v: number) => Math.sin(Math.PI * 0.82 * v);

type YardFrame = { along: Vec; ahead: Vec };

/** `angle` is how far the yards are swung from square across the hull. */
const bracedYard = (angle: number): YardFrame => ({
  along: [-Math.sin(angle), 0, Math.cos(angle)],
  ahead: [Math.cos(angle), 0, Math.sin(angle)],
});

type Hang = { centre: Vec; half: number };

function squareSail(b: Builder, frame: YardFrame, head: Hang, foot: Hang, cut: SailCut) {
  const drop = head.centre[1] - foot.centre[1];
  const depth = drop * 0.26;
  const roach = drop * 0.12;

  sail(
    b,
    (u, v) => {
      const a = 2 * u - 1;
      const half = lerp(head.half, foot.half, v) * (1 - 0.05 * Math.sin(Math.PI * v));
      const out = plus(times(frame.along, a * half), times(frame.ahead, depth * (1 - Math.abs(a) ** 2.4) * fill(v)));
      const p = plus(mix(head.centre, foot.centre, v), out);
      return [p[0], p[1] + roach * v ** 3 * (1 - a * a), p[2]];
    },
    cut,
  );
}

const FESTOONS = 4;

/** A sail hauled up to its yard by its lines, hanging in swags. */
function cluedUpSail(b: Builder, frame: YardFrame, head: Hang, drop: number, paint: Paint) {
  const at: SurfaceAt = (u, v) => {
    const a = 2 * u - 1;
    const swag = Math.abs(Math.sin(Math.PI * FESTOONS * u)) ** 0.6;
    const fall = drop * (0.16 + 0.5 * swag * (1 - 0.35 * a * a) + 0.12 * Math.sin(5 * u));
    const pouch = drop * 0.15 * Math.sin(Math.PI * v) * (0.35 + swag);
    const p = plus(head.centre, plus(times(frame.along, a * head.half), times(frame.ahead, pouch)));
    return [p[0], p[1] - fall * v, p[2]];
  };
  const { tone } = paint;
  const fold: SurfaceTone = (u, v) => tone - 0.3 * v * (1 - Math.abs(Math.sin(Math.PI * FESTOONS * u)));

  if (b.detail.fine) {
    b.surface(steps(FESTOONS * 10), steps(7), at, paint, fold);
    return;
  }
  b.surface(steps(FESTOONS * 2), steps(2), at, paint, fold);
}

/** A sail rolled along its spar, held by a tie every so often. */
function furledSail(b: Builder, from: Vec, to: Vec, radius: number, paint: Paint) {
  const ties = 7;
  const cuts = b.detail.fine ? ties * 6 : 4;
  const run = steps(cuts);
  const plump = run.map((t) => {
    const taper = 0.35 + 0.65 * Math.sin(Math.PI * lerp(0.08, 0.92, t));
    const pinch = b.detail.fine ? 0.72 + 0.28 * Math.abs(Math.sin(Math.PI * ties * t)) ** 0.5 : 1;
    return radius * taper * pinch;
  });
  b.tube(run.map((t) => mix(from, to, t)), plump, paint, b.detail.fine ? 8 : 4);
}

type Quad = { luffHead: Vec; leechHead: Vec; luffFoot: Vec; leechFoot: Vec };

/** A four cornered sail filling to one side, for gaffs, lugs and the canted sails of the archipelago. */
function quadSail(b: Builder, q: Quad, depth: number, cut: SailCut, roach = 0) {
  sail(
    b,
    (u, v) => {
      const p = mix(mix(q.luffHead, q.leechHead, u), mix(q.luffFoot, q.leechFoot, u), v);
      const belly = depth * Math.sin(Math.PI * u ** 0.75) * fill(v);
      return [p[0], p[1] - roach * Math.sin(Math.PI * u) * v ** 3, p[2] + belly];
    },
    cut,
  );
}

/** A jib or staysail: a triangle whose front edge runs down a stay. */
function jib(b: Builder, stayHead: Vec, stayFoot: Vec, clew: Vec, cut: SailCut) {
  const depth = size(minus(clew, stayFoot)) * 0.16;

  sail(
    b,
    (u, v) => {
      const p = mix(mix(stayHead, stayFoot, v), mix(stayHead, clew, v), u);
      const hollow = 0.06 * size(minus(stayHead, clew)) * Math.sin(Math.PI * v) * u;
      return [p[0] + hollow * 0.5, p[1], p[2] + depth * Math.sin(Math.PI * u ** 0.8) * Math.sin(Math.PI * 0.86 * v)];
    },
    cut,
  );
}

function flag(b: Builder, hoist: Vec, length: number, height: number, tip: number, paint: Paint) {
  const at: SurfaceAt = (u, v) => {
    const wave = 0.09 * length * u * Math.sin(u * 8);
    const p = plus(hoist, times(FLAG_DRIFT, u * length));
    const middle = -height / 2 - 0.12 * length * u * u;
    return [p[0] + wave * 0.5, p[1] + middle + (0.5 - v) * height * lerp(1, tip, u), p[2] + wave];
  };
  b.surface(steps(b.detail.fine ? 14 : 4), [0, 0.5, 1], at, paint);
}

// The square rig of the European ships

type YardState = "set" | "clued" | "furled" | "bare";
type Yard = { y: number; half: number; state: YardState; reefs?: readonly number[] };

type SquareMast = {
  mast: Mast;
  /** From the lowest yard to the highest. */
  yards: readonly Yard[];
  /** Height of the foot of the lowest sail when it is set. */
  courseFoot: number;
  brace: number;
  paint: Paint;
};

const YARD_STANDOFF = 0.42;
const SAIL_STANDOFF = 0.14;
const CLOTH_WIDTH = 1.05;

function hangFrom(rig: SquareMast, frame: YardFrame, y: number, half: number): Hang {
  return { centre: plus(onMast(rig.mast, y), times(frame.ahead, YARD_STANDOFF)), half };
}

function yardSail(b: Builder, rig: SquareMast, frame: YardFrame, i: number) {
  const yard = rig.yards[i];
  const lower = rig.yards[i - 1];
  const forward = times(frame.ahead, SAIL_STANDOFF);
  const hang = hangFrom(rig, frame, yard.y - 0.1, yard.half * 0.9);
  const head: Hang = { centre: plus(hang.centre, forward), half: hang.half };
  const footY = lower ? lower.y + 0.25 : rig.courseFoot;
  const foot = hangFrom(rig, frame, footY, lower ? lower.half * 0.9 : yard.half * 0.92);
  const cloths = Math.max(4, Math.round((foot.half * 2) / CLOTH_WIDTH));

  switch (yard.state) {
    case "set":
      squareSail(b, frame, head, foot, { paint: rig.paint, cloths, reefs: yard.reefs });
      return;
    case "clued":
      cluedUpSail(b, frame, head, yard.y - footY, rig.paint);
      return;
    case "furled": {
      const arm = times(frame.along, yard.half * 0.88);
      const above = plus(hang.centre, [0, 0.28, 0]);
      furledSail(b, minus(above, arm), plus(above, arm), 0.3, rig.paint);
      return;
    }
    case "bare":
      return;
  }
}

function squareRig(b: Builder, rig: SquareMast) {
  const frame = bracedYard(rig.brace);

  rig.yards.forEach((yard, i) => {
    const { centre } = hangFrom(rig, frame, yard.y, yard.half);
    const arm = times(frame.along, yard.half);
    const ends = [minus(centre, arm), plus(centre, arm)];
    spar(b, ends[0], ends[1], 0.075 + yard.half * 0.018, 0.45);
    yardSail(b, rig, frame, i);

    const liftY = Math.min(yard.y + yard.half * 0.42, rig.mast.head);
    ends.forEach((end) => b.rope(end, onMast(rig.mast, liftY)));
  });
}

/** Ropes that swing the yards, led aft from their ends to another mast or the rail. */
function braces(b: Builder, rig: SquareMast, lead: (yard: Yard, side: Side) => Vec) {
  if (!b.detail.fine) {
    return;
  }
  const frame = bracedYard(rig.brace);

  for (const yard of rig.yards) {
    const { centre } = hangFrom(rig, frame, yard.y, yard.half);
    SIDES.forEach((side) => b.rope(plus(centre, times(frame.along, side * yard.half)), lead(yard, side)));
  }
}

type GaffSail = {
  mast: Mast;
  throat: number;
  tack: number;
  peak: Vec;
  clew: Vec;
  depth: number;
  cut: SailCut;
};

function gaffRig(b: Builder, g: GaffSail) {
  const throat = onMast(g.mast, g.throat);
  const tack = onMast(g.mast, g.tack);
  const aft = (p: Vec): Vec => [p[0] - g.mast.radius * 1.2, p[1], p[2]];
  const beyond = (from: Vec, to: Vec) => mix(from, to, 1.06);

  quadSail(b, { luffHead: aft(throat), leechHead: g.peak, luffFoot: aft(tack), leechFoot: g.clew }, g.depth, g.cut);
  spar(b, plus(throat, [0, 0.12, 0]), plus(beyond(throat, g.peak), [0, 0.12, 0]), 0.12);
  spar(b, plus(tack, [0, -0.14, 0]), plus(beyond(tack, g.clew), [0, -0.14, 0]), 0.14);

  const masthead = onMast(g.mast, Math.min(g.mast.head, g.throat + size(minus(g.peak, throat)) * 0.75));
  b.rope(masthead, g.peak);
  b.rope(masthead, mix(throat, g.peak, 0.5));
}

// Full rigged ship

const SHIP_HULL: Hull = {
  stern: -13,
  bow: 11.4,
  beam: 7,
  draft: 2.2,
  rail: sheer(3.3, 5.5, 4.7),
  bulwark: 0.85,
  rocker: 0.2,
  sternRake: 2.6,
  bowRake: 2.2,
  bowCurve: 2.2,
  sternWidth: 0.72,
  bowWidth: 0,
  tuck: 0.4,
  widest: 0.58,
  fullness: 3.6,
  bilge: 2.7,
  tumblehome: 0.1,
};

const SHIP_BANDS: readonly Band[] = [
  { to: 0.44, rows: 8, paint: PAINT.bottom },
  { to: 0.63, rows: 3, paint: PAINT.tar },
  { to: 0.76, rows: 2, paint: PAINT.paleBand },
  { to: 1, rows: 4, paint: PAINT.tar },
];

const SHIP_BRACE = 0.95;
const SHIP_FORE: Mast = { x: 6.6, foot: 2.4, head: 25.2, radius: 0.29, rake: 0 };
const SHIP_MAIN: Mast = { x: -1.2, foot: 2, head: 28, radius: 0.32, rake: 0.012 };
const SHIP_MIZZEN: Mast = { x: -8.3, foot: 3, head: 21.6, radius: 0.23, rake: 0.03 };

const SHIP_FORE_RIG: SquareMast = {
  mast: SHIP_FORE,
  brace: SHIP_BRACE,
  courseFoot: 5.4,
  paint: PAINT.canvas,
  yards: [
    { y: 10.4, half: 5.7, state: "set", reefs: [0.2] },
    { y: 16.2, half: 4.5, state: "set", reefs: [0.16, 0.32, 0.48] },
    { y: 20.4, half: 3.2, state: "set" },
    { y: 23.2, half: 2, state: "set" },
  ],
};

const SHIP_MAIN_RIG: SquareMast = {
  mast: SHIP_MAIN,
  brace: SHIP_BRACE,
  courseFoot: 5.6,
  paint: PAINT.canvas,
  yards: [
    { y: 11.4, half: 6.4, state: "clued" },
    { y: 17.9, half: 5.1, state: "set", reefs: [0.16, 0.32, 0.48] },
    { y: 22.6, half: 3.6, state: "set" },
    { y: 25.8, half: 2.4, state: "set" },
  ],
};

const SHIP_MIZZEN_RIG: SquareMast = {
  mast: SHIP_MIZZEN,
  brace: SHIP_BRACE,
  courseFoot: 6,
  paint: PAINT.canvas,
  yards: [
    { y: 10.2, half: 4.1, state: "bare" },
    { y: 15, half: 3.2, state: "set", reefs: [0.2, 0.4] },
    { y: 18.6, half: 2.2, state: "set" },
  ],
};

const SHIP_SPRIT: readonly Vec[] = [
  [9.6, 4.3, 0],
  [14.6, 6.8, 0],
  [17.8, 8.7, 0],
];

function shipHead(b: Builder) {
  b.board([[9.2, -1.9], [10.6, 0], [12.9, 3.6], [13.6, 5.1], [12.6, 4.9], [10.8, 3.6], [9.2, 0]], 0, 0.3, PAINT.tar);

  if (b.detail.fine) {
    SIDES.forEach((side) => {
      b.tube([[13.4, 4.9, 0], [12, 4.2, side * 0.7], [10.4, 4.1, side * 2.1]], 0.08, PAINT.paleBand, 4);
      b.tube([[13, 4, 0], [11.8, 3.2, side * 0.6], [10.4, 2.9, side * 1.9]], 0.08, PAINT.paleBand, 4);
    });
    person(b, [13.7, 4.4, 0], 1.3);
  }
}

function shipStern(b: Builder) {
  const h = SHIP_HULL;
  sternPatch(b, h, [-0.94, 0.94], [0.63, 0.92], PAINT.paleBand);
  const lifted: Hull = { ...h, stern: h.stern - PROUD };
  sternWindows(b, lifted, 6, 0.86, [0.79, 0.89]);
  sternWindows(b, lifted, 6, 0.84, [0.66, 0.75]);

  for (const side of SIDES) {
    quarterGallery(b, h, side);
  }
  b.board([[-10.6, -2.1], [-11.5, -2.1], [-12.1, 2], [-11.6, 2.6], [-11, 2]], 0, 0.24, PAINT.tar);
}

/** The glazed balcony that swells from each corner of the stern. */
function quarterGallery(b: Builder, h: Hull, side: Side) {
  const swell = 0.5;
  const at: SurfaceAt = (u, v) => {
    const t = lerp(0.6, 0.95, v);
    const p = hullPoint(h, lerp(0, 0.13, u), t, side);
    return [p[0], p[1], p[2] + side * swell * Math.sin(Math.PI * lerp(0.35, 1, u)) * Math.sin(Math.PI * lerp(0.05, 0.95, v))];
  };
  b.surface(steps(b.detail.fine ? 8 : 2), steps(b.detail.fine ? 6 : 2), at, PAINT.paleBand);

  if (!b.detail.fine) {
    return;
  }
  for (const u of [0.08, 0.34, 0.6]) {
    b.surface([0, 1], [0, 1], (p, q) => plus(at(u + p * 0.17, 0.5 + q * 0.28), [0, 0, side * PROUD]), PAINT.opening);
  }
}

function shipHeadsails(b: Builder) {
  const cut: SailCut = { paint: PAINT.canvas, cloths: 6 };
  const [, cap, tip] = SHIP_SPRIT;
  const stays: readonly (readonly [Vec, Vec])[] = [
    [onMast(SHIP_FORE, 15.4), cap],
    [onMast(SHIP_FORE, 19.6), mix(cap, tip, 0.55)],
    [onMast(SHIP_FORE, 23), tip],
  ];
  stays.forEach(([head, foot]) => b.rope(head, foot));

  const [inner, outer] = stays;
  jib(b, mix(inner[0], inner[1], 0.14), mix(inner[0], inner[1], 0.95), [9.2, 7, 1.1], cut);
  jib(b, mix(outer[0], outer[1], 0.16), mix(outer[0], outer[1], 0.96), [11.6, 8.4, 1.4], cut);
  b.rope(cap, [10.7, 0.6, 0]);
  b.tube([cap, [14.7, 4.9, 0]], 0.08, PAINT.spar, 4);
  b.rope(tip, [14.7, 4.9, 0]);
  b.rope([14.7, 4.9, 0], [11.6, 3, 0]);
}

function shipStandingRigging(b: Builder) {
  const h = SHIP_HULL;
  shrouds(b, h, SHIP_FORE, 11, 7, 3);
  shrouds(b, h, SHIP_MAIN, 12, 8, 3.4);
  shrouds(b, h, SHIP_MIZZEN, 10.8, 5, 2.2);
  fightingTop(b, SHIP_FORE, 11, 2.5, 17);
  fightingTop(b, SHIP_MAIN, 12, 2.8, 18.8);
  fightingTop(b, SHIP_MIZZEN, 10.8, 1.9, 15.8);
  b.rope(onMast(SHIP_MAIN, 12), [7, 4, 0]);
  b.rope(onMast(SHIP_MAIN, 18.8), onMast(SHIP_FORE, 11.4));
  b.rope(onMast(SHIP_MAIN, 23.6), onMast(SHIP_FORE, 17));
  b.rope(onMast(SHIP_MIZZEN, 10.8), onMast(SHIP_MAIN, 4.2));
  b.rope(onMast(SHIP_MIZZEN, 15.8), onMast(SHIP_MAIN, 11.8));

  if (!b.detail.fine) {
    return;
  }
  for (const mast of [SHIP_FORE, SHIP_MAIN]) {
    for (const side of SIDES) {
      const foot = hullPoint(h, stationAt(h, mast.x - 3.4), 0.95, side);
      b.rope(onMast(mast, 17.4), foot);
      b.rope(onMast(mast, mast.head - 4), foot);
    }
  }
}

function shipDeck(b: Builder) {
  const h = SHIP_HULL;
  hatch(b, h, 2.8, 2.4, 2);
  hatch(b, h, -4.6, 1.8, 1.8);
  b.box([-10.2, deckHeight(h, -10.2), 0], 2.4, 1.1, 2.6, PAINT.house);

  if (!b.detail.fine) {
    return;
  }
  // The longboat, stowed upside down amidships.
  b.surface(
    steps(12),
    steps(6),
    (u, v) => {
      const plump = Math.sin(Math.PI * lerp(0.06, 0.94, u)) ** 0.6;
      const a = Math.PI * v;
      return [lerp(0.4, 5.2, u), deckHeight(h, 2.8) + 0.4 + 0.8 * plump * Math.sin(a), 0.85 * plump * Math.cos(a)];
    },
    PAINT.house,
  );
  crew(b, h, [[4.8, 1.8], [-3, -1.6], [-6.4, 1.7], [-11.6, 1.2], [-11.8, -0.8], [8.6, 0.7]], 1.45);
}

const upperLead = (rail: Vec, mast: Mast) => (yard: Yard, side: Side): Vec =>
  yard.y < 12 ? [rail[0], rail[1], side * rail[2]] : onMast(mast, Math.min(yard.y - 3, mast.head - 0.4));

function buildShip(b: Builder) {
  const h = SHIP_HULL;
  hullWithDeck(b, h, SHIP_BANDS, 0.12);
  moulding(b, h, 0.62, 0.09, PAINT.tar);
  moulding(b, h, 0.77, 0.08, PAINT.tar);
  gunports(b, h, 11, [0.17, 0.87], [0.65, 0.745], 0.72);
  shipHead(b);
  shipStern(b);
  shipDeck(b);

  [SHIP_FORE, SHIP_MAIN, SHIP_MIZZEN].forEach((mast) => pole(b, mast));
  spar(b, SHIP_SPRIT[0], SHIP_SPRIT[1], 0.3, 0.8);
  spar(b, mix(SHIP_SPRIT[0], SHIP_SPRIT[1], 0.82), SHIP_SPRIT[2], 0.14);
  shipStandingRigging(b);

  [SHIP_FORE_RIG, SHIP_MAIN_RIG, SHIP_MIZZEN_RIG].forEach((rig) => squareRig(b, rig));
  braces(b, SHIP_FORE_RIG, upperLead([-0.6, 3.4, 3.2], SHIP_MAIN));
  braces(b, SHIP_MAIN_RIG, upperLead([-10.4, 4.8, 2.8], SHIP_MIZZEN));
  shipHeadsails(b);
  gaffRig(b, {
    mast: SHIP_MIZZEN,
    throat: 9.4,
    tack: 6.1,
    peak: [-13, 12.6, 1],
    clew: [-13.6, 6.7, 1.3],
    depth: 0.8,
    cut: { paint: PAINT.canvas, cloths: 5, reefs: [0.78] },
  });
  flag(b, onMast(SHIP_MAIN, SHIP_MAIN.head), 4.2, 0.55, 0.15, PAINT.flag);
  flag(b, [-13.2, 12.4, 1.1], 2.2, 1.3, 1, PAINT.flag);
}

// Brig

const BRIG_HULL: Hull = {
  stern: -10.2,
  bow: 8.6,
  beam: 5.6,
  draft: 1.8,
  rail: sheer(2.2, 3.1, 3.3),
  bulwark: 0.7,
  rocker: 0.15,
  sternRake: 2.4,
  bowRake: 1.8,
  bowCurve: 1.8,
  sternWidth: 0.62,
  bowWidth: 0,
  tuck: 0.45,
  widest: 0.6,
  fullness: 3.1,
  bilge: 2.4,
  tumblehome: 0.05,
};

const BRIG_BANDS: readonly Band[] = [
  { to: 0.48, rows: 8, paint: PAINT.bottom },
  { to: 0.8, rows: 5, paint: PAINT.plank },
  { to: 0.9, rows: 2, paint: PAINT.paleBand },
  { to: 1, rows: 2, paint: PAINT.tar },
];

const BRIG_BRACE = 0.92;
const BRIG_FORE: Mast = { x: 3.9, foot: 1.5, head: 20.2, radius: 0.24, rake: 0.01 };
const BRIG_MAIN: Mast = { x: -3.3, foot: 1.5, head: 21.8, radius: 0.26, rake: 0.05 };

const BRIG_FORE_RIG: SquareMast = {
  mast: BRIG_FORE,
  brace: BRIG_BRACE,
  courseFoot: 3.8,
  paint: PAINT.oldCanvas,
  yards: [
    { y: 8.6, half: 5, state: "clued" },
    { y: 14.2, half: 3.8, state: "set", reefs: [0.18, 0.38] },
    { y: 18, half: 2.5, state: "set" },
  ],
};

const BRIG_MAIN_RIG: SquareMast = {
  mast: BRIG_MAIN,
  brace: BRIG_BRACE,
  courseFoot: 4,
  paint: PAINT.oldCanvas,
  yards: [
    { y: 9.2, half: 4.8, state: "bare" },
    { y: 15.2, half: 3.8, state: "set", reefs: [0.18, 0.38] },
    { y: 19.4, half: 2.5, state: "furled" },
  ],
};

const BRIG_SPRIT: readonly Vec[] = [
  [7.4, 3, 0],
  [11.2, 4.9, 0],
  [13.8, 6.2, 0],
];

function brigRigging(b: Builder) {
  const h = BRIG_HULL;
  const [heel, cap, tip] = BRIG_SPRIT;
  spar(b, heel, cap, 0.24, 0.8);
  spar(b, mix(heel, cap, 0.8), tip, 0.12);
  shrouds(b, h, BRIG_FORE, 9.2, 5, 2.3);
  shrouds(b, h, BRIG_MAIN, 9.8, 5, 2.3);
  fightingTop(b, BRIG_FORE, 9.2, 1.9, 14.8);
  fightingTop(b, BRIG_MAIN, 9.8, 1.9, 15.8);
  b.rope(onMast(BRIG_MAIN, 9.8), [4.3, 2.4, 0]);
  b.rope(onMast(BRIG_MAIN, 15.8), onMast(BRIG_FORE, 9.4));
  b.rope(cap, [7.8, 0.4, 0]);

  const inner: Vec = onMast(BRIG_FORE, 14);
  const outer: Vec = onMast(BRIG_FORE, 18);
  b.rope(inner, cap);
  b.rope(outer, tip);
  jib(b, mix(outer, tip, 0.18), mix(outer, tip, 0.96), [7.6, 6, 1.1], { paint: PAINT.oldCanvas, cloths: 6 });
}

function buildBrig(b: Builder) {
  const h = BRIG_HULL;
  hullWithDeck(b, h, BRIG_BANDS, 0.1);
  moulding(b, h, 0.79, 0.07, PAINT.tar);
  gunports(b, h, 6, [0.24, 0.76], [0.815, 0.89], 0.42);
  sternWindows(b, h, 4, 0.7, [0.72, 0.88]);
  b.board([[7, -1.6], [8, 0], [9.5, 2.6], [9.9, 3.6], [8.6, 3], [7, 0]], 0, 0.24, PAINT.tar);
  b.board([[-8, -1.7], [-8.8, -1.7], [-9.4, 1.2], [-8.4, 1.4]], 0, 0.2, PAINT.tar);
  hatch(b, h, 0.4, 2, 1.7);
  b.box([-7, deckHeight(h, -7), 0], 2.2, 0.9, 2, PAINT.house);
  crew(b, h, [[2, 1.3], [-5, -1.2], [-8.8, 0.9], [6, 0.4]], 1.4);

  [BRIG_FORE, BRIG_MAIN].forEach((mast) => pole(b, mast));
  brigRigging(b);
  [BRIG_FORE_RIG, BRIG_MAIN_RIG].forEach((rig) => squareRig(b, rig));
  braces(b, BRIG_FORE_RIG, (yard) => onMast(BRIG_MAIN, yard.y - 1.6));
  braces(b, BRIG_MAIN_RIG, (yard) => onMast(BRIG_FORE, yard.y - 2.4));
  gaffRig(b, {
    mast: BRIG_MAIN,
    throat: 8.6,
    tack: 3.6,
    peak: [-9, 12, 1],
    clew: [-11, 4.2, 1.6],
    depth: 1,
    cut: { paint: PAINT.oldCanvas, cloths: 7, reefs: [0.7, 0.85] },
  });
}

// Topsail free schooner, long, low and raked

const SCHOONER_HULL: Hull = {
  stern: -8.8,
  bow: 7.4,
  beam: 4.4,
  draft: 1.5,
  rail: sheer(1.25, 1.9, 2.3, 0.4, 1.9),
  bulwark: 0.4,
  rocker: 0.1,
  sternRake: 2.6,
  bowRake: 3,
  bowCurve: 1.3,
  sternWidth: 0.6,
  bowWidth: 0,
  tuck: 0.55,
  widest: 0.56,
  fullness: 2.3,
  bilge: 2,
  tumblehome: 0,
};

const SCHOONER_BANDS: readonly Band[] = [
  { to: 0.58, rows: 8, paint: PAINT.bottom },
  { to: 0.86, rows: 4, paint: PAINT.tar },
  { to: 1, rows: 2, paint: PAINT.paleBand },
];

const SCHOONER_FORE: Mast = { x: 2.7, foot: 0.9, head: 14.8, radius: 0.22, rake: 0.11 };
const SCHOONER_MAIN: Mast = { x: -2.7, foot: 0.8, head: 16.6, radius: 0.23, rake: 0.13 };

function schoonerSails(b: Builder) {
  const cut: SailCut = { paint: PAINT.canvas, cloths: 7, reefs: [0.68, 0.84] };
  gaffRig(b, { mast: SCHOONER_FORE, throat: 9.8, tack: 2.9, peak: [-2.6, 12.5, 0.8], clew: [-2.4, 3.1, 1], depth: 0.8, cut });
  gaffRig(b, { mast: SCHOONER_MAIN, throat: 9.9, tack: 2.7, peak: [-9, 13.6, 1.1], clew: [-10.4, 3.4, 1.7], depth: 1, cut });

  const topHead = onMast(SCHOONER_MAIN, 16.2);
  jib(b, topHead, onMast(SCHOONER_MAIN, 10.8), [-8.6, 13.9, 1], { paint: PAINT.canvas, cloths: 4 });

  const tip: Vec = [12, 4.3, 0];
  const knee: Vec = [8.7, 3, 0];
  const headsails: readonly (readonly [Vec, Vec, Vec])[] = [
    [onMast(SCHOONER_FORE, 10.4), knee, [3.5, 2.9, 0.8]],
    [onMast(SCHOONER_FORE, 14.2), tip, [6.2, 4.2, 1.1]],
  ];
  for (const [head, foot, clew] of headsails) {
    b.rope(head, foot);
    jib(b, mix(head, foot, 0.1), mix(head, foot, 0.96), clew, { paint: PAINT.canvas, cloths: 5 });
  }
  spar(b, [6, 1.9, 0], tip, 0.17, 0.6);
  b.rope(tip, [6.6, 0.5, 0]);
}

function buildSchooner(b: Builder) {
  const h = SCHOONER_HULL;
  hullWithDeck(b, h, SCHOONER_BANDS, 0.07);
  moulding(b, h, 0.85, 0.05, PAINT.tar);
  b.board([[-7, -1.4], [-7.6, -1.4], [-8, 0.6], [-7.2, 0.8]], 0, 0.16, PAINT.tar);
  hatch(b, h, 0.2, 1.6, 1.3);
  b.box([-5, deckHeight(h, -5), 0], 2, 0.75, 1.7, PAINT.house);
  crew(b, h, [[-7.4, 0.5], [-1.4, -1], [4.6, 0.5]], 1.35);

  [SCHOONER_FORE, SCHOONER_MAIN].forEach((mast) => pole(b, mast));
  shrouds(b, h, SCHOONER_FORE, 10.6, 3, 1.4);
  shrouds(b, h, SCHOONER_MAIN, 10.8, 3, 1.4);
  b.rope(onMast(SCHOONER_FORE, 14.6), onMast(SCHOONER_MAIN, 16.2));
  schoonerSails(b);
  flag(b, onMast(SCHOONER_MAIN, SCHOONER_MAIN.head), 1.9, 0.6, 0.4, PAINT.flag);
}

// Chinese junk

const JUNK_HULL: Hull = {
  stern: -11,
  bow: 10.4,
  beam: 6.6,
  draft: 1.6,
  rail: sheer(2.3, 6.4, 4.7, 0.6, 2),
  bulwark: 0.7,
  rocker: 0.7,
  sternRake: 2.4,
  bowRake: 3.4,
  bowCurve: 1.5,
  sternWidth: 0.74,
  bowWidth: 0.46,
  tuck: 0.25,
  widest: 0.48,
  fullness: 2.6,
  bilge: 2.8,
  tumblehome: 0.03,
};

const JUNK_BANDS: readonly Band[] = [
  { to: 0.44, rows: 8, paint: timber(0.7, CREAM) },
  { to: 0.8, rows: 6, paint: PAINT.plank },
  { to: 0.92, rows: 2, paint: PAINT.red },
  { to: 1, rows: 2, paint: PAINT.tar },
];

type BattenSail = {
  mast: Mast;
  foot: number;
  /** Height of the front of the yard, and how much higher its after end is. */
  head: number;
  peak: number;
  /** How far the sail reaches ahead of its mast, and its full breadth at the foot. */
  lead: number;
  chord: number;
  /** Breadth left at the yard, as a share of the foot. */
  taper: number;
  battens: number;
  paint: Paint;
};

const BATTEN_SWING = 0.2;
const BATTEN_LIFT = 0.05;
const BATTEN_RIPPLE = 0.08;
const BATTEN_RADIUS = 0.085;
// Battens count as cloth so that the shader sways them with the sail. As spars they would sink behind it.
const BATTEN_PAINT: Paint = { ...PAINT.spar, tone: 0.12, part: PART.cloth };

/** u runs from the front edge to the back edge, v from the foot to the yard. */
function battenSheet(j: BattenSail): SurfaceAt {
  return (u, v) => {
    const between = Math.abs(Math.sin(Math.PI * j.battens * v));
    const swell = 1 + 0.1 * Math.sin(Math.PI * Math.min(1, v * 1.15));
    const breadth = j.chord * lerp(1, j.taper, v ** 1.8) * swell - 0.035 * j.chord * between * u;
    const lead = j.lead * (1 - 0.35 * v) - 0.03 * j.chord * between * (1 - u);
    const run = u * breadth;
    const y = lerp(j.foot, j.head, v) + u * lerp(BATTEN_LIFT * j.chord, j.peak, v ** 1.6);
    const mast = onMast(j.mast, y)[0];
    const belly = Math.sin(Math.PI * u ** 0.8) * (0.055 * j.chord + BATTEN_RIPPLE * between);
    return [mast + lead - run * Math.cos(BATTEN_SWING), y, 0.32 + run * Math.sin(BATTEN_SWING) + belly];
  };
}

function battenSail(b: Builder, j: BattenSail) {
  const at = battenSheet(j);
  const { tone } = j.paint;
  const cuts = b.detail.fine ? 4 : 1;
  const heights = steps(j.battens * cuts);
  // Matting is laid in panels, and alternate panels catch the light differently.
  const panelTone: SurfaceTone = (u, v) => tone + 0.06 * Math.sin(Math.PI * j.battens * v) - 0.05 * Math.cos(u * 9);
  // Battens reuse these cuts, so they lie in the cloth and show on both faces.
  const across = steps(b.detail.fine ? 12 : 4);
  b.surface(across, heights, at, j.paint, panelTone);

  for (const i of count(j.battens + 1)) {
    const v = i / j.battens;
    const isYard = i === j.battens;
    const line = across.map((u) => plus(at(u, v), [0, 0, 0.03]));
    const ends = [mix(line[1], line[0], 1.06), ...line.slice(1, -1), mix(line[line.length - 2], line[line.length - 1], 1.06)];
    b.tube(ends, isYard ? 0.13 : BATTEN_RADIUS, isYard ? PAINT.spar : BATTEN_PAINT, b.detail.fine ? 5 : ROPE_SIDES);
  }
}

/** One line from the back of every batten, gathered to a single sheet. */
function battenSheets(b: Builder, j: BattenSail, gather: Vec, deckEnd: Vec) {
  const at = battenSheet(j);
  const lines = b.detail.fine ? j.battens : Math.min(3, j.battens);
  count(lines).forEach((i) => b.rope(at(1, i / lines), gather));
  b.rope(gather, deckEnd);
}

const JUNK_FORE: Mast = { x: 7.4, foot: 2.6, head: 13.8, radius: 0.24, rake: -0.14 };
const JUNK_MAIN: Mast = { x: 1, foot: 1.6, head: 21.6, radius: 0.34, rake: -0.02 };
const JUNK_MIZZEN: Mast = { x: -8.6, foot: 4.4, head: 14.2, radius: 0.22, rake: 0.05 };

const JUNK_SAILS: readonly BattenSail[] = [
  { mast: JUNK_FORE, foot: 5.4, head: 10.6, peak: 2.6, lead: 1.4, chord: 5, taper: 0.62, battens: 6, paint: PAINT.matSail },
  { mast: JUNK_MAIN, foot: 4.8, head: 15.6, peak: 5, lead: 2.4, chord: 9.2, taper: 0.62, battens: 10, paint: PAINT.matSail },
  { mast: JUNK_MIZZEN, foot: 8, head: 11.6, peak: 2, lead: 0.9, chord: 3.5, taper: 0.64, battens: 5, paint: PAINT.matSail },
];

/** A disc painted on the side of the hull. */
function sideDisc(b: Builder, h: Hull, side: Side, s: number, t: number, radius: number, lift: number, paint: Paint) {
  const length = h.bow - h.stern;
  const depth = h.rail(s) - keelAt(h, s);
  const slope = unit(minus(hullPoint(h, s + 0.02, t, side), hullPoint(h, s - 0.02, t, side)));
  const out: Vec = [-slope[2] * side * Math.sign(slope[0]), 0, Math.abs(slope[0]) * side];
  const at: SurfaceAt = (u, v) => {
    const a = u * TAU;
    const ds = (Math.cos(a) * radius * v) / length;
    const dt = (Math.sin(a) * radius * v) / depth;
    return plus(hullPoint(h, s + ds, t + dt, side), times(out, lift));
  };
  b.surface(steps(b.detail.fine ? 20 : 6), steps(b.detail.fine ? 4 : 1), at, paint);
}

function junkPaintwork(b: Builder) {
  const h = JUNK_HULL;

  for (const side of SIDES) {
    sideDisc(b, h, side, 0.87, 0.7, 0.95, 0.05, PAINT.opening);
    sideDisc(b, h, side, 0.87, 0.7, 0.82, 0.09, PAINT.white);
    sideDisc(b, h, side, 0.875, 0.7, 0.36, 0.13, PAINT.opening);
  }
  sternPatch(b, h, [-0.86, 0.86], [0.55, 0.92], PAINT.paleBand);
  const lifted: Hull = { ...h, stern: h.stern - PROUD };
  sternPatch(b, lifted, [-0.24, 0.24], [0.6, 0.86], PAINT.red);
  sternPatch(b, lifted, [-0.74, -0.36], [0.64, 0.84], PAINT.opening);
  sternPatch(b, lifted, [0.36, 0.74], [0.64, 0.84], PAINT.opening);
}

function junkHouses(b: Builder) {
  const h = JUNK_HULL;
  const poop = deckHeight(h, -6);
  b.box([-5.6, poop - 0.8, 0], 3.4, 2.1, 3.6, PAINT.house);
  barrelRoof(b, [-7.5, -3.7], poop + 1.3, 2.1, 0.6, PAINT.thatch);
  hatch(b, h, 4.2, 2, 2);
  hatch(b, h, -1.6, 1.8, 2);
  balustrade(b, h, 0.24, 0.9, 9);
  crew(b, h, [[-9.8, 0.8], [2.6, -1.7], [6, 1], [-2.8, 1.8]], 1.4);
}

/** A mat roof bent over hoops. */
function barrelRoof(b: Builder, x: readonly [number, number], y: number, half: number, rise: number, paint: Paint) {
  const arc = (k: number, u: number, lift = 0): Vec => [
    lerp(x[0], x[1], u),
    y + (rise + lift) * Math.sin(Math.PI * k),
    (half + lift) * Math.cos(Math.PI * k),
  ];
  const ribs = b.detail.fine ? 6 : 1;
  const bends = steps(b.detail.fine ? 14 : 5);
  b.surface([0, 1], bends, (u, v) => arc(v, u), paint);

  for (const i of count(ribs + 1)) {
    b.tube(bends.map((k) => arc(k, i / ribs, 0.02)), 0.045, PAINT.rail, ROPE_SIDES);
  }
}

function buildJunk(b: Builder) {
  const h = JUNK_HULL;
  hullWithDeck(b, h, JUNK_BANDS, 0.13);
  moulding(b, h, 0.8, 0.1, PAINT.tar);
  moulding(b, h, 0.6, 0.09, PAINT.tar);
  junkPaintwork(b);
  junkHouses(b);
  b.board([[-8.3, -1.5], [-11.4, -1.5], [-11.8, 0.8], [-11.2, 3.8], [-10.5, 3.8], [-9.5, 0.8]], 0, 0.24, PAINT.plank);

  [JUNK_FORE, JUNK_MAIN, JUNK_MIZZEN].forEach((mast) => pole(b, mast));
  JUNK_SAILS.forEach((j) => battenSail(b, j));
  battenSheets(b, JUNK_SAILS[0], [2.2, 5.4, 1.2], [1.8, 2.4, 1]);
  battenSheets(b, JUNK_SAILS[1], [-8, 8.4, 2], [-7.6, 5, 1.6]);
  battenSheets(b, JUNK_SAILS[2], [-12, 8.6, 0.8], [-11, 7.2, 0.6]);
  flag(b, onMast(JUNK_MAIN, JUNK_MAIN.head), 4.4, 0.7, 0.1, PAINT.flag);
  flag(b, onMast(JUNK_MIZZEN, JUNK_MIZZEN.head), 1.8, 0.9, 0.5, PAINT.flag);
}

// Bugis trader

const PRAHU_HULL: Hull = {
  stern: -8.2,
  bow: 8.2,
  beam: 4.6,
  draft: 1.2,
  rail: sheer(1.5, 3.5, 3.5, 0.52, 2.4),
  bulwark: 0.4,
  rocker: 0.5,
  sternRake: 2.2,
  bowRake: 3.6,
  bowCurve: 1.4,
  sternWidth: 0.3,
  bowWidth: 0,
  tuck: 0.4,
  widest: 0.5,
  fullness: 2.3,
  bilge: 2.1,
  tumblehome: 0,
};

const PRAHU_BANDS: readonly Band[] = [
  { to: 0.5, rows: 7, paint: timber(0.66, CREAM) },
  { to: 0.84, rows: 4, paint: PAINT.plank },
  { to: 1, rows: 2, paint: PAINT.tar },
];

/** A canted rectangle of matting between two long spars, the front corner hauled down. */
type CantedSail = { front: Vec; length: number; depth: number; tilt: number; swing: number };

function cantedCorners(c: CantedSail): Quad {
  const along: Vec = [-Math.cos(c.tilt) * Math.cos(c.swing), Math.sin(c.tilt), Math.cos(c.tilt) * Math.sin(c.swing)];
  const down: Vec = [-Math.sin(c.tilt) * c.depth, -Math.cos(c.tilt) * c.depth, 0.1 * c.depth];
  const back = plus(c.front, times(along, c.length));
  return { luffHead: c.front, leechHead: back, luffFoot: plus(c.front, down), leechFoot: plus(back, down) };
}

function cantedRig(b: Builder, c: CantedSail, mastHead: Vec, sheetTo: Vec) {
  const q = cantedCorners(c);
  quadSail(b, q, c.depth * 0.2, { paint: PAINT.tanSail, cloths: Math.round(c.length / 0.9) });
  spar(b, mix(q.leechHead, q.luffHead, 1.05), mix(q.luffHead, q.leechHead, 1.05), 0.12);
  spar(b, mix(q.leechFoot, q.luffFoot, 1.05), mix(q.luffFoot, q.leechFoot, 1.05), 0.1);
  b.rope(mastHead, mix(q.luffHead, q.leechHead, 0.45));
  b.rope(q.leechFoot, sheetTo);
  b.rope(q.leechHead, sheetTo);
}

/** Three legs lashed at the head, the mast of the archipelago, which needs no shrouds. */
function tripod(b: Builder, foot: Vec, head: Vec, spread: number, radius: number) {
  const feet: Vec[] = [
    [foot[0] + spread * 0.9, foot[1], 0],
    [foot[0] - spread * 0.4, foot[1], spread * 0.62],
    [foot[0] - spread * 0.4, foot[1], -spread * 0.62],
  ];
  feet.forEach((p) => b.tube([p, mix(p, head, 1.03)], [radius, radius * 0.7], PAINT.spar));

  if (b.detail.fine) {
    for (let i = 1; i < 9; i++) {
      b.rope(mix(feet[1], head, i / 9), mix(feet[2], head, i / 9));
    }
  }
}

const THATCH_COURSES = 5;

/** A steep palm thatch roof on low walls. */
function thatchedHouse(b: Builder, x: readonly [number, number], y: number, half: number, wall: number, rise: number) {
  const middle = (x[0] + x[1]) / 2;
  const eave = half * 1.22;
  const over = 0.35;
  b.box([middle, y, 0], x[1] - x[0], wall, half * 2, PAINT.house);

  const ridge: readonly [Vec, Vec] = [
    [x[0] - over * 1.7, y + wall + rise * 1.08, 0],
    [x[1] + over * 1.7, y + wall + rise * 1.08, 0],
  ];
  for (const side of SIDES) {
    const low: readonly [Vec, Vec] = [
      [x[0] - over, y + wall - 0.12, side * eave],
      [x[1] + over, y + wall - 0.12, side * eave],
    ];
    b.surface(
      [0, 1],
      steps(b.detail.fine ? THATCH_COURSES * 2 : 1),
      (u, v) => mix(mix(low[0], low[1], u), mix(ridge[0], ridge[1], u), v),
      PAINT.thatch,
      (_, v) => PAINT.thatch.tone + 0.22 * Math.cos(Math.PI * 2 * THATCH_COURSES * v),
    );
  }
  for (const i of [0, 1]) {
    b.face([[x[i], y + wall, half], [x[i], y + wall, -half], [x[i], y + wall + rise, 0]], PAINT.opening);
  }
  b.tube([...ridge], 0.09, PAINT.rail, 4);
}

const PRAHU_MAIN_HEAD: Vec = [1.7, 11.6, 0];
const PRAHU_MIZZEN_HEAD: Vec = [-5.6, 7.6, 0];

function prahuSteering(b: Builder) {
  for (const side of SIDES) {
    const z = side * 1.5;
    b.tube([[-6.2, 4.4, z * 0.9], [-7.2, 0.9, z]], 0.08, PAINT.rail, 5);
    b.board([[-6.9, 1.2], [-7.5, 1.2], [-8.1, -1.1], [-7, -1.1]], z, 0.1, PAINT.plank);
  }
  b.tube([[-6.4, 3.1, -2.1], [-6.4, 3.1, 2.1]], 0.1, PAINT.rail, 5);
}

function buildPrahu(b: Builder) {
  const h = PRAHU_HULL;
  hullWithDeck(b, h, PRAHU_BANDS, 0.09);
  moulding(b, h, 0.83, 0.07, PAINT.tar);
  b.tube([[7.3, 2.5, 0], [8.2, 3.6, 0], [8.7, 4.6, 0], [8.8, 5.5, 0]], [0.26, 0.24, 0.17, 0.07], PAINT.tar);
  b.tube([[-7.7, 2.8, 0], [-8.3, 3.7, 0], [-8.6, 4.7, 0]], [0.22, 0.18, 0.07], PAINT.tar);
  thatchedHouse(b, [-5.2, -0.6], deckHeight(h, -2.8), 1.3, 1.25, 1);
  hatch(b, h, 4.4, 1.2, 1.2);
  prahuSteering(b);
  crew(b, h, [[-6.6, 0.4], [3.4, -0.9], [6, 0.2]], 1.35);

  tripod(b, [1.6, 1.1, 0], PRAHU_MAIN_HEAD, 1.5, 0.15);
  tripod(b, [-5.9, 1.9, 0], PRAHU_MIZZEN_HEAD, 0.8, 0.1);
  cantedRig(b, { front: [6.8, 7.4, 0.8], length: 12.4, depth: 5.6, tilt: 0.56, swing: 0.16 }, PRAHU_MAIN_HEAD, [-7.4, 3.2, 1]);
  cantedRig(b, { front: [-3.7, 5.6, 0.6], length: 5.6, depth: 2.7, tilt: 0.5, swing: 0.1 }, PRAHU_MIZZEN_HEAD, [-8.2, 3.4, -0.4]);
  spar(b, [6.6, 2.6, 0], [10.2, 4.6, 0], 0.12);
  b.rope([10.2, 4.6, 0], PRAHU_MAIN_HEAD);
}

// Lugger

const LUGGER_HULL: Hull = {
  stern: -6,
  bow: 6,
  beam: 3.6,
  draft: 0.9,
  rail: sheer(1.15, 2.1, 2.1, 0.5, 2.1),
  bulwark: 0.4,
  rocker: 0.25,
  sternRake: 0.8,
  bowRake: 1.4,
  bowCurve: 1.6,
  sternWidth: 0.6,
  bowWidth: 0,
  tuck: 0.35,
  widest: 0.5,
  fullness: 2.5,
  bilge: 2.1,
  tumblehome: 0,
};

const LUGGER_BANDS: readonly Band[] = [
  { to: 0.5, rows: 6, paint: PAINT.bottom },
  { to: 0.86, rows: 4, paint: PAINT.plank },
  { to: 1, rows: 2, paint: PAINT.paleBand },
];

const LUGGER_MAIN: Mast = { x: -0.4, foot: 0.7, head: 11.2, radius: 0.15, rake: 0.05 };
const LUGGER_FORE: Mast = { x: 4, foot: 0.9, head: 7.6, radius: 0.12, rake: 0.02 };

/** A lug sail hangs from a yard slung by its middle, so part of it stands ahead of the mast. */
function lugSail(b: Builder, m: Mast, q: Quad, cloths: number) {
  quadSail(b, q, 0.55, { paint: PAINT.oldCanvas, cloths, reefs: [0.62, 0.8] }, 0.15);
  spar(b, mix(q.leechHead, q.luffHead, 1.06), mix(q.luffHead, q.leechHead, 1.04), 0.09);
  b.rope(q.leechFoot, [q.leechFoot[0] - 0.6, 1.4, 0.5]);
  // One shroud to windward. The lee side is left clear for the sail.
  b.rope(onMast(m, m.head), hullPoint(LUGGER_HULL, stationAt(LUGGER_HULL, m.x - 0.9), 1, -1));
}

function buildLugger(b: Builder) {
  const h = LUGGER_HULL;
  hullWithDeck(b, h, LUGGER_BANDS, 0.06);
  barrelRoof(b, [-4.4, -1.7], deckHeight(h, -3) + 0.35, 1.15, 0.95, PAINT.thatch);
  b.board([[-5.2, -0.8], [-6, -0.8], [-6.4, 1.4], [-5.9, 1.4]], 0, 0.12, PAINT.plank);
  crew(b, h, [[-5.1, 0.3], [1.8, -0.4]], 1.3);

  pole(b, LUGGER_MAIN);
  pole(b, LUGGER_FORE);
  lugSail(
    b,
    LUGGER_MAIN,
    { luffHead: [1, 8, 0.2], leechHead: [-3.6, 11.3, 0.6], luffFoot: [1.2, 2.5, 0.2], leechFoot: [-4.8, 3, 1] },
    7,
  );
  lugSail(
    b,
    LUGGER_FORE,
    { luffHead: [5, 5.7, 0.2], leechHead: [2.1, 7.8, 0.4], luffFoot: [5.3, 2.4, 0.2], leechFoot: [1.5, 2.7, 0.7] },
    5,
  );
}

// Sampan

const SAMPAN_HULL: Hull = {
  stern: -3.5,
  bow: 3.5,
  beam: 1.9,
  draft: 0.5,
  rail: sheer(0.5, 1.35, 1.05, 0.55, 2),
  bulwark: 0.24,
  rocker: 0.42,
  sternRake: 0.7,
  bowRake: 1.1,
  bowCurve: 1.2,
  sternWidth: 0.62,
  bowWidth: 0.3,
  tuck: 0.1,
  widest: 0.45,
  fullness: 2.3,
  bilge: 2.6,
  tumblehome: 0,
};

const SAMPAN_BANDS: readonly Band[] = [
  { to: 0.55, rows: 5, paint: PAINT.bottom },
  { to: 1, rows: 5, paint: PAINT.plank },
];

const OARSMAN = 1.5;

function buildSampan(b: Builder) {
  const h = SAMPAN_HULL;
  hullWithDeck(b, h, SAMPAN_BANDS, 0.045);
  barrelRoof(b, [-1.1, 1.5], 0.45, 0.88, 1.1, PAINT.thatch);

  // The oarsman stands at the stern and works one long oar over it.
  const stand: Vec = [-2.2, deckHeight(h, -2.2), 0.1];
  const grip: Vec = [-1.75, stand[1] + 1.05, 0.25];
  const blade: Vec = [-4.9, -0.25, 0.7];
  person(b, stand, OARSMAN, grip);
  sunHat(b, stand, OARSMAN);
  b.tube([mix(blade, grip, 1.08), mix(grip, blade, 0.7), blade], [0.035, 0.045, 0.1], PAINT.spar, 5);
}

// The fleet

const BUILDERS: Record<Rig, (b: Builder) => void> = {
  ship: buildShip,
  brig: buildBrig,
  schooner: buildSchooner,
  junk: buildJunk,
  prahu: buildPrahu,
  lugger: buildLugger,
  sampan: buildSampan,
};

function sculpt(build: (b: Builder) => void, detail: Detail) {
  const b = new Builder(detail);
  build(b);
  return b.finish();
}

function modelOf(build: (b: Builder) => void): RigModel {
  const near = sculpt(build, NEAR);
  const far = sculpt(build, FAR);
  const bounds = new THREE.Box3().setFromBufferAttribute(near.getAttribute("position") as THREE.BufferAttribute);

  return {
    near,
    far,
    length: bounds.max.x - bounds.min.x,
    height: bounds.max.y,
    draft: -bounds.min.y,
  };
}

export function buildFleet(): Record<Rig, RigModel> {
  return {
    ship: modelOf(BUILDERS.ship),
    brig: modelOf(BUILDERS.brig),
    schooner: modelOf(BUILDERS.schooner),
    junk: modelOf(BUILDERS.junk),
    prahu: modelOf(BUILDERS.prahu),
    lugger: modelOf(BUILDERS.lugger),
    sampan: modelOf(BUILDERS.sampan),
  };
}
