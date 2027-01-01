import * as THREE from "three";
import { buildJunk, buildLugger, buildPrahu, buildSampan } from "./eastern";
import { Builder, type Detail, FAR, NEAR } from "./mesh";
import type { Rig } from "./roads";
import { buildBrig, buildSchooner, buildShip } from "./western";

// The vessels in Singapore roads, 1828, built in code. The bow points to +x, y = 0 is the waterline and
// z runs across the deck. The engraving shader reads three things besides shape: how light a surface is
// (aTone), what it is made of (aPart) and the tint of the paper under it (aWash).

export type RigModel = {
  /** The finely cut hull, built the first time it is asked for. */
  near: () => THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  length: number;
  height: number;
  draft: number;
};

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
  const far = sculpt(build, FAR);
  // The two cuts take their size from the same drawing, so the plain one is enough to measure.
  const bounds = new THREE.Box3().setFromBufferAttribute(far.getAttribute("position") as THREE.BufferAttribute);
  let near: THREE.BufferGeometry | null = null;

  return {
    near: () => (near ??= sculpt(build, NEAR)),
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
