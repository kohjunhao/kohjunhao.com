import { Builder, lerp, mix, PAINT, plus, type Side, SIDES, steps, type SurfaceAt, type Vec } from "./mesh";
import {
  type Band,
  braces,
  crew,
  deckHeight,
  fightingTop,
  flag,
  gaffRig,
  gunports,
  hatch,
  type Hull,
  hullPoint,
  hullWithDeck,
  jib,
  type Mast,
  moulding,
  onMast,
  person,
  pole,
  PROUD,
  type SailCut,
  sheer,
  shrouds,
  spar,
  type SquareMast,
  squareRig,
  stationAt,
  sternPatch,
  sternWindows,
  type Yard,
} from "./rigging";

// The European rigs: the full rigged ship, the brig and the schooner.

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

export function buildShip(b: Builder) {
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

export function buildBrig(b: Builder) {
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

export function buildSchooner(b: Builder) {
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
