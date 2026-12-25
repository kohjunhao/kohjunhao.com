import * as THREE from "three";
import type { Spyglass } from "@/room/finish";
import type { Rect, Room } from "@/room/room";
import { buildFleet, type RigModel } from "./fleet";
import { governor } from "./governor";
import { groundY, shoreAt } from "./ground";
import { lightHour, lightUniforms, moonPhase } from "./light";
import { clamp, seeded, smooth } from "./random";
import { upload } from "./upload";
import { anchorage, clearBearing, type Berth, type Rig, type VesselEntry } from "./roads";
import * as G from "./shaders";
import { buildTown, type Godown, type GodownSpot, type Pane } from "./town";

/** Where the camera can stand. */
export type View =
  | { name: "home" | "log" | "portfolio" | "shelf" | "writing" | "contact" }
  | { name: "entry"; index: number };

export type Vessel = Berth & { length: number; height: number };
export type Point = { x: number; y: number; visible: boolean };
export type Box = { x: number; top: number; base: number; height: number; half: number; visible: boolean };

export type HarbourOptions = {
  /** The element the canvas fills. */
  frame: HTMLElement;
  /** The box inside it that the picture keeps to once the camera is out over the harbour. */
  plate: HTMLElement;
  /** The room on the front page. It loads first for a visitor who starts there, and last for anyone else. */
  furnish: (renderer: THREE.WebGLRenderer, small: boolean) => Promise<Room>;
  startsInRoom: boolean;
  entries: VesselEntry[];
  godowns: Godown[];
  /** The hour in Singapore, 0 to 24. */
  hour: number;
  /** The visitor asked for reduced motion: no swell, no camera travel, and a frame only on change. */
  still: boolean;
  onLost: () => void;
};

const SEED = 1828;
const NOISE_SIZE = 256;
const MAX_FRAME_S = 0.05;
/** The windows in which site.css lays sheets over the bottom of the picture; elsewhere they lie at its right. */
const SHEETS_BELOW = "(max-width: 1000px) and (orientation: portrait), (max-width: 820px) and (min-height: 501px)";

const EYE = [0, 46, 0] as const;
const AIM = [0, 38.4, -200] as const;
const FOV = 34;
const PITCH = Math.atan((EYE[1] - AIM[1]) / -AIM[2]);
const TAN = Math.tan((FOV * Math.PI) / 360);

// The cut-out trees fade as the camera leaves the hill, between these depths.
const HILL_FADE = [-4, -22] as const;
const ROOFTOPS = 21;
/** How far back from the water the first houses stand. */
const TOWN_SETBACK = 7;
const STAFF_GONE = -34;

const PRINT_S = 2.6;
// The plate prints a few hours early, then the day runs on to the real hour.
const FENCE_POLL_MS = 30;
const RUN_S = 3.4;
const RUN_HOURS = 3.4;

const CAMERA_PULL = 2.5;
const TRAVEL_PULL = 3.1;
const ARRIVED = 0.0015;
/** How far the camera goes towards the window when the visitor leans in without leaving. */
const LEAN_REACH = 0.4;
const RAIN_PULL = 0.9;
const SPYGLASS_PULL = 9;
/** The mount closes in round the picture over the last part of the way out. */
const MOUNT_FROM = 0.5;
const IDLE_MS = 12_000;
// The shortest wait between two pictures. Fast screens ask for 120 a second, which costs power and looks the same.
const FRAME_MS = 10.5;
const IDLE_FRAME_MS = 27;
/** Behind an open sheet the sea calms down once nobody has touched the picture for this long, and then nothing is drawn. */
const REST_MS = 20_000;
const REST_PULL = 1.6;
const AT_REST = 0.01;
const WRECK_HULL_SHOWING = 0.6;

const ASSETS = "/harbour";
const LEFT_ASPECT = 1000 / 787;
const RIGHT_ASPECT = 710 / 787;

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

type Uniforms = Record<string, THREE.IUniform>;
type MaterialExtras = { defines?: Record<string, string>; uniforms?: Uniforms; params?: THREE.ShaderMaterialParameters };

function noiseTexture(rand: () => number) {
  const bytes = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(rand() * 256);
  }
  const t = new THREE.DataTexture(bytes, NOISE_SIZE, NOISE_SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function tinted(g: THREE.BufferGeometry, tone: number, wash: [number, number, number]) {
  const n = g.attributes.position.count;
  const washes = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    washes.set(wash, i * 3);
  }
  g.setAttribute("aTone", new THREE.BufferAttribute(new Float32Array(n).fill(tone), 1));
  g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute("aWash", new THREE.BufferAttribute(washes, 3));
  return g;
}

// x, z, width, height, seed
const ISLES = [
  [-900, -1750, 900, 62, 3],
  [-150, -2050, 700, 48, 5],
  [430, -1900, 760, 92, 9],
  [1150, -1500, 700, 70, 11],
  [150, -1350, 170, 20, 14],
  [-420, -1300, 240, 24, 17],
  [-1700, -1500, 800, 80, 21],
];

function isle(width: number, height: number, seed: number) {
  const g = new THREE.PlaneGeometry(width, 260, 90, 10).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const rand = seeded(seed * 77);
  const [a, b, c, peak] = [rand() * 9, rand() * 9, rand() * 9, rand() * 0.5 + 0.3];
  for (let i = 0; i < p.count; i++) {
    const x = (p.getX(i) / width) * 2;
    const z = p.getZ(i) / 130;
    const shape = Math.pow(Math.max(0, 1 - x * x), 0.7) * Math.max(0, 1 - z * z);
    const ridge =
      0.42 +
      0.35 * Math.sin(x * 3.1 + a) +
      0.16 * Math.sin(x * 9 + b + z * 2) +
      0.07 * Math.sin(x * 23 + c + z * 5) +
      0.25 * Math.exp(-Math.pow((x - peak + 0.4) * 3, 2));
    p.setY(i, Math.max(0, shape * ridge * height) - 1.5);
  }
  g.computeVertexNormals();
  return tinted(g, 0.8, [0.86, 0.91, 0.94]);
}

function plain() {
  const g = new THREE.PlaneGeometry(900, 260, 240, 100).rotateX(-Math.PI / 2).translate(0, 0, -160);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setY(i, groundY(p.getX(i), p.getZ(i)));
  }
  g.computeVertexNormals();
  return tinted(g, 0.78, [0.93, 0.92, 0.8]);
}

/** Stands a vessel on the water, or lays a wreck over on its side. */
function berth(v: Vessel, model: RigModel) {
  const o = new THREE.Object3D();
  o.rotation.order = "YXZ";
  o.position.set(v.x, 0, v.z);
  o.rotation.y = v.heading;
  o.scale.setScalar(v.scale);
  if (v.entry.wrecked) {
    o.rotation.x = -(0.4 + v.phase * 0.22) * Math.sign(Math.cos(v.heading));
    o.rotation.z = 0.3;
    o.position.y = -model.draft * v.scale * 0.6;
  }
  o.updateMatrix();
  return o.matrix;
}

const TREES = [
  { file: "tree1", count: 26, aspect: 1.96, height: [14, 9] },
  { file: "tree2", count: 20, aspect: 1.99, height: [14, 9] },
  { file: "bush", count: 46, aspect: 0.93, height: [6, 6] },
];

type Rgb = [r: number, g: number, b: number];
const RED: Rgb = [0.8, 0.3, 0.2];
const OCHRE: Rgb = [0.93, 0.7, 0.3];
const BLUE: Rgb = [0.34, 0.47, 0.66];
const WHITE: Rgb = [1, 0.99, 0.95];
const FLAGS = [
  { x: 0, y: 12.1, width: 1.9, field: RED, device: WHITE, pattern: 2 },
  { x: -2.35, y: 10.2, width: 1.35, field: OCHRE, device: BLUE, pattern: 0 },
  { x: 1.05, y: 10.2, width: 1.35, field: BLUE, device: WHITE, pattern: 1 },
];

/** Waits until the graphics card has drawn everything it was given, without holding up the page. */
async function drawn(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED && !gl.isContextLost()) {
    await new Promise((next) => setTimeout(next, FENCE_POLL_MS));
  }
  gl.deleteSync(fence);
}

/** Builds the picture and starts drawing it. Rejects when the browser cannot show it. */
export async function createHarbour(options: HarbourOptions) {
  const { frame, plate, furnish, startsInRoom, entries, godowns, hour, still, onLost } = options;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Inks are mixed as printed colours, which are already in screen space.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  // Asking for errors makes the page wait for every shader in turn, which froze a first visit for seconds.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 9000);
  const pixels = governor(window.devicePixelRatio || 1);
  // Listens from the start, because a phone short of memory can take the context back while the cut-outs load.
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  const rand = seeded(SEED);

  const noise = noiseTexture(rand);
  const light = lightUniforms(moonPhase(Date.now()));
  const town = buildTown(godowns, rand);
  const shared = {
    ...light,
    uTime: { value: 40 },
    uDpr: { value: 1 },
    uCut: { value: startsInRoom ? 1 : 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uNoise: { value: noise },
    uEye: { value: camera.position },
    uSquall: { value: 1 },
    uRain: { value: 0 },
    uHot: { value: -1 },
    uHotAmt: { value: 0 },
    uHide: { value: -1 },
    uHull: { value: new THREE.Vector4(0, 0, 1, 0) },
    uHullD: { value: new THREE.Vector3(1, 1, 0) },
    uLit: { value: Array.from({ length: 7 }, (_, i) => town.lamplight[i] ?? v3(9999, 0, 0)) },
  };

  const material = (vertexShader: string, fragmentShader: string, extras: MaterialExtras = {}) => {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, defines: extras.defines ?? {}, ...extras.params });
    m.uniforms = { ...shared, ...extras.uniforms };
    return m;
  };
  const add = <T extends THREE.Object3D>(o: T, order: number, culled = true) => {
    o.renderOrder = order;
    o.frustumCulled = culled;
    scene.add(o);
    return o;
  };
  const both = { side: THREE.DoubleSide } as const;

  // Nearest first, so the costly sky and sea are only drawn where they show.
  add(
    new THREE.Mesh(
      new THREE.SphereGeometry(6000, 48, 32),
      material(G.skyVert, G.skyFrag, { params: { side: THREE.BackSide, depthWrite: false } }),
    ),
    50,
    false,
  );
  add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(9000, 4200).rotateX(-Math.PI / 2).translate(0, 0, -2210),
      material(G.seaVert, G.seaFrag),
    ),
    40,
  );
  const isleInk = material(G.solidVert, G.solidFrag, { defines: { LAND: "", ISLE: "", AER: "1500." }, params: both });
  for (const [x, z, width, height, seed] of ISLES) {
    add(new THREE.Mesh(isle(width, height, seed), isleInk), 20).position.set(x, 0, z);
  }
  add(new THREE.Mesh(plain(), material(G.solidVert, G.solidFrag, { defines: { LAND: "", AER: "1200." }, params: both })), 15);

  add(new THREE.Mesh(town.solid, material(G.solidVert, G.solidFrag, { defines: { TOWN: "", AER: "1100." }, params: both })), 10);
  add(
    new THREE.Mesh(
      town.solid,
      material(G.solidVert, G.solidFrag, {
        defines: { TOWN: "", SHADOW: "", AER: "1100." },
        params: { ...both, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 },
      }),
    ),
    12,
    false,
  );
  add(new THREE.LineSegments(town.outline, material(G.edgeVert, G.edgeFrag, { params: { transparent: true } })), 60);

  // Cut-outs from the 1828 plate.
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const loader = new THREE.TextureLoader();
  const load = async (name: string) => {
    const t = await loader.loadAsync(`${ASSETS}/${name}.webp`);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const suffix = small ? "-small" : "";
  const [leftCut, rightCut, ...treeCuts] = await Promise.all([
    load(`left${suffix}`),
    load(`right${suffix}`),
    ...TREES.map((t) => load(t.file)),
  ]);
  type Crop = [x: number, y: number, w: number, h: number];
  const cutout = (t: THREE.Texture<HTMLImageElement>, crop: Crop, sway: string, defines: Record<string, string> = {}) =>
    material(G.plateVert, G.plateFrag, {
      defines: { SWAY: sway, ...defines },
      params: both,
      uniforms: {
        uMap: { value: t },
        uSub: { value: new THREE.Vector4(...crop) },
        uFade: { value: 0 },
      },
    });
  const WHOLE: Crop = [0.001, 0.002, 0.998, 0.996];
  const BROW: Crop = [0.86, 0.002, 0.139, 0.094];
  const BROW_MIRRORED: Crop = [0.999, 0.002, -0.139, 0.094];
  const layer = (t: THREE.Texture<HTMLImageElement>, crop: Crop, z: number, order: number, sway: string, brow?: string) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cutout(t, crop, sway, brow ? { BROW: brow } : {}));
    mesh.position.z = z;
    return add(mesh, order);
  };
  const right = layer(rightCut, WHOLE, -34, 1, ".10");
  const left = layer(leftCut, WHOLE, -40, 2, ".12");
  // The brow of the hill carries on to the right as its own mirror image, so there is no join.
  const brow = [BROW_MIRRORED, BROW, BROW_MIRRORED, BROW].map((crop, i) => layer(leftCut, crop, -40, 3 + i, ".0", i ? "0." : "1."));
  const hill = [right, left, ...brow];

  TREES.forEach((tree, k) => {
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const look = new Float32Array(tree.count * 2);
    const mesh = new THREE.InstancedMesh(g, cutout(treeCuts[k], [0.01, 0.01, 0.98, 0.98], ".15", { INST: "" }), tree.count);
    const o = new THREE.Object3D();
    let planted = 0;
    for (let t = 0; planted < tree.count && t < 4000; t++) {
      const x = (rand() * 2 - 1) * 200;
      const z = -108 - rand() * 100;
      if (!town.clearForTree(x, z)) {
        continue;
      }
      const height = tree.height[0] + rand() * tree.height[1];
      o.position.set(x, groundY(x, z) - 0.4, z);
      o.scale.set(height / tree.aspect, height, 1);
      o.updateMatrix();
      mesh.setMatrixAt(planted, o.matrix);
      look.set([rand(), rand() < 0.5 ? 1 : 0], planted * 2);
      planted++;
    }
    g.setAttribute("iUv", new THREE.InstancedBufferAttribute(look, 2));
    mesh.count = planted;
    add(mesh, 8, false);
  });

  // The roads.
  const fleet = buildFleet();
  const vessels: Vessel[] = anchorage(entries).map((b) => ({
    ...b,
    length: fleet[b.rig].length * b.scale,
    height: fleet[b.rig].height * b.scale * (b.entry.wrecked ? WRECK_HULL_SHOWING : 1),
  }));
  const shipInk = material(G.solidVert, G.solidFrag, { defines: { SHIP: "", AER: "820." }, params: both });
  const HERO_OFFSET = 1000;
  const flotilla = (geometry: THREE.BufferGeometry, list: Vessel[]) => {
    const g = geometry.clone();
    const about = new Float32Array(list.length * 4);
    const mesh = new THREE.InstancedMesh(g, shipInk, list.length);
    list.forEach((v, k) => {
      mesh.setMatrixAt(k, berth(v, fleet[v.rig]));
      about.set([v.phase, v.scale, v.entry.wrecked ? 1 : 0, v.index], k * 4);
    });
    g.setAttribute("iA", new THREE.InstancedBufferAttribute(about, 4));
    return add(mesh, 6, false);
  };
  // A finely cut hull stands in for whichever vessel the visitor has sailed to.
  const fine = new Map<Rig, THREE.InstancedMesh>();
  for (const rig of new Set(vessels.map((v) => v.rig))) {
    const list = vessels.filter((v) => v.rig === rig);
    flotilla(fleet[rig].far, list);
    const mesh = flotilla(fleet[rig].near, [list[0]]);
    mesh.visible = false;
    fine.set(rig, mesh);
  }
  let hero = -1;
  function setHero(index: number) {
    if (index === hero) {
      return;
    }
    hero = index;
    fine.forEach((m) => (m.visible = false));
    shared.uHide.value = index;
    if (index < 0) {
      shared.uHullD.value.z = 0;
      return;
    }
    const v = vessels[index];
    const mesh = fine.get(v.rig)!;
    shared.uHull.value.set(v.x, v.z, Math.cos(v.heading), Math.sin(v.heading));
    shared.uHullD.value.set(v.length * (v.entry.wrecked ? 0.36 : 0.4), v.length * 0.15, 1);
    mesh.setMatrixAt(0, berth(v, fleet[v.rig]));
    mesh.instanceMatrix.needsUpdate = true;
    const about = mesh.geometry.getAttribute("iA");
    about.setXYZW(0, v.phase, v.scale, v.entry.wrecked ? 1 : 0, HERO_OFFSET + v.index);
    about.needsUpdate = true;
    mesh.visible = true;
  }

  // Broken reflections, and a lantern at each stern.
  {
    const strip = new THREE.PlaneGeometry(1, 1, 1, 14);
    const g = new THREE.InstancedBufferGeometry();
    g.index = strip.index;
    g.setAttribute("position", strip.attributes.position);
    g.setAttribute("uv", strip.attributes.uv);
    const shape = vessels.flatMap((v) => [v.x, v.z, v.length * (0.3 + 0.24 * Math.abs(Math.cos(v.heading))), v.height * 1.1]);
    const lamp = vessels.flatMap((v) => [v.entry.wrecked ? 0 : 1, v.phase]);
    g.setAttribute("iB", new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
    g.setAttribute("iC", new THREE.InstancedBufferAttribute(new Float32Array(lamp), 2));
    g.instanceCount = vessels.length;
    const overlay = { transparent: true, depthWrite: false } as const;
    add(new THREE.Mesh(g, material(G.mirrorVert, G.mirrorFrag, { params: { ...overlay, ...both } })), 45, false);

    const afloat = vessels.filter((v) => !v.entry.wrecked);
    const stern = afloat.flatMap((v) => [
      v.x - Math.cos(v.heading) * v.length * 0.38,
      Math.max(2.5, v.height * 0.23),
      v.z + Math.sin(v.heading) * v.length * 0.38 + 1,
    ]);
    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.Float32BufferAttribute(stern, 3));
    points.setAttribute("aP", new THREE.Float32BufferAttribute(afloat.map((v) => v.phase), 1));
    add(new THREE.Points(points, material(G.lanternVert, G.lanternFrag, { params: overlay })), 61, false);
  }

  // The signal staff on the hill.
  const staff = new THREE.Group();
  scene.add(staff);
  {
    const pole = new THREE.CylinderGeometry(0.045, 0.085, 13, 10).translate(0, 6.5, 0);
    const yard = new THREE.CylinderGeometry(0.04, 0.04, 5.2, 8).rotateZ(Math.PI / 2).translate(0, 10.7, 0);
    const wood = material(G.solidVert, G.solidFrag, { defines: { AER: "2000.", POLE: "" } });
    for (const g of [pole, yard]) {
      staff.add(new THREE.Mesh(tinted(g, 0.5, [0.8, 0.66, 0.5]), wood));
    }
    FLAGS.forEach((f, i) => {
      const cloth = new THREE.PlaneGeometry(f.width, f.width * 0.66, 18, 4).translate(f.width / 2 + 0.06, 0, 0);
      const dye = material(G.flagVert, G.flagFrag, {
        params: both,
        uniforms: {
          uA: { value: v3(...f.field) },
          uB: { value: v3(...f.device) },
          uSeed: { value: i * 1.7 },
          uPat: { value: f.pattern },
        },
      });
      const mesh = new THREE.Mesh(cloth, dye);
      mesh.position.set(f.x, f.y, 0);
      mesh.renderOrder = 4;
      staff.add(mesh);
    });
  }

  const rainfall = add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      material(G.rainVert, G.rainFrag, { params: { transparent: true, depthTest: false, depthWrite: false } }),
    ),
    100,
    false,
  );
  rainfall.visible = false;
  let rainGoal = 0;

  let width = 1;
  let height = 1;
  let dirty = true;
  const below = window.matchMedia(SHEETS_BELOW);
  const isWide = () => !below.matches;
  /** The part of the canvas that shows the harbour: the window of the room, or the plate. */
  let pane: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let settled: Rect = pane;
  const isNarrow = () => pane.w / pane.h < 1;

  let room: Room | null = null;
  // 0 at the desk, 1 out over the harbour.
  const travel = { at: startsInRoom ? 0 : 1, speed: 0 };
  /** How far the visitor leans towards the window, 0 to 1. */
  let lean = 0;
  const spyglass: Spyglass & { held: boolean; toX: number; toY: number } = { x: 0, y: 0, open: 0, held: false, toX: 0, toY: 0 };
  const mounted = () => smooth(MOUNT_FROM, 1, travel.at);

  /** Trims the hill and its trees to the frame, whatever its shape. */
  function dressHill() {
    const aspect = pane.w / pane.h;
    const place = (m: THREE.Mesh, size: number, from: number, shape: number) => {
      const d = -m.position.z;
      const view = 2 * d * TAN;
      m.scale.set(view * size * shape, view * size, 1);
      m.position.x = from * view + m.scale.x / 2;
      m.position.y = EYE[1] - d * Math.tan(PITCH) - view / 2 - 0.035 * view + m.scale.y / 2;
    };
    if (isNarrow()) {
      place(right, 1.1, -aspect / 2 + 0.115, RIGHT_ASPECT);
      place(left, 1.08, -aspect / 2 - 1.28, LEFT_ASPECT);
    } else {
      place(right, 1.13, aspect / 2 - 0.675, RIGHT_ASPECT);
      place(left, 1.1, -aspect / 2 - 0.83, LEFT_ASPECT);
    }
    const edge = left.position.x + left.scale.x / 2;
    const foot = left.position.y - left.scale.y / 2;
    brow.forEach((m, k) => {
      m.scale.set(left.scale.x * BROW[2] * 1.3, left.scale.y * BROW[3], 1);
      m.position.set(edge + m.scale.x * (k + 0.5) - 0.01, foot + m.scale.y / 2, -40);
    });
    const d = 45;
    staff.position.set((isNarrow() ? -0.02 : 0.103) * 2 * d * TAN, EYE[1] - d * Math.tan(PITCH) - d * TAN * 0.82, -d);
    staff.scale.setScalar(isNarrow() ? 1.1 : 1.32);
  }

  function setPixels(ratio: number) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    room?.resize(width, height, ratio);
    shared.uDpr.value = ratio;
    shared.uRes.value.set(width * ratio, height * ratio);
    dirty = true;
  }

  function fit() {
    if (!frame.clientWidth || !frame.clientHeight) {
      return;
    }
    width = frame.clientWidth;
    height = frame.clientHeight;
    const outer = frame.getBoundingClientRect();
    const inner = plate.getBoundingClientRect();
    settled = { x: inner.x - outer.x, y: inner.y - outer.y, w: inner.width, h: inner.height };
    pane = settled;
    dressHill();
    setPixels(pixels.ratio());
  }

  /** Moves the room's camera, and fits the harbour to what shows of it. */
  function framePane() {
    const was = { shape: pane.w / pane.h, narrow: isNarrow() };
    if (room && travel.at < 1) {
      room.stand(travel.at, pointer.easedX, pointer.easedY);
      const hole = room.opening();
      const k = mounted();
      const x = Math.max(hole.x, settled.x * k);
      const y = Math.max(hole.y, settled.y * k);
      const right = Math.min(hole.x + hole.w, width - (width - settled.x - settled.w) * k);
      const bottom = Math.min(hole.y + hole.h, height - (height - settled.y - settled.h) * k);
      pane = { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
    } else {
      pane = settled;
    }
    if (pane.w / pane.h !== was.shape) {
      dressHill();
    }
    if (isNarrow() !== was.narrow) {
      relight();
    }
  }

  function paint(dt: number) {
    const { x, y, w, h } = pane;
    if (room && travel.at < 1) {
      room.render(dt, shared.uTime.value, {
        harbour: (from) => renderer.render(scene, from),
        camera,
        pane,
        shift,
        spyglass,
        strength: 1 - mounted(),
        rain: shared.uRain.value,
      });
      return;
    }
    renderer.setScissorTest(true);
    renderer.setScissor(x, height - y - h, w, h);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  }

  type Stand = { eye: THREE.Vector3; aim: THREE.Vector3 };
  function standFor(view: View): Stand {
    switch (view.name) {
      case "home":
        return { eye: v3(...EYE), aim: v3(...AIM) };
      case "log":
        return isWide()
          ? { eye: v3(46, 80, -112), aim: v3(62, 0, -400) }
          : { eye: v3(22, 80, -112), aim: v3(30, 0, -400) };
      case "portfolio": {
        const p = town.quayside;
        return { eye: v3(p.x + 14, 40, p.z + 100), aim: v3(p.x, 4, p.z) };
      }
      case "shelf": {
        const p = town.library;
        return { eye: v3(p.x + 16, 21, p.z + 70), aim: v3(p.x, 9, p.z - 6) };
      }
      case "writing": {
        const p = town.printingHouse;
        return { eye: v3(p.x - 20, 19, p.z + 52), aim: v3(p.x, 10, p.z - 4) };
      }
      case "contact": {
        const p = staff.position;
        return { eye: v3(p.x - 2.5, p.y + 12.6, p.z + 30), aim: v3(p.x, p.y + 12.2, p.z) };
      }
      case "entry": {
        const v = vessels[view.index];
        const away = Math.max(v.height * 2.05, v.length * (v.entry.wrecked ? 1.75 : 1.2), 14) * (isWide() ? 1 : 1.75);
        const side = clearBearing(v, vessels.filter((o) => o !== v), away);
        const [x, z] = [v.x + Math.sin(side) * away, v.z + Math.cos(side) * away];
        // A vessel close to the shore is looked at from over the roofs of the town.
        const water = (shoreAt(x) + TOWN_SETBACK - v.z) / (z - v.z);
        const overRoofs = water > 0 && water < 1 ? ROOFTOPS / water : 0;
        return {
          eye: v3(x, Math.max(v.height * 0.42 + 4, overRoofs), z),
          aim: v3(v.x, v.height * 0.43, v.z),
        };
      }
    }
  }

  const eye = v3(...EYE);
  const aim = v3(...AIM);
  const eyeSpeed = v3(0, 0, 0);
  const aimSpeed = v3(0, 0, 0);
  let goal = standFor({ name: "home" });
  let atHome = true;
  const shift = { x: 0, y: 0, toX: 0, toY: 0 };
  const pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };
  let hot = -1;
  let pendingHeroOff = 0;

  const travelGoal = () => (atHome && room ? lean * LEAN_REACH : 1);

  type Cover = { right: number; bottom: number };
  let voyage: { view: View; coverOf: () => Cover } | null = null;

  /** Sends the camera somewhere, keeping the subject clear of the open sheet. `coverOf` measures that sheet. */
  function sail(view: View, coverOf: () => Cover) {
    voyage = { view, coverOf };
    const cover = coverOf();
    goal = standFor(view);
    atHome = view.name === "home";
    if (!atHome) {
      lean = 0;
      room?.release();
      spyglass.held = false;
    }
    window.clearTimeout(pendingHeroOff);
    if (view.name === "entry") {
      setHero(view.index);
    } else if (hero >= 0) {
      // The fine hull stays until the camera is too far off to show the change.
      pendingHeroOff = window.setTimeout(() => {
        setHero(-1);
        redraw();
      }, still ? 0 : 900);
    }
    shift.toX = isWide() ? cover.right / 2 : 0;
    shift.toY = isWide() ? 0 : cover.bottom / 2;
    if (still) {
      travel.at = travelGoal();
      eye.copy(goal.eye);
      aim.copy(goal.aim);
      shift.x = shift.toX;
      shift.y = shift.toY;
    }
    wake();
  }

  // The front page opens on a picture of the room at this hour, so the day stands still there.
  const starts = still || startsInRoom;
  let run = starts ? RUN_S : 0;
  let hourShown = starts ? hour : (hour + 24 - RUN_HOURS) % 24;
  let hourGoal = hour;
  function relight() {
    lightHour(light, hourShown, isNarrow());
    room?.setHour(hourShown);
  }

  const scratch = v3(0, 0, 0);
  // Critically damped, so the camera arrives without overshooting.
  function spring(at: THREE.Vector3, speed: THREE.Vector3, to: THREE.Vector3, dt: number, pull: number) {
    scratch.copy(at).sub(to);
    speed.addScaledVector(scratch, -pull * pull * dt).multiplyScalar(1 / (1 + 2 * pull * dt));
    at.addScaledVector(speed, dt);
  }
  const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

  function runDay(dt: number) {
    if (run < RUN_S) {
      run = Math.min(RUN_S, run + dt);
      const k = run / RUN_S;
      const eased = k * k * k * (k * (6 * k - 15) + 10);
      hourShown = run < RUN_S ? (hourGoal + 24 - RUN_HOURS * (1 - eased)) % 24 : hourGoal;
      relight();
      return;
    }
    if (hourShown === hourGoal) {
      return;
    }
    // The short way round the clock, so midnight is one step and not a whole day backwards.
    const left = ((hourGoal - hourShown + 36) % 24) - 12;
    hourShown = Math.abs(left) < 0.004 ? hourGoal : (hourShown + left * ease(dt, 5) + 24) % 24;
    relight();
  }

  function goTo(h: number) {
    hourGoal = h;
    if (still) {
      hourShown = h;
      relight();
    }
  }

  /** Brings the rain and the spyglass towards where they are wanted. An infinite `dt` puts them there. */
  function settle(dt: number) {
    const rain = shared.uRain;
    rain.value += (rainGoal - rain.value) * ease(dt, RAIN_PULL);
    if (Math.abs(rainGoal - rain.value) < 0.004) {
      rain.value = rainGoal;
    }
    rainfall.visible = rain.value > 0;
    const k = ease(dt, SPYGLASS_PULL);
    spyglass.open += ((spyglass.held ? 1 : 0) - spyglass.open) * k;
    spyglass.x += (spyglass.toX - spyglass.x) * ease(dt, SPYGLASS_PULL * 2);
    spyglass.y += (spyglass.toY - spyglass.y) * ease(dt, SPYGLASS_PULL * 2);
  }

  function moveCamera(dt: number) {
    for (let k = 0; k < 2; k++) {
      spring(eye, eyeSpeed, goal.eye, dt / 2, CAMERA_PULL);
      spring(aim, aimSpeed, goal.aim, dt / 2, CAMERA_PULL * 1.15);
    }
    const way = travelGoal();
    for (let k = 0; k < 2; k++) {
      travel.speed = (travel.speed - (TRAVEL_PULL ** 2 * (travel.at - way) * dt) / 2) / (1 + TRAVEL_PULL * dt);
      travel.at += (travel.speed * dt) / 2;
    }
    if (Math.abs(travel.at - way) < ARRIVED && Math.abs(travel.speed) < ARRIVED * 10) {
      travel.at = way;
      travel.speed = 0;
    }
    shift.x += (shift.toX - shift.x) * ease(dt, 3.4);
    shift.y += (shift.toY - shift.y) * ease(dt, 3.4);
    pointer.easedX += (pointer.x - pointer.easedX) * ease(dt, 2.6);
    pointer.easedY += (pointer.y - pointer.easedY) * ease(dt, 2.6);
  }

  function pointCamera() {
    framePane();
    const sway = still ? 0 : atHome ? 1.5 : 2.4;
    camera.position.copy(eye);
    camera.position.x += pointer.easedX * sway;
    camera.position.y -= pointer.easedY * sway * 0.3;
    camera.lookAt(aim.x + pointer.easedX * sway * (atHome ? 3.2 : 1), aim.y, aim.z);
    camera.setViewOffset(pane.w, pane.h, shift.x - pane.x, shift.y - pane.y, width, height);
    const fade = smooth(HILL_FADE[0], HILL_FADE[1], camera.position.z);
    for (const m of hill) {
      m.material.uniforms.uFade.value = fade;
      m.visible = fade < 1;
    }
    staff.visible = camera.position.z > STAFF_GONE;
    camera.updateMatrixWorld();
  }

  /** The number the shaders know the coloured vessel by, which differs while its fine hull stands in. */
  const hotCode = () => (hot >= 0 && hot === hero ? HERO_OFFSET + hot : hot);

  let last = 0;
  let printed = startsInRoom ? PRINT_S : 0;
  let awakeAt = performance.now();
  // Waits for the start of a frame, because a change of size wipes the canvas.
  let nextRatio: number | null = null;
  const listeners = new Set<() => void>();
  /** How fast the sea moves: 1 is its usual swell, 0 is at rest. */
  let swell = 1;
  const unwatched = (now: number) => !atHome && now - awakeAt > REST_MS && rainGoal === 0 && shared.uRain.value === 0;
  const resting = (now: number) => unwatched(now) && swell === 0 && hourShown === hourGoal && nextRatio === null;
  let running = false;
  function start() {
    if (!running) {
      running = true;
      renderer.setAnimationLoop(draw);
    }
  }
  function stop() {
    running = false;
    renderer.setAnimationLoop(null);
  }
  function redraw() {
    dirty = true;
    start();
  }

  function wake() {
    redraw();
    awakeAt = performance.now();
  }

  function draw(now: number) {
    if (still) {
      if (!dirty) {
        return;
      }
      dirty = false;
      shared.uCut.value = 1;
      shared.uHotAmt.value = hot >= 0 ? 1 : 0;
      shared.uHot.value = hotCode();
      settle(Infinity);
      pointCamera();
      listeners.forEach((l) => l());
      paint(0);
      return;
    }
    if (resting(now) && !dirty) {
      stop();
      return;
    }
    // Nobody has touched anything for a while: the swell looks the same with fewer frames.
    if (now - last < (now - awakeAt > IDLE_MS ? IDLE_FRAME_MS : FRAME_MS)) {
      return;
    }
    const elapsed = last ? now - last : 16;
    last = now;
    dirty = false;
    const dt = Math.min(MAX_FRAME_S, elapsed / 1000);
    printed += dt;
    const calm = unwatched(now);
    swell += ((calm ? 0 : 1) - swell) * ease(dt, REST_PULL);
    if (calm && swell < AT_REST) {
      swell = 0;
    }
    shared.uTime.value += dt * swell;
    shared.uCut.value = 1 - Math.pow(1 - clamp(printed / PRINT_S, 0, 1), 2);
    if (nextRatio !== null) {
      setPixels(nextRatio);
      nextRatio = null;
    }
    runDay(dt);
    moveCamera(dt);
    settle(dt);
    pointCamera();
    if (hot >= 0) {
      if (shared.uHot.value % HERO_OFFSET !== hot) {
        shared.uHotAmt.value = 0;
      }
      shared.uHot.value = hotCode();
    }
    shared.uHotAmt.value += ((hot >= 0 ? 1 : 0) - shared.uHotAmt.value) * ease(dt, 9);
    listeners.forEach((l) => l());
    paint(dt);

    const steady = run >= RUN_S && now - awakeAt < IDLE_MS && elapsed < 200;
    const ratio = steady ? pixels.frame(elapsed) : null;
    if (ratio !== null) {
      nextRatio = ratio;
    }
  }

  const projected = v3(0, 0, 0);
  function project(x: number, y: number, z: number): Point {
    projected.set(x, y, z).project(camera);
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (0.5 - projected.y * 0.5) * height,
      visible: projected.z < 1 && projected.z > -1,
    };
  }
  function boxOf(v: Vessel): Box {
    const foot = project(v.x, 0, v.z);
    const head = project(v.x, v.height, v.z);
    const tall = Math.abs(foot.y - head.y);
    const broad = tall * (v.length / v.height) * 0.5 * (0.45 + 0.55 * Math.abs(Math.cos(v.heading)));
    return { x: foot.x, top: head.y, base: foot.y, height: tall, half: Math.max(9, broad), visible: foot.visible };
  }
  const SLACK = 6;
  function vesselAt(x: number, y: number): Vessel | null {
    let best: Vessel | null = null;
    let nearest = Infinity;
    for (const v of vessels) {
      const b = boxOf(v);
      const outside = Math.abs(x - b.x) > b.half + SLACK || y < b.top - SLACK || y > b.base + SLACK;
      if (!b.visible || outside) {
        continue;
      }
      const d = Math.abs(x - b.x) / b.half + Math.abs(y - (b.top + b.base) / 2) / b.height;
      if (d < nearest) {
        nearest = d;
        best = v;
      }
    }
    return best;
  }
  function godownAt(x: number, y: number): GodownSpot | null {
    const hit = town.godowns.find((g) => {
      const mid = project(g.at.x, g.at.y - g.half, g.at.z);
      const corner = project(g.at.x + g.reach, g.at.y + g.half * 0.6, g.at.z);
      return mid.visible && Math.abs(x - mid.x) < Math.abs(corner.x - mid.x) && y < mid.y + 2 && y > corner.y - 4;
    });
    return hit ?? null;
  }
  function paneAt(x: number, y: number, slack: number): Pane | null {
    let best: Pane | null = null;
    let nearest = slack;
    for (const pane of town.panes) {
      const p = project(pane.at.x, pane.at.y, pane.at.z);
      const d = Math.hypot(p.x - x, p.y - y);
      if (p.visible && d < nearest) {
        nearest = d;
        best = pane;
      }
    }
    return best;
  }

  let gone = false;
  async function moveIn() {
    const made = await furnish(renderer, small);
    if (gone) {
      made.dispose();
      return;
    }
    made.resize(width, height, pixels.ratio());
    made.setHour(hourShown);
    made.stand(1, 0, 0);
    await made.prepare(scene, camera);
    await upload(renderer, scene);
    // The window and the hour may both have changed while the room got ready.
    made.resize(width, height, pixels.ratio());
    made.setHour(hourShown);
    room = made;
    if (voyage) {
      sail(voyage.view, voyage.coverOf);
    }
  }

  fit();
  relight();
  const furnished = moveIn().then(
    () => !gone,
    (error: unknown) => {
      console.warn("The room could not load, so the front page is the harbour seen from the hill.", error);
      return false;
    },
  );
  // Through the window the harbour is drawn for the room, which compiles its own copy of the materials.
  const inRoom = startsInRoom && (await furnished);
  if (!inRoom) {
    await renderer.compileAsync(scene, camera);
    travel.at = 1;
  }
  pointCamera();
  paint(0);
  await drawn(renderer.getContext() as WebGL2RenderingContext);
  frame.prepend(canvas);

  const watcher = new ResizeObserver(() => {
    fit();
    relight();
    if (voyage) {
      sail(voyage.view, voyage.coverOf);
    }
    // Resizing wiped the canvas after this frame was drawn, so draw it again before it shows.
    pointCamera();
    paint(0);
  });
  watcher.observe(frame);
  watcher.observe(plate);
  start();
  if (inRoom) {
    // Ready for when the visitor leaves the room.
    void renderer.compileAsync(scene, camera);
  }

  return {
    vessels,
    godowns: town.godowns,
    panes: town.panes,
    /** Settles once the room is ready to stand in, or with false when it never will be. */
    furnished,
    hasRoom: () => room !== null,
    /** The room, while the visitor is standing in it. */
    room: () => (room && atHome && travel.at < LEAN_REACH + 0.05 ? room : null),
    /** How brightly the lamp in the room burns, 0 to 1. */
    lamp: () => room?.lamp() ?? 0,
    /** 0 at the desk, 1 out over the harbour. */
    travelled: () => travel.at,
    /** Leans the visitor towards the window, 0 to 1. */
    lean(much: number) {
      lean = much;
      if (still) {
        travel.at = travelGoal();
      }
      wake();
    },
    /** Holds the spyglass to a point on the canvas, or puts it down with null. */
    spy(at: { x: number; y: number } | null) {
      if (at) {
        spyglass.toX = at.x;
        spyglass.toY = at.y;
        if (spyglass.open < 0.05) {
          spyglass.x = at.x;
          spyglass.y = at.y;
        }
      }
      if (at || spyglass.held) {
        redraw();
      }
      spyglass.held = at !== null;
    },
    raining: () => shared.uRain.value,
    /** 0 is dry, 1 a downpour. */
    setRain(much: number) {
      rainGoal = much;
      redraw();
    },
    /** Whether a point on the canvas shows the harbour. */
    shows: (x: number, y: number) =>
      x > pane.x && x < pane.x + pane.w && y > pane.y && y < pane.y + pane.h && !(room && travel.at < 1 && room.hides(x, y)),
    /** How far the mount has closed in round the picture, 0 to 1. */
    mounted,
    sail,
    project,
    boxOf,
    vesselAt,
    godownAt,
    paneAt,
    wake,
    /** Called after every camera move, before the frame is drawn. Returns how to stop. */
    onFrame(l: () => void) {
      listeners.add(l);
      redraw();
      return () => {
        listeners.delete(l);
      };
    },
    hourShown: () => hourShown,
    settling: () => run < RUN_S,
    /** The visitor chose an hour. */
    setHour(h: number) {
      run = RUN_S;
      goTo(h);
      wake();
    },
    /** The clock moved on. An idle picture stays idle. */
    tick(h: number) {
      goTo(h);
      redraw();
    },
    /** Gives one vessel its hand colour, or none with -1. */
    setHot(index: number) {
      hot = index;
      wake();
    },
    point(x: number, y: number) {
      pointer.x = x;
      pointer.y = y;
      awakeAt = performance.now();
      start();
    },
    pixelRatio: () => pixels.ratio(),
    dispose() {
      gone = true;
      room?.dispose();
      window.clearTimeout(pendingHeroOff);
      watcher.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      stop();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export type Harbour = Awaited<ReturnType<typeof createHarbour>>;
