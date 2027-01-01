import {
  Builder,
  clamp01,
  count,
  lerp,
  minus,
  mix,
  type Paint,
  PAINT,
  PART,
  plus,
  ROPE_SIDES,
  type Side,
  SIDES,
  size,
  steps,
  type SurfaceAt,
  type SurfaceTone,
  times,
  unit,
  type Vec,
} from "./mesh";
import { smooth } from "./random";

// Hulls, crew, spars and sails, which the rigs are put together from.

// Hulls

/** Lengthwise position `s` runs 0 at the stern to 1 at the bow, height `t` runs 0 at the keel to 1 at the rail. */
export type Hull = {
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

export type Band = { to: number; rows: number; paint: Paint };

const FINE_ENTRY = 1.5;
const RUN_LOW = 1.5;
const RUN_HIGH = 2.6;
const STERN_CURVE = 1.6;

export function sheer(low: number, stern: number, bow: number, lowest = 0.55, power = 2.2) {
  return (s: number) => {
    if (s < lowest) {
      return lerp(low, stern, Math.pow(1 - s / lowest, power));
    }
    return lerp(low, bow, Math.pow((s - lowest) / (1 - lowest), power));
  };
}

export const keelAt = (h: Hull, s: number) => -h.draft + h.rocker * Math.pow(Math.abs(2 * s - 1), 4);
export const stationAt = (h: Hull, x: number) => clamp01((x - h.stern) / (h.bow - h.stern));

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

export function hullPoint(h: Hull, s: number, t: number, across: number): Vec {
  const aftX = h.stern + h.sternRake * Math.pow(1 - t, STERN_CURVE);
  const foreX = h.bow - h.bowRake * Math.pow(1 - t, h.bowCurve);
  return [lerp(aftX, foreX, s), lerp(keelAt(h, s), h.rail(s), t), across * halfBreadth(h, s, t)];
}

const heightShare = (h: Hull, s: number, y: number) => clamp01((y - keelAt(h, s)) / (h.rail(s) - keelAt(h, s)));
export const deckHeight = (h: Hull, x: number) => h.rail(stationAt(h, x)) - h.bulwark;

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

export function moulding(b: Builder, h: Hull, t: number, radius: number, paint: Paint, from = 0, to = 1) {
  const stations = steps(b.detail.stations).map((s) => lerp(from, to, s));

  for (const side of SIDES) {
    const line = stations.map((s) => hullPoint(h, s, t, side));
    b.tube(line, radius, paint, b.detail.fine ? 5 : ROPE_SIDES);
  }
}

function deck(b: Builder, h: Hull, paint: Paint = PAINT.deck) {
  b.surface(steps(b.detail.stations), [0, 1], (s, v) => deckPoint(h, s, 2 * v - 1), paint);
}

export function hullWithDeck(b: Builder, h: Hull, bands: readonly Band[], railRadius: number) {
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

export const PROUD = 0.05;

/** A painted patch lying just outside the planking, such as a gunport. */
function sidePatch(b: Builder, h: Hull, side: Side, s: readonly [number, number], t: readonly [number, number], paint: Paint) {
  const lift: Vec = [0, 0, side * PROUD];
  b.surface([0, 1], [0, 1], (u, v) => plus(hullPoint(h, lerp(s[0], s[1], u), lerp(t[0], t[1], v), side), lift), paint);
}

export function sternPatch(b: Builder, h: Hull, across: readonly [number, number], t: readonly [number, number], paint: Paint) {
  const lift: Vec = [-PROUD, 0, 0];
  b.surface([0, 1], [0, 1], (u, v) => plus(hullPoint(h, 0, lerp(t[0], t[1], v), lerp(across[0], across[1], u)), lift), paint);
}

export function gunports(b: Builder, h: Hull, ports: number, s: readonly [number, number], t: readonly [number, number], width: number) {
  const half = width / 2 / (h.bow - h.stern);

  for (const side of SIDES) {
    for (const i of count(ports)) {
      const centre = lerp(s[0], s[1], i / (ports - 1));
      sidePatch(b, h, side, [centre - half, centre + half], t, PAINT.opening);
    }
  }
}

export function sternWindows(b: Builder, h: Hull, windows: number, reach: number, t: readonly [number, number]) {
  const pitch = (2 * reach) / windows;

  for (const i of count(windows)) {
    const left = -reach + i * pitch;
    sternPatch(b, h, [left + pitch * 0.16, left + pitch * 0.84], t, PAINT.opening);
  }
}

export function hatch(b: Builder, h: Hull, x: number, length: number, width: number) {
  const y = deckHeight(h, x) - 0.05;
  b.box([x, y, 0], length, 0.4, width, PAINT.rail);
  b.box([x, y + 0.4, 0], length * 0.86, 0.04, width * 0.84, PAINT.opening);
}

/** Posts and a top rail that carry a stern higher than its planking. */
export function balustrade(b: Builder, h: Hull, from: number, height: number, posts: number) {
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

export function person(b: Builder, foot: Vec, height: number, hands?: Vec) {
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
export function sunHat(b: Builder, foot: Vec, height: number) {
  const up = (k: number): Vec => [foot[0], foot[1] + height * k, foot[2]];
  b.tube([up(0.93), up(1.09)], [height * 0.2, 0], PAINT.house, 8);
}

export function crew(b: Builder, h: Hull, places: readonly (readonly [number, number])[], height: number) {
  if (!b.detail.fine) {
    return;
  }
  for (const [x, z] of places) {
    person(b, [x, deckHeight(h, x), z], height);
  }
}

// Masts, spars and standing rigging

export type Mast = { x: number; foot: number; head: number; radius: number; /** Lean aft for each unit of height. */ rake: number };

export const onMast = (m: Mast, y: number): Vec => [m.x - m.rake * (y - m.foot), y, 0];

export function pole(b: Builder, m: Mast) {
  const heights = [m.foot, lerp(m.foot, m.head, 0.5), m.head];
  b.tube(heights.map((y) => onMast(m, y)), [m.radius, m.radius * 0.8, m.radius * 0.35], PAINT.spar);
  b.tube([onMast(m, m.head), onMast(m, m.head + m.radius * 0.9)], [m.radius * 0.7, 0], PAINT.spar, 4);
}

/** A spar that is thickest a little way in from each end. */
export function spar(b: Builder, from: Vec, to: Vec, radius: number, ends = 0.5) {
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

export function shrouds(b: Builder, h: Hull, m: Mast, y: number, ropes: number, spread: number) {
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
export function fightingTop(b: Builder, m: Mast, y: number, width: number, upperY: number) {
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

export type SailCut = {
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

export type Quad = { luffHead: Vec; leechHead: Vec; luffFoot: Vec; leechFoot: Vec };

/** A four cornered sail filling to one side, for gaffs, lugs and the canted sails of the archipelago. */
export function quadSail(b: Builder, q: Quad, depth: number, cut: SailCut, roach = 0) {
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
export function jib(b: Builder, stayHead: Vec, stayFoot: Vec, clew: Vec, cut: SailCut) {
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

export function flag(b: Builder, hoist: Vec, length: number, height: number, tip: number, paint: Paint) {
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
export type Yard = { y: number; half: number; state: YardState; reefs?: readonly number[] };

export type SquareMast = {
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

export function squareRig(b: Builder, rig: SquareMast) {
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
export function braces(b: Builder, rig: SquareMast, lead: (yard: Yard, side: Side) => Vec) {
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

export function gaffRig(b: Builder, g: GaffSail) {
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
