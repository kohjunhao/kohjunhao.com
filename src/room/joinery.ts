import * as THREE from "three";
import { paneOfGlass, type GlassUniforms } from "./glass";
import { board, solid, type Parts } from "./parts";

/** Half the width of the window bay. */
const HALF_BAY = 0.93;
export const SHELF_WIDTH = 2;
const POST = 0.04;
/** The top of each shelf board, lowest first. */
export const SHELVES = [0.045, 0.39, 0.735];
const TOP = 1.075;
/** The middle of the bookcase to the right of the window; its twin stands to the left. */
export const BOOKCASE_X = HALF_BAY + POST + SHELF_WIDTH / 2;

/** The hole in the wall that the harbour shows through. `back` is its far rim, which bounds what can be seen. */
export const OPENING = { half: 0.8, bottom: 0.13, top: 1.05, back: -0.28 };
const SASH_Z = -0.17;

const SPAN = 2 * (BOOKCASE_X + SHELF_WIDTH / 2 + POST) + 4;

/** Darkens a material where boards meet, which would otherwise need baked light. */
function shaded(m: THREE.MeshStandardMaterial, code: string) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
      .replace("#include <map_fragment>", `#include <map_fragment>\n{ vec3 w = vAt; float k = 1.0; ${code} diffuseColor.rgb *= k; }`);
  };
  m.customProgramCacheKey = () => code;
  return m;
}

const PAINT_SHADE = /* glsl */ `
if (w.y > 0.0 && w.y < 1.085) {
  k *= mix(0.2, 1.0, smoothstep(-0.27, 0.01, w.z));
  if (w.z < 0.0 && abs(w.x) > 0.95) {
    float r = mod(w.y - 0.045, 0.345) / 0.345;
    k *= mix(0.45, 1.0, smoothstep(1.0, 0.72, r)) * mix(0.75, 1.0, smoothstep(0.0, 0.12, r));
  }
  k *= mix(0.6, 1.0, smoothstep(0.0, 0.05, w.y));
}
if (w.y > 1.085) { k *= mix(0.55, 1.0, smoothstep(1.118, 1.16, w.y)) * mix(1.0, 0.72, smoothstep(1.2, 1.7, w.y)); }
if (w.y < -0.04) { k *= mix(0.35, 1.0, smoothstep(-0.05, -0.2, w.y)); }
if (w.z > 0.0 && w.y > 1.085) { k = max(k, 0.8); }`;

export type Woods = { paint: THREE.Material; walnut: THREE.Material; brass: THREE.Material };

export function woods(veneer: THREE.Texture, normal: THREE.Texture, rough: THREE.Texture): Woods {
  return {
    paint: shaded(
      new THREE.MeshStandardMaterial({
        color: 0x33483b,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.62,
      }),
      PAINT_SHADE,
    ),
    walnut: shaded(
      new THREE.MeshStandardMaterial({
        map: veneer,
        normalMap: normal,
        roughnessMap: rough,
        roughness: 0.82,
        envMapIntensity: 0.6,
        color: 0xbd8850,
      }),
      "if (abs(w.y) < 0.004) { k *= mix(0.4, 1.0, smoothstep(0.0, 0.09, w.z)); }",
    ),
    brass: new THREE.MeshStandardMaterial({ color: 0xc79a4b, metalness: 1, roughness: 0.32 }),
  };
}

function bookcase(paint: Parts, x: number) {
  for (const s of [-1, 1]) {
    board(paint, POST, TOP + 0.02, 0.3, x + s * (SHELF_WIDTH / 2 + POST / 2), TOP / 2, -0.135, 0.004);
  }
  for (const y of [...SHELVES.map((s) => s - 0.0125), TOP]) {
    board(paint, SHELF_WIDTH + 0.01, 0.025, 0.285, x, y, -0.135, 0.004);
  }
  board(paint, SHELF_WIDTH, TOP, 0.02, x, TOP / 2, -0.285);
  board(paint, SHELF_WIDTH, 0.034, 0.02, x, 0.016, -0.002);
}

function windowBay(paint: Parts, walnut: Parts) {
  const { half, bottom, top } = OPENING;
  const width = half * 2;
  const tall = top - bottom;
  const mid = (top + bottom) / 2;
  for (const s of [-1, 1]) {
    board(paint, HALF_BAY - half, TOP + 0.03, 0.3, (s * (HALF_BAY + half)) / 2, TOP / 2, -0.13);
    board(paint, 0.055, tall + 0.1, 0.03, s * (half + 0.02), mid, 0.028, 0.008);
  }
  board(paint, width, bottom, 0.3, 0, bottom / 2, -0.13);
  board(paint, width + 0.12, TOP - top + 0.02, 0.3, 0, (TOP + top) / 2 + 0.01, -0.13);
  board(paint, width + 0.095, 0.055, 0.03, 0, top + 0.02, 0.028, 0.008);
  board(walnut, width + 0.16, 0.026, 0.12, 0, bottom - 0.004, 0.05, 0.008);
}

/** One of the two casements. It hangs from the side of the opening, so turning the mesh opens it. */
function casement(side: -1 | 1, paint: THREE.Material, glass: GlassUniforms) {
  const { half, bottom, top } = OPENING;
  const tall = top - bottom;
  const mid = (top + bottom) / 2;
  const inward = -side;
  const parts: Parts = [];
  board(parts, 0.05, tall, 0.045, inward * 0.025, mid, 0, 0.006);
  board(parts, 0.028, tall, 0.045, inward * (half - 0.0145), mid, 0, 0.006);
  board(parts, 0.02, tall, 0.035, (inward * (half + 0.02)) / 2, mid, 0, 0.006);
  board(parts, half, 0.05, 0.045, (inward * half) / 2, bottom + 0.03, 0, 0.006);
  board(parts, half, 0.05, 0.045, (inward * half) / 2, top - 0.025, 0, 0.006);
  board(parts, half, 0.02, 0.035, (inward * half) / 2, bottom + tall * 0.62, 0, 0.006);
  const mesh = solid(parts, paint);
  mesh.position.set(side * half, 0, SASH_Z);
  mesh.add(paneOfGlass(glass, half, tall, (inward * half) / 2, mid));
  return mesh;
}

function cupboards(paint: Parts, brass: Parts, x: number, width: number) {
  const doors = Math.round(width / 0.5);
  const each = width / doors;
  for (let i = 0; i < doors; i++) {
    const cx = x - width / 2 + (i + 0.5) * each;
    const w = each - 0.03;
    for (const s of [-1, 1]) {
      board(paint, 0.055, 0.8, 0.02, cx + s * (w / 2 - 0.028), -0.5, 0.37, 0.004);
      board(paint, w, 0.055, 0.02, cx, -0.5 + s * 0.375, 0.37, 0.004);
    }
    board(brass, 0.018, 0.018, 0.03, cx + (i % 2 ? -1 : 1) * (w / 2 - 0.03), -0.3, 0.395, 0.008);
  }
}

/** Bars that only cast shadows, so the sun falls across the room as slanted windows. */
function sunBars() {
  const bars: Parts = [];
  const z = 1.7;
  const pitch = 2.7;
  for (let x = -SPAN; x < SPAN; x += pitch) {
    board(bars, 1.05, 5, 0.03, x + pitch / 2, 2.4, z);
    board(bars, 0.05, 5, 0.03, x, 2.4, z);
    board(bars, 0.03, 5, 0.03, x - 0.42, 2.4, z);
    board(bars, 0.03, 5, 0.03, x + 0.42, 2.4, z);
    for (const y of [1.55, 2.05, 2.55, 3.05]) {
      board(bars, 1.7, 0.035, 0.03, x, y, z);
    }
  }
  const mesh = solid(bars, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  mesh.frustumCulled = false;
  return mesh;
}

/** The painted wall of shelves round the window, and the counter under it. */
export function joinery({ paint, walnut, brass }: Woods, glass: GlassUniforms) {
  const painted: Parts = [];
  const counter: Parts = [];
  const metal: Parts = [];
  for (const x of [-BOOKCASE_X, BOOKCASE_X]) {
    bookcase(painted, x);
    cupboards(painted, metal, x, SHELF_WIDTH);
  }
  windowBay(painted, counter);
  cupboards(painted, metal, 0, HALF_BAY * 2);

  // On a very wide screen, plain panelling carries on past the bookcases.
  for (const s of [-1, 1]) {
    board(painted, 2, TOP + 0.03, 0.3, s * (BOOKCASE_X + SHELF_WIDTH / 2 + POST + 1), TOP / 2, -0.13);
  }
  board(painted, SPAN, 0.03, 0.05, 0, TOP + 0.03, 0.03, 0.01);
  board(painted, SPAN, 1.4, 0.3, 0, TOP + 0.705, -0.131);
  board(painted, SPAN, 0.95, 0.6, 0, -0.52, 0.06);
  board(counter, SPAN, 0.042, 0.72, 0, -0.021, 0.09, 0.012);
  const casements = [casement(-1, paint, glass), casement(1, paint, glass)];
  return {
    objects: [solid(painted, paint), solid(counter, walnut), solid(metal, brass), sunBars(), ...casements],
    /** Swings both casements out over the harbour. 0 is shut. */
    open(angle: number) {
      casements[0].rotation.y = angle;
      casements[1].rotation.y = -angle;
    },
  };
}
