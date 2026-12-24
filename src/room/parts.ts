import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const VENEER_SCALE = 0.9;

export type Parts = THREE.BufferGeometry[];

/** Adds a rounded board to `parts`, its grain running along the longer side. */
export function board(parts: Parts, w: number, h: number, d: number, x: number, y: number, z: number, round = 0.003) {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(round, w / 2.1, h / 2.1, d / 2.1)).toNonIndexed();
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const jitter = (x * 7.3 + y * 3.1) % 1;
  const perSide = p.count / 6;
  for (let i = 0; i < p.count; i++) {
    const side = Math.floor(i / perSide);
    let across = side < 2 ? p.getZ(i) : p.getX(i);
    let up = side === 2 || side === 3 ? p.getZ(i) : p.getY(i);
    if (w > h) {
      [across, up] = [up, across];
    }
    uv.setXY(i, across * VENEER_SCALE + jitter, up * VENEER_SCALE + jitter * 1.7);
  }
  parts.push(g.translate(x, y, z));
}

export function solid(parts: Parts, material: THREE.Material) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;

export function drawn(w: number, h: number, draw: Draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
}

/** Breaks `text` into lines that fit `room` at the context's font. */
export function wrap(x: CanvasRenderingContext2D, text: string, room: number) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (x.measureText(longer).width > room && lines[lines.length - 1]) {
      lines.push(word);
    } else {
      lines[lines.length - 1] = longer;
    }
  }
  return lines;
}

/** Light added to the picture without covering what is behind it, so the harbour shows through a glow. */
export const GLOW = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;
