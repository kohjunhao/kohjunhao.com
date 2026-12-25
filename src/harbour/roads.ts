// Where each log entry lies at anchor, and what kind of vessel it is. No three.js here: the tests
// load this file straight into Node.
import type { Kind } from "../content/log.ts";
import { clamp, seeded } from "./random.ts";

export type Rig = "ship" | "brig" | "schooner" | "junk" | "prahu" | "lugger" | "sampan";
export type Size = "small" | "medium" | "large";

/** What the scene knows of a log entry. */
export type VesselEntry = {
  slug: string;
  title: string;
  when: string;
  status: string | null;
  failed: boolean;
  wrecked: boolean;
  kind: Kind;
  size: Size;
};

export type Berth = {
  entry: VesselEntry;
  index: number;
  rig: Rig;
  scale: number;
  x: number;
  z: number;
  heading: number;
  /** 0 to 1, so no two vessels roll together. */
  phase: number;
};

// The rig tells the kind of work. Builds are the most common kind, so their size picks the rig.
const BUILD_RIG: Record<Size, Rig> = { small: "schooner", medium: "brig", large: "ship" };
const KIND_RIG: Record<Exclude<Kind, "build">, Rig> = {
  research: "junk",
  write: "prahu",
  video: "lugger",
  invest: "lugger",
  print: "sampan",
  home: "sampan",
};
const SCALE: Record<Size, number> = { small: 0.88, medium: 1.02, large: 1.2 };
const BUILD_SCALE: Record<Size, number> = { small: 0.86, medium: 0.9, large: 1 };
// The smallest boats are drawn larger than life, or the far ones would be specks.
const SMALL_CRAFT_BOOST: Partial<Record<Rig, number>> = { sampan: 1.45, lugger: 1.2 };

// The wrecks lie in shoal water off the godowns: x, z, heading.
const SHOAL: [x: number, z: number, heading: number][] = [
  [60, -238, 0.5],
  [92, -262, -0.6],
  [128, -300, 0.3],
  [112, -345, -0.35],
  [78, -300, -0.4],
  [150, -352, 0.45],
];

const NEAREST = 246;
const DEPTH = 470;
const DEPTH_CURVE = 1.25;
const HALF_VIEW = 0.47;
const TRIES = 60;
const EYE_HEIGHT = 46;
const SEED = 1828;

function rigFor(entry: VesselEntry): Rig {
  if (entry.kind === "build") {
    return BUILD_RIG[entry.size];
  }
  const rig = KIND_RIG[entry.kind];
  // A wreck shows only its hull, so it needs one large enough to read.
  return entry.wrecked && rig !== "junk" ? "schooner" : rig;
}

/** Newest nearest. Each vessel takes the emptiest of a few spots at its distance. */
export function anchorage(entries: VesselEntry[]): Berth[] {
  const rand = seeded(SEED);
  const seen: [bearing: number, dip: number][] = [];
  let wrecks = 0;

  return entries.map((entry, index) => {
    const rig = rigFor(entry);
    const scale = (entry.kind === "build" ? BUILD_SCALE : SCALE)[entry.size] * (SMALL_CRAFT_BOOST[rig] ?? 1);
    let [x, z, heading] = SHOAL[wrecks % SHOAL.length];

    if (entry.wrecked) {
      wrecks++;
    } else {
      const age = index / Math.max(1, entries.length - 1);
      const distance = NEAREST + Math.pow(age, DEPTH_CURVE) * DEPTH;
      let best = -Infinity;
      for (let t = 0; t < TRIES; t++) {
        const tryZ = -distance - (rand() - 0.5) * 26;
        const bearing = (rand() * 2 - 1) * HALF_VIEW + 0.02;
        const overShoal = tryZ > -390 && bearing > 0.19 && bearing < 0.42;
        if (overShoal) {
          continue;
        }
        const room = seen.reduce(
          (least, [b, dip]) => Math.min(least, Math.hypot(bearing - b, (EYE_HEIGHT / -tryZ - dip) * 2.6)),
          9,
        );
        const behindTrees = Math.max(0, -bearing - 0.16) * 0.1;
        if (room - behindTrees > best) {
          best = room - behindTrees;
          x = -tryZ * Math.tan(bearing);
          z = tryZ;
        }
      }
      heading = (rand() - 0.5) * 1.1 + (rand() < 0.5 ? Math.PI : 0);
    }

    seen.push([Math.atan(x / -z), EYE_HEIGHT / -z]);
    return { entry, index, rig, scale, x, z, heading, phase: rand() };
  });
}

type Afloat = { x: number; z: number; length: number };
/** Where to look at a vessel from, in radians off dead ahead, best first. */
const BEARINGS = [0.35, 0.15, 0.55, -0.05, 0.75, -0.25, 0.95, -0.45, -0.65, -0.85];
const ELBOW_ROOM = 5;

/** The best bearing to see a vessel from, `away` metres off, with no other vessel at or in front of the eye. */
export function clearBearing(target: Afloat, others: Afloat[], away: number) {
  const inward = target.x > 0 ? -1 : 1;
  let best = { bearing: BEARINGS[0] * inward, room: -Infinity };
  for (const turn of BEARINGS) {
    const bearing = turn * inward;
    const [dx, dz] = [Math.sin(bearing), Math.cos(bearing)];
    const room = others.reduce((least, o) => {
      const along = clamp((o.x - target.x) * dx + (o.z - target.z) * dz, 0, away);
      // One level with the subject, or beyond it, hides nothing.
      if (along < target.length / 2) {
        return least;
      }
      return Math.min(least, Math.hypot(target.x + dx * along - o.x, target.z + dz * along - o.z) - o.length / 2);
    }, Infinity);
    if (room > ELBOW_ROOM) {
      return bearing;
    }
    if (room > best.room) {
      best = { bearing, room };
    }
  }
  return best.bearing;
}

const DECK_FULL = 225;

/** A stand-in for how big the work was, from the write-up, for entries that do not say. */
export function guessSize(entry: { deck: string; image?: string; href?: string }): Size {
  const weight = clamp(
    (entry.deck.length / DECK_FULL) * 0.62 + (entry.image ? 0.3 : 0) + (entry.href ? 0.1 : 0),
    0,
    1,
  );
  if (weight > 0.6) {
    return "large";
  }
  return weight > 0.36 ? "medium" : "small";
}
