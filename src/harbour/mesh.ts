import * as THREE from "three";

// The mesh under construction: paints, vectors and the builder every hull, spar and sail goes into.
// The bow points to +x, y = 0 is the waterline and z runs across the deck.

export type Vec = readonly [number, number, number];
export type Side = 1 | -1;
export type Paint = { tone: number; part: number; wash: Vec };
export type SurfaceAt = (u: number, v: number) => Vec;

/** The values the shader expects in aPart. */
export const PART = { timber: 0, cloth: 1, spar: 2 } as const;

export const SIDES: readonly Side[] = [1, -1];

const OAK: Vec = [0.92, 0.82, 0.68];
export const CREAM: Vec = [0.98, 0.92, 0.77];
const COPPER: Vec = [0.86, 0.72, 0.58];
const CANVAS: Vec = [1, 0.96, 0.88];
const MATTING: Vec = [0.98, 0.88, 0.7];
const VERMILION: Vec = [0.93, 0.66, 0.52];

export const timber = (tone: number, wash: Vec = OAK): Paint => ({ tone, part: PART.timber, wash });
const cloth = (tone: number, wash: Vec = CANVAS): Paint => ({ tone, part: PART.cloth, wash });

export const PAINT = {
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

export type Detail = {
  fine: boolean;
  /** Cuts along the length of a hull. */
  stations: number;
  /** Multiplies the rows asked for in each hull band. */
  rowScale: number;
  sparSides: number;
  ropeRadius: number;
};

// Far ropes are cut thicker than life so that a pixel can still catch them.
export const NEAR: Detail = { fine: true, stations: 52, rowScale: 1, sparSides: 8, ropeRadius: 0.034 };
export const FAR: Detail = { fine: false, stations: 13, rowScale: 0.34, sparSides: 3, ropeRadius: 0.05 };

export const ROPE_SIDES = 3;
export const TAU = Math.PI * 2;

// Numbers and vectors

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const size = (a: Vec) => Math.hypot(a[0], a[1], a[2]);

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function unit(a: Vec): Vec {
  const n = size(a);
  return n > 0 ? times(a, 1 / n) : [0, 1, 0];
}

/** `count + 1` even steps from 0 to 1. */
export const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

export const count = (n: number) => Array.from({ length: n }, (_, i) => i);

// The mesh under construction

const SLOPE_STEP = 0.004;
const POLE_NUDGE = 0.03;
const FLAT_AREA = 1e-9;

export class Builder {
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

export type SurfaceTone = (u: number, v: number) => number;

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
