import * as THREE from "three";
import { buildFleet, type RigModel } from "./fleet";
import { groundY } from "./ground";
import type { Vessel } from "./harbour";
import { lightUniforms, moonPhase } from "./light";
import { seeded } from "./random";
import { anchorage, type Rig, type VesselEntry } from "./roads";
import * as G from "./shaders";
import { buildTown, type Godown } from "./town";

// What stands in the harbour: the sky and the sea, the land and the town, the trees, the fleet and the staff.

const SEED = 1828;
const NOISE_SIZE = 256;
const FENCE_POLL_MS = 30;
const WRECK_HULL_SHOWING = 0.6;
const ASSETS = "/harbour";
/** Added to a vessel's number while its fine hull stands in. */
export const HERO_OFFSET = 1000;

type Crop = [x: number, y: number, w: number, h: number];
const WHOLE: Crop = [0.001, 0.002, 0.998, 0.996];
export const BROW: Crop = [0.86, 0.002, 0.139, 0.094];
const BROW_MIRRORED: Crop = [0.999, 0.002, -0.139, 0.094];

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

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
export async function drawn(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED && !gl.isContextLost()) {
    await new Promise((next) => setTimeout(next, FENCE_POLL_MS));
  }
  gl.deleteSync(fence);
}

/** The town, the light and the values every shader reads, which the scenery is built from. */
export function createGrounds(godowns: Godown[], camera: THREE.Camera, startsInRoom: boolean) {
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
  return { rand, light, town, shared };
}

type Parts = ReturnType<typeof createGrounds> & {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  /** The listener for a lost context, taken off again if the hill can't load. */
  lost: (e: Event) => void;
  scene: THREE.Scene;
  entries: VesselEntry[];
  /** A small screen gets the smaller cut-outs. */
  small: boolean;
};

/** Puts everything in the scene, in the order it is drawn in. */
export async function buildScenery({ renderer, canvas, lost, scene, rand, town, shared, entries, small }: Parts) {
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
  const loader = new THREE.TextureLoader();
  const load = async (name: string) => {
    const fetchIt = () => loader.loadAsync(`${ASSETS}/${name}.webp`);
    // One more go, for a connection that dropped.
    const t = await fetchIt().catch(fetchIt);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const suffix = small ? "-small" : "";
  // The picture can do without a clump of trees, but not without the hill.
  const trees = Promise.all(TREES.map((t) => load(t.file).catch(() => null)));
  const [leftCut, rightCut] = await Promise.all([load(`left${suffix}`), load(`right${suffix}`)]).catch(
    (error: unknown) => {
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.dispose();
      renderer.forceContextLoss();
      throw error;
    },
  );
  const treeCuts = await trees;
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
    const cut = treeCuts[k];
    if (!cut) {
      return;
    }
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const look = new Float32Array(tree.count * 2);
    const mesh = new THREE.InstancedMesh(g, cutout(cut, [0.01, 0.01, 0.98, 0.98], ".15", { INST: "" }), tree.count);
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
  // A finely cut hull stands in for whichever vessel the visitor has sailed to. Each rig's is made
  // when it is first wanted.
  const fine = new Map<Rig, THREE.InstancedMesh>();
  for (const rig of new Set(vessels.map((v) => v.rig))) {
    flotilla(fleet[rig].far, vessels.filter((v) => v.rig === rig));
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
    let mesh = fine.get(v.rig);
    if (!mesh) {
      mesh = flotilla(fleet[v.rig].near(), [v]);
      fine.set(v.rig, mesh);
    }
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
  return { right, left, brow, hill, staff, rainfall, vessels, setHero, hero: () => hero };
}
