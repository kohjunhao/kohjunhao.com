import {
  Builder,
  count,
  CREAM,
  lerp,
  minus,
  mix,
  PAINT,
  type Paint,
  PART,
  plus,
  ROPE_SIDES,
  type Side,
  SIDES,
  steps,
  type SurfaceAt,
  type SurfaceTone,
  TAU,
  timber,
  times,
  unit,
  type Vec,
} from "./mesh";
import {
  balustrade,
  type Band,
  crew,
  deckHeight,
  flag,
  hatch,
  type Hull,
  hullPoint,
  hullWithDeck,
  keelAt,
  type Mast,
  moulding,
  onMast,
  person,
  pole,
  PROUD,
  type Quad,
  quadSail,
  sheer,
  spar,
  stationAt,
  sternPatch,
  sunHat,
} from "./rigging";

// The rigs of these waters: the junk, the Bugis trader, the lugger and the sampan.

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

export function buildJunk(b: Builder) {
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

export function buildPrahu(b: Builder) {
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

export function buildLugger(b: Builder) {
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

export function buildSampan(b: Builder) {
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
