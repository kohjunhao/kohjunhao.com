import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { seeded } from "@/harbour/random";
import { BOOKCASE_X, SHELF_WIDTH, SHELVES } from "./joinery";
import { luminance } from "./parts";

export type RoomBook = { title: string; author: string; cover: string | null; color: string | null };
export type RoomCompany = { name: string; sector: string };

export type Volume = {
  kind: "company" | "book";
  title: string;
  over: string;
  thick: number;
  tall: number;
  deep: number;
  cloth: string;
  cover: string | null;
  /** Stands with its front to the room. */
  faces: boolean;
  /** 0 to 1, how far this copy stands back from the edge. */
  back: number;
  x: number;
  y: number;
  /** How far it is pulled out, and how fast that changes. */
  out: number;
  speed: number;
};

const CLOTHS = "#5b2323 #24423a #263a55 #8a6428 #4a4f55 #5a3d2a #c9b78f #6b2f3e #3b4a2c #2f5560 #97502f #b9a37c".split(" ");
const SECTOR_CLOTHS = ["#6a2a2a", "#28493b", "#22405a", "#7d5a26", "#c4b28a"];
const BETWEEN = 0.0012;
const FACING_ROOM = 0.016;
/** One book in this many shows its cover. */
const FACING_EVERY = 5;

const widthOf = (v: Volume) => (v.faces ? v.deep + FACING_ROOM : v.thick + BETWEEN);

function volume(over: Partial<Volume> & Pick<Volume, "kind" | "title" | "over" | "cloth">): Volume {
  return { thick: 0.0625, tall: 0.262, deep: 0.17, cover: null, faces: false, back: 0, x: 0, y: 0, out: 0, speed: 0, ...over };
}

/** Fills one bookcase from the top shelf down, sharing the volumes evenly. */
function shelve(list: Volume[], middle: number) {
  const total = list.reduce((sum, v) => sum + widthOf(v), 0);
  const limit = Math.min(SHELF_WIDTH - 0.03, total / SHELVES.length + 0.09);
  const kept: Volume[] = [];
  let shelf = SHELVES.length - 1;
  let x = 0.012;
  for (const v of list) {
    if (x + widthOf(v) > limit && shelf > 0) {
      shelf--;
      x = 0.012;
    }
    if (x + widthOf(v) > SHELF_WIDTH - 0.01) {
      continue;
    }
    v.x = middle - SHELF_WIDTH / 2 + x + widthOf(v) / 2;
    v.y = SHELVES[shelf] + 0.0005;
    x += widthOf(v);
    kept.push(v);
  }
  return kept;
}

export function stock(companies: RoomCompany[], books: RoomBook[]) {
  const rand = seeded(7);
  const sectors = [...new Set(companies.map((c) => c.sector))];
  const cloths = companies.map((c) =>
    volume({
      kind: "company",
      title: c.name,
      over: c.sector,
      cloth: SECTOR_CLOTHS[sectors.indexOf(c.sector) % SECTOR_CLOTHS.length],
      back: rand(),
    }),
  );
  const read = books.map((b, i) => {
    const tall = 0.225 + rand() * 0.075;
    const own = b.color && luminance(b.color) > 0.15 && luminance(b.color) < 0.8 ? b.color : null;
    const cloth = CLOTHS[Math.floor(rand() * CLOTHS.length)];
    return volume({
      kind: "book",
      title: b.title,
      over: b.author,
      tall,
      thick: 0.034 + rand() * 0.021,
      deep: tall * 0.66,
      cloth: own ?? cloth,
      cover: b.cover,
      faces: Boolean(b.cover) && i % FACING_EVERY === 1,
      back: rand(),
    });
  });
  return [...shelve(cloths, -BOOKCASE_X), ...shelve(read, BOOKCASE_X)];
}

// The printed sheet every spine and cover is cut from.
const SHEET_W = 4096;
const SPINE_H = 400;
const COVER_W = 240;
const COVER_H = 360;
const SPINE_ROWS = 3;
const SHEET_H = SPINE_ROWS * SPINE_H + COVER_H;
const SPINE_PX_PER_M = 960;

function printSpine(x: CanvasRenderingContext2D, v: Volume, font: string, left: number, top: number, w: number) {
  x.save();
  x.beginPath();
  x.rect(left, top, w, SPINE_H);
  x.clip();
  // Lying down, so x runs along the spine from its head.
  x.translate(left + w, top);
  x.rotate(Math.PI / 2);
  x.fillStyle = v.cloth;
  x.fillRect(0, 0, SPINE_H, w);
  const ink = luminance(v.cloth) < 0.45 ? "#dfb970" : "#2a2018";
  x.fillStyle = ink;
  for (const [at, thick] of [[13, 2], [18, 1], [SPINE_H - 15, 2], [SPINE_H - 19, 1]]) {
    x.fillRect(at, 0, thick, w);
  }
  const title = v.title.split(/ ?: | \(/)[0];
  const room = SPINE_H - 68;
  let size = Math.min(34, Math.floor(w * 0.56));
  do {
    x.font = `400 ${size}px ${font}`;
    size--;
  } while (x.measureText(title).width > room && size > 13);
  x.textBaseline = "middle";
  x.fillText(title, 34, w / 2 + 2, room);
  x.restore();
}

function image(src: string) {
  return new Promise<HTMLImageElement | null>((done) => {
    const im = new Image();
    im.onload = () => done(im);
    im.onerror = () => done(null);
    im.src = src;
  });
}

type Cut = [x: number, y: number, w: number, h: number];

async function printSheet(volumes: Volume[], font: string, scale: number) {
  const c = document.createElement("canvas");
  c.width = SHEET_W * scale;
  c.height = SHEET_H * scale;
  const x = c.getContext("2d")!;
  x.scale(scale, scale);
  let left = 0;
  let top = 0;
  const spines: Cut[] = volumes.map((v) => {
    const w = Math.round(Math.min(60, Math.max(28, v.thick * SPINE_PX_PER_M)));
    if (left + w > SHEET_W) {
      left = 0;
      top += SPINE_H;
    }
    printSpine(x, v, font, left, top, w);
    left += w;
    return [left - w + 0.7, top + 0.7, w - 1.4, SPINE_H - 1.4];
  });
  const covers: (Cut | null)[] = volumes.map(() => null);
  const facing = volumes.flatMap((v, i) => (v.faces ? [i] : [])).slice(0, Math.floor(SHEET_W / COVER_W));
  const prints = await Promise.all(facing.map((i) => image(volumes[i].cover!)));
  facing.forEach((i, n) => {
    const at = n * COVER_W;
    const y = SPINE_ROWS * SPINE_H;
    const print = prints[n];
    if (print) {
      x.drawImage(print, at, y, COVER_W, COVER_H);
    } else {
      x.fillStyle = volumes[i].cloth;
      x.fillRect(at, y, COVER_W, COVER_H);
    }
    covers[i] = [at + 1, y + 1, COVER_W - 2, COVER_H - 2];
  });
  const sheet = new THREE.CanvasTexture(c);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 8;
  return { sheet, spines, covers };
}

// One rounded unit box; the shader gives each copy its own size, so the bevels never stretch.
function volumeGeometry() {
  const g = new RoundedBoxGeometry(1, 1, 1, 2, 0.1).toNonIndexed();
  const n = g.attributes.position.count;
  g.setAttribute("aFace", new THREE.BufferAttribute(new Float32Array(n).map((_, i) => Math.floor(i / (n / 6))), 1));
  return g;
}

const SIZED = /* glsl */ `
float rr = 0.0022;
vec3 transformed = sign(position) * (aDim * 0.5 - rr) + normal * rr;`;

function volumeMaterial(sheet: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSheet = { value: sheet };
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aFace; attribute vec3 aDim; attribute vec4 aSpine; attribute vec4 aCover; attribute vec3 aCol;
varying vec3 vL; varying float vFace; varying vec4 vSpine; varying vec4 vCover; varying vec3 vCol; varying vec3 vDim; varying vec3 vW;`,
      )
      .replace(
        "#include <begin_vertex>",
        `${SIZED}
vL = transformed / aDim; vFace = aFace; vSpine = aSpine; vCover = aCover; vCol = aCol; vDim = aDim;
vW = (instanceMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vL; varying float vFace; varying vec4 vSpine; varying vec4 vCover; varying vec3 vCol; varying vec3 vDim; varying vec3 vW;
uniform sampler2D uSheet;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cloth(vec2 p){ vec2 q = p * 2000.0; return (sin(q.x) * sin(q.y) * 0.5 + (h21(floor(q / 3.14)) - 0.5)) * (1.0 - smoothstep(0.5, 1.5, max(fwidth(q.x), fwidth(q.y)))); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
vec3 cut(vec4 a, vec2 uv){ return texture2D(uSheet, vec2(a.x + uv.x * a.z, 1.0 - a.y - (1.0 - uv.y) * a.w)).rgb; }`,
      )
      .replace(
        "#include <map_fragment>",
        `
int side = int(vFace + 0.5);
vec2 pm; vec3 c = vCol; float woven = 0.0;
if (side == 4) {
  vec2 uv = vL.xy + 0.5; pm = uv * vDim.xy;
  c = cut(vSpine, uv) * mix(1.0, 0.62, smoothstep(0.62, 1.0, abs(uv.x - 0.5) * 2.0));
  woven = 1.0;
} else if (side == 0) {
  vec2 uv = vec2(0.5 - vL.z, vL.y + 0.5); pm = uv * vDim.zy;
  if (vCover.z > 0.0) { c = cut(vCover, uv); }
  c *= 1.0 - 0.35 * smoothstep(0.012, 0.0, abs(pm.x - 0.012));
  woven = 1.0;
} else if (side == 1) {
  pm = (vL.zy + 0.5) * vDim.zy; c *= 0.8; woven = 1.0;
} else {
  pm = side == 5 ? (vL.xy + 0.5) * vDim.xy : (vL.xz + 0.5) * vDim.xz;
  float board = min(vL.x + 0.5, 0.5 - vL.x) * vDim.x;
  float leaf = vL.x * vDim.x * 5200.0;
  if (board > 0.0035 && (side == 5 || vL.z < 0.47)) { c = vec3(0.72, 0.62, 0.45) * (0.8 + 0.2 * sin(leaf) * (1.0 - smoothstep(0.7, 2.2, fwidth(leaf)))); }
}
c *= (1.0 + 0.16 * cloth(pm) * woven) * mix(1.0, 0.8 + 0.34 * vn(pm * vec2(130.0, 22.0) + vCol.xy * 90.0 + vDim.y * 700.0), woven);
// dark inside the shelf, with a line of shade at the foot
float deep = smoothstep(-0.2, 0.012, vW.z) * (side == 4 || side == 0 ? 1.0 : 0.8);
c *= mix(0.16, 1.0, deep) * mix(0.5, 1.0, smoothstep(0.0, 0.022, (vL.y + 0.5) * vDim.y));
diffuseColor.rgb = c;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = 0.78;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
if (side == 4) { normal = normalize(normal + normalize(cross(vec3(0.0, 1.0, 0.0), normal)) * vL.x * 1.5); }`,
      );
  };
  return m;
}

function shadowMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aDim;")
      .replace("#include <begin_vertex>", SIZED);
  };
  return m;
}

const PULL = 12;
const REST = 0.001;

export async function volumes(companies: RoomCompany[], books: RoomBook[], font: string, scale: number) {
  const list = stock(companies, books);
  const { sheet, spines, covers } = await printSheet(list, font, scale);
  const g = volumeGeometry();
  const color = new THREE.Color();
  const attribute = (name: string, size: number, of: (v: Volume, i: number) => number[]) =>
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(of)), size));
  const uv = (c: Cut | null) => (c ? [c[0] / SHEET_W, c[1] / SHEET_H, c[2] / SHEET_W, c[3] / SHEET_H] : [0, 0, 0, 0]);
  attribute("aDim", 3, (v) => [v.thick, v.tall, v.deep]);
  attribute("aSpine", 4, (_, i) => uv(spines[i]));
  attribute("aCover", 4, (_, i) => uv(covers[i]));
  attribute("aCol", 3, (v) => color.set(v.cloth).toArray());

  const mesh = new THREE.InstancedMesh(g, volumeMaterial(sheet), list.length);
  mesh.customDepthMaterial = shadowMaterial();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  function pose(i: number) {
    const v = list[i];
    if (v.faces) {
      euler.set(0, -Math.PI / 2, 0);
      at.set(v.x, v.y + v.tall / 2, -0.012 - v.thick / 2 + v.out * 0.075);
    } else {
      const yaw = -0.5 * v.out;
      const front = -0.006 - v.back * 0.007 + v.out * (v.deep * 0.5 + 0.03);
      euler.set(0, yaw, 0);
      at.set(v.x - (Math.sin(yaw) * v.deep) / 2, v.y + v.tall / 2, front - (Math.cos(yaw) * v.deep) / 2);
    }
    mesh.setMatrixAt(i, matrix.compose(at, turn.setFromEuler(euler), one));
  }
  list.forEach((_, i) => pose(i));

  let wanted = -1;
  const moving = new Set<number>();
  return {
    mesh,
    list,
    pull(i: number) {
      for (const each of [wanted, i]) {
        if (each >= 0) {
          moving.add(each);
        }
      }
      wanted = i;
    },
    /** Returns whether anything moved. */
    update(dt: number, still: boolean) {
      if (!moving.size) {
        return false;
      }
      for (const i of moving) {
        const v = list[i];
        const goal = i === wanted ? 1 : 0;
        v.speed = (v.speed - PULL * PULL * (v.out - goal) * dt) / (1 + 2 * PULL * dt);
        v.out += v.speed * dt;
        if (still || (Math.abs(v.out - goal) < REST && Math.abs(v.speed) < REST)) {
          v.out = goal;
          v.speed = 0;
          moving.delete(i);
        }
        pose(i);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return true;
    },
    dispose() {
      sheet.dispose();
      g.dispose();
    },
  };
}
