import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { smooth } from "@/harbour/random";
import { OPENING, type Woods } from "./joinery";
import { board, drawn, GLOW, luminance, solid, wrap, type Parts } from "./parts";

export type RoomEssay = { title: string; year: string; href: string };
export type RoomEntry = { title: string; when: string };

/** Something on the desk that rises under the pointer and opens a page, or moves the day on when `href` is null. */
export type Thing = {
  object: THREE.Object3D;
  over: string;
  title: string;
  href: string | null;
  /** Its foot when it lies flat; how far it has risen, and how fast that changes. */
  rest: number;
  lift: number;
  speed: number;
};

type Contents = {
  entries: RoomEntry[];
  essays: RoomEssay[];
  whale: { over: string; title: string; href: string } | null;
  name: string;
  role: string;
  font: string;
};

const ASSETS = "/room";
const PAPER = "#e3d1a9";
const INK = "#1c140d";
const LEAFLETS = ["#a8432f", "#c9a24f", "#31525a", "#d8c7a0"];
const LAMP_X = 0.4;
const LAMP_Z = 0.13;
const FLAME_Y = 0.338;

const GLB = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

async function model(name: string) {
  const { scene } = await GLB.loadAsync(`${ASSETS}/${name}.glb`);
  scene.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  return scene;
}

function paper(map: THREE.Texture) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
}

function plain(color: string | number, roughness = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

function sheet(g: THREE.BufferGeometry, m: THREE.Material) {
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const LEAF_W = 0.235;
const LEAF_H = 0.3;
const LINES = 13;

function ledgerPage(entries: RoomEntry[], right: boolean, font: string) {
  return drawn(940, 1200, (x, w, h) => {
    x.fillStyle = PAPER;
    x.fillRect(0, 0, w, h);
    const fold = x.createLinearGradient(right ? 0 : w, 0, right ? 260 : w - 260, 0);
    fold.addColorStop(0, "rgba(70,40,14,.55)");
    fold.addColorStop(1, "rgba(70,40,14,0)");
    x.fillStyle = fold;
    x.fillRect(0, 0, w, h);
    x.fillStyle = INK;
    if (!right) {
      x.font = `400 64px ${font}`;
      x.fillText("The log", 70, 112);
    }
    entries.forEach((entry, i) => {
      const y = 205 + i * 74;
      x.fillStyle = "rgba(90,60,30,.35)";
      x.fillRect(60, y + 20, w - 120, 2);
      x.fillStyle = "#5f4629";
      x.font = `400 24px ${font}`;
      x.fillText(entry.when.replace(/ \d{4}$/, ""), 66, y);
      x.fillStyle = INK;
      x.font = `700 31px ${font}`;
      x.fillText(wrap(x, entry.title, w - 270)[0], 200, y);
    });
  });
}

function leaf(side: -1 | 1) {
  const g = new THREE.PlaneGeometry(LEAF_W, LEAF_H, 14, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const across = (p.getX(i) + LEAF_W / 2) / LEAF_W;
    const u = side > 0 ? across : 1 - across;
    p.setZ(i, 0.006 + 0.02 * Math.sin(Math.min(1, u * 1.35) * Math.PI) * (1 - u * 0.5) + 0.006 * (1 - u));
  }
  g.translate((side * LEAF_W) / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

function ledger(entries: RoomEntry[], font: string) {
  const g = new THREE.Group();
  g.scale.setScalar(1.1);
  g.position.set(-0.13, 0.112, 0.195);
  g.rotation.x = -Math.PI / 2 + 0.62;
  g.add(sheet(leaf(-1), paper(ledgerPage(entries.slice(0, LINES), false, font))));
  g.add(sheet(leaf(1), paper(ledgerPage(entries.slice(LINES, LINES * 2), true, font))));
  const cover: Parts = [];
  board(cover, LEAF_W * 2 + 0.03, LEAF_H + 0.022, 0.008, 0, 0, -0.012);
  const leaves: Parts = [];
  board(leaves, LEAF_W * 2 - 0.004, LEAF_H - 0.004, 0.014, 0, 0, -0.001, 0.002);
  g.add(solid(cover, plain(0x5b1f1c, 0.7)), solid(leaves, plain(0xcdb78c, 0.9)));
  return g;
}

const LEAFLET_W = 0.13;
const LEAFLET_H = 0.186;

function leaflet(essay: RoomEssay, color: string, font: string) {
  const face = drawn(480, 686, (x, w, h) => {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    x.fillStyle = x.strokeStyle = luminance(color) > 0.52 ? "#33271c" : "#ecd19c";
    x.lineWidth = 3;
    x.strokeRect(26, 26, w - 52, h - 52);
    x.lineWidth = 1;
    x.strokeRect(34, 34, w - 68, h - 68);
    x.textAlign = "center";
    let size = 58;
    let lines: string[];
    do {
      size -= 3;
      x.font = `400 ${size}px ${font}`;
      lines = wrap(x, essay.title, w - 100);
    } while (size > 24 && (lines.length * size > h * 0.5 || lines.some((l) => x.measureText(l).width > w - 90)));
    lines.forEach((l, i) => x.fillText(l, w / 2, h * 0.24 + i * size * 1.18));
    x.font = `400 25px ${font}`;
    x.fillText(essay.year, w / 2, h - 70);
  });
  const g = new THREE.Group();
  const back: Parts = [];
  board(back, LEAFLET_W, LEAFLET_H, 0.006, 0, 0, 0, 0.001);
  const front = sheet(new THREE.PlaneGeometry(LEAFLET_W, LEAFLET_H), paper(face));
  front.position.z = 0.0034;
  g.add(solid(back, plain(color)), front);
  return g;
}

function nameCard(name: string, role: string, font: string) {
  const face = drawn(900, 564, (x, w, h) => {
    x.fillStyle = "#e4d6b5";
    x.fillRect(0, 0, w, h);
    x.fillStyle = INK;
    x.font = `400 80px ${font}`;
    x.fillText(name, 70, 150);
    x.fillStyle = "#6d5a45";
    x.font = `400 40px ${font}`;
    x.fillText(role, 70, 222);
    x.fillText("Singapore", 70, 488);
  });
  const g = new THREE.Group();
  g.position.set(0.255, 0.052, 0.36);
  g.rotation.set(-0.26, -0.12, 0);
  g.add(sheet(new THREE.BoxGeometry(0.15, 0.094, 0.0016), paper(face)));
  return g;
}

const FACE = 512;

/** The clock's face, redrawn when the minute changes. */
function dial(font: string) {
  const map = drawn(FACE, FACE, () => {});
  const x = (map.image as HTMLCanvasElement).getContext("2d")!;
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.049, 48), new THREE.MeshStandardMaterial({ map, roughness: 0.5 }));
  mesh.position.set(0, 0.091, 0.0605);
  let shown = -1;
  function show(hour: number) {
    const minute = Math.round(hour * 60);
    if (minute === shown) {
      return;
    }
    shown = minute;
    x.save();
    x.fillStyle = "#efe3c6";
    x.fillRect(0, 0, FACE, FACE);
    x.translate(FACE / 2, FACE / 2);
    x.fillStyle = x.strokeStyle = INK;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `400 50px ${font}`;
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      x.fillText(String(i), Math.sin(a) * 186, -Math.cos(a) * 186 + 4);
    }
    x.lineCap = "round";
    const hands = [
      { turn: hour / 12, length: 112, width: 17 },
      { turn: hour % 1, length: 170, width: 10 },
    ];
    for (const { turn, length, width } of hands) {
      const a = turn * Math.PI * 2;
      x.lineWidth = width;
      x.beginPath();
      x.moveTo(-Math.sin(a) * 26, Math.cos(a) * 26);
      x.lineTo(Math.sin(a) * length, -Math.cos(a) * length);
      x.stroke();
    }
    x.restore();
    map.needsUpdate = true;
  }
  return { mesh, show };
}

const FACING = "varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FLAME = /* glsl */ `varying vec2 v; uniform float t; uniform float on;
void main(){
  vec2 p = v; p.y += 0.12;
  float k = clamp((p.y + 0.28) / 0.62, 0.0, 1.0);
  p.x += sin(t * 5.0 + p.y * 6.0) * 0.022 * k;
  float w = 0.225 * sqrt(k) * (1.0 - k * k);
  float b = smoothstep(w, w * 0.25, abs(p.x)) * step(-0.28, p.y) * step(p.y, 0.34);
  vec3 c = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.86, 0.55), b) * b * 1.7;
  float r = length(p * vec2(1.0, 0.8));
  c += vec3(1.0, 0.46, 0.14) * exp(-r * 5.2) * 0.42 * smoothstep(1.0, 0.5, length(v));
  gl_FragColor = vec4(c * on, 1.0);
}`;
const HALO = /* glsl */ `varying vec2 v; uniform float on;
void main(){
  float r = length(v);
  gl_FragColor = vec4(vec3(1.0, 0.5, 0.17) * (exp(-r * 5.5) * 0.3 + exp(-r * 2.6) * 0.07) * (1.0 - smoothstep(0.55, 1.0, r)) * on, 1.0);
}`;
const CHIMNEY_VERT = "varying vec3 n; varying vec3 e; varying float y; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = normalize(-p.xyz); y = position.y; gl_Position = projectionMatrix * p; }";
const CHIMNEY_FRAG = /* glsl */ `varying vec3 n; varying vec3 e; varying float y; uniform float lit;
void main(){
  vec3 N = normalize(n);
  float f = pow(1.0 - abs(dot(N, e)), 2.6);
  float s = pow(max(0.0, dot(reflect(-e, N), normalize(vec3(-0.65, 0.5, 0.6)))), 40.0);
  vec3 c = mix(vec3(0.75, 0.82, 0.84), vec3(1.0, 0.62, 0.30), lit * smoothstep(0.2, 0.0, y));
  gl_FragColor = vec4(c, f * 0.42 + s * 0.45 + 0.018);
}`;
// Radius and height up the glass.
const CHIMNEY = [[0.026, 0], [0.03, 0.012], [0.044, 0.05], [0.046, 0.068], [0.04, 0.098], [0.029, 0.135], [0.026, 0.2], [0.028, 0.212]];

function glow(size: [number, number], fragmentShader: string, uniforms: Record<string, THREE.IUniform>, order: number) {
  const m = new THREE.ShaderMaterial({ ...GLOW, uniforms, vertexShader: FACING, fragmentShader });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), m);
  mesh.renderOrder = order;
  return mesh;
}

async function oilLamp(small: boolean) {
  const body = await model("lamp");
  body.scale.setScalar(0.62);
  body.position.set(LAMP_X, 0, LAMP_Z);
  body.traverse((o) => {
    if (/flame|glass/.test(o.name)) {
      o.visible = false;
    }
  });
  const on = { value: 1 };
  const time = { value: 0 };
  const lit = { value: 1 };
  const flame = glow([0.2, 0.28], FLAME, { t: time, on }, 5);
  flame.position.set(LAMP_X, FLAME_Y, LAMP_Z);
  const halo = glow([1.1, 1.1], HALO, { on: lit }, 7);
  halo.material.depthTest = false;
  halo.position.copy(flame.position);
  const profile = CHIMNEY.map(([r, y]) => new THREE.Vector2(r, y));
  const chimney = new THREE.Mesh(
    new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(40), 48),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { lit },
      vertexShader: CHIMNEY_VERT,
      fragmentShader: CHIMNEY_FRAG,
    }),
  );
  chimney.position.set(LAMP_X, 0.29, LAMP_Z);
  chimney.renderOrder = 6;

  const near = new THREE.PointLight(0xff9a3c, 0.5, 2.6, 1.7);
  near.position.set(LAMP_X, 0.36, LAMP_Z + 0.05);
  // A lamp throws light every way; this cone stands in for the part that reaches the shelves.
  const wide = new THREE.SpotLight(0xffb672, 6, 5, 1.32, 0.7, 1.5);
  wide.position.set(LAMP_X - 0.1, 0.62, LAMP_Z + 0.72);
  wide.target.position.set(LAMP_X - 0.42, 0.56, -0.1);
  wide.castShadow = !small;
  wide.shadow.mapSize.set(1024, 1024);
  wide.shadow.radius = 6;
  wide.shadow.bias = -0.006;
  wide.shadow.normalBias = 0.02;
  wide.shadow.camera.near = 0.08;

  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.7).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      ...GLOW,
      color: 0xff8a3a,
      map: drawn(256, 256, (x) => {
        const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
        g.addColorStop(0, "rgb(120,120,120)");
        g.addColorStop(0.35, "rgb(70,70,70)");
        g.addColorStop(0.7, "rgb(22,22,22)");
        g.addColorStop(1, "#000");
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
      }),
    }),
  );
  pool.position.set(LAMP_X, 0.0008, 0.1);

  return {
    body,
    objects: [body, flame, halo, chimney, near, wide, wide.target, pool],
    /** `strength` is 1 at night. */
    burn(strength: number, caught: number, seconds: number, camera: THREE.Camera) {
      const flicker = 1 + 0.05 * Math.sin(seconds * 7.1) * Math.sin(seconds * 2.3) + 0.03 * Math.sin(seconds * 13.7);
      time.value = seconds;
      on.value = (0.55 + 0.45 * strength) * caught;
      lit.value = strength * flicker;
      near.intensity = 0.95 * strength * flicker + 0.03;
      wide.intensity = 4.7 * strength * flicker;
      pool.material.opacity = 0.5 * strength * flicker;
      flame.quaternion.copy(camera.quaternion);
      halo.quaternion.copy(camera.quaternion);
    },
  };
}

/** When the lamp is lit, in seconds after the room first shows. */
export const MATCH = { struck: 0.35, reaches: 1.3, caught: 2, out: 1.9 };
const STRUCK_AT = new THREE.Vector3(0.66, 0.13, 0.5);
const WICK = new THREE.Vector3(LAMP_X + 0.012, FLAME_Y - 0.004, LAMP_Z + 0.03);

/** The match that lights the lamp when a visitor comes in. */
function match() {
  const on = { value: 0 };
  const time = { value: 0 };
  const flame = glow([0.13, 0.18], FLAME, { t: time, on }, 8);
  const halo = glow([0.7, 0.7], HALO, { on }, 8);
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0011, 0.0011, 0.055, 6).translate(0, -0.0275, 0).rotateZ(0.9),
    plain(0xb98a55),
  );
  const light = new THREE.PointLight(0xff8a30, 0, 2.4, 1.6);
  const held = new THREE.Group();
  held.add(flame, halo, stick, light);
  held.visible = false;
  return {
    object: held,
    burn(since: number, camera: THREE.Camera) {
      held.visible = since > MATCH.struck && since < MATCH.out;
      if (!held.visible) {
        return;
      }
      const way = smooth(MATCH.struck + 0.15, MATCH.reaches, since);
      held.position.lerpVectors(STRUCK_AT, WICK, way);
      held.position.y += Math.sin(way * Math.PI) * 0.06;
      const flare = 1 + 1.6 * Math.exp(-(since - MATCH.struck) * 9);
      const life = smooth(MATCH.struck, MATCH.struck + 0.08, since) * (1 - smooth(MATCH.out - 0.3, MATCH.out, since));
      on.value = flare * life * (0.94 + 0.06 * Math.sin(since * 31));
      time.value = since * 2.2;
      light.intensity = 0.55 * on.value;
      flame.quaternion.copy(camera.quaternion);
      halo.quaternion.copy(camera.quaternion);
    },
  };
}

/** Soft shade where things meet the wood. */
function contactShades(spots: number[][]) {
  const map = drawn(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,.85)");
    g.addColorStop(0.55, "rgba(0,0,0,.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.8 });
  return spots.map(([x, z, w, d, y = 0]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
    mesh.position.set(x, y + 0.0012, z);
    return mesh;
  });
}

const SILL_TOP = OPENING.bottom + 0.009;

export async function desk({ walnut, brass }: Woods, contents: Contents, small: boolean) {
  const { entries, essays, whale, name, role, font } = contents;
  const [lamp, clock, plant, statue] = await Promise.all([
    oilLamp(small),
    model("clock"),
    model("plant"),
    whale ? model("whale") : null,
  ]);
  const lucifer = match();
  const objects: THREE.Object3D[] = [...lamp.objects, lucifer.object, clock, plant];
  const things: Thing[] = [];
  const thing = (object: THREE.Object3D, over: string, title: string, href: string | null) => {
    objects.push(object);
    const it: Thing = { object, over, title, href, rest: object.position.y, lift: 0, speed: 0 };
    things.push(it);
    return it;
  };

  plant.scale.setScalar(0.52);
  plant.position.set(-0.62, 0, 0.13);
  plant.rotation.y = 0.8;

  thing(ledger(entries, font), `${entries.length} entries`, "The log", "/log");
  const stand: Parts = [];
  board(stand, 0.42, 0.02, 0.24, -0.13, 0.012, 0.19, 0.005);
  board(stand, 0.4, 0.13, 0.02, -0.13, 0.07, 0.1, 0.005);
  board(stand, 0.46, 0.026, 0.016, -0.13, 0.014, 0.342, 0.004);

  const shown = essays.slice(0, LEAFLETS.length);
  const tilt = [0.03, -0.03, 0.02, -0.04];
  shown.forEach((essay, i) => {
    const g = leaflet(essay, LEAFLETS[i], font);
    g.position.set(0.545 + i * 0.139, 0.113, 0.2);
    g.rotation.set(-0.2, tilt[i], 0);
    thing(g, `Essay, ${essay.year}`, essay.title, essay.href);
  });
  board(stand, 0.585, 0.018, 0.12, 0.753, 0.009, 0.205, 0.004);
  board(stand, 0.585, 0.022, 0.008, 0.753, 0.026, 0.243, 0.003);

  thing(nameCard(name, role, font), "Contact", name, "/contact");
  const clip: Parts = [];
  board(clip, 0.1, 0.012, 0.03, 0.255, 0.006, 0.356, 0.003);

  clock.scale.setScalar(0.86);
  clock.position.set(-1.16, 0, 0.13);
  clock.rotation.y = 0.22;
  const face = dial(font);
  clock.add(face.mesh);
  thing(clock, "Click to change day to night", "", null);
  thing(lamp.body, "Click to change day to night", "", null);

  if (statue && whale) {
    const size = new THREE.Box3().setFromObject(statue).getSize(new THREE.Vector3());
    statue.scale.setScalar(0.17 / size.y);
    statue.position.set(0.235, SILL_TOP, 0.045);
    statue.rotation.y = 0.5;
    thing(statue, whale.over, whale.title, whale.href);
  }

  objects.push(
    solid(stand, walnut),
    solid(clip, brass),
    ...contactShades([
      [-0.62, 0.13, 0.26, 0.24],
      [-1.16, 0.14, 0.4, 0.2],
      [-0.13, 0.2, 0.66, 0.4],
      [0.753, 0.21, 0.72, 0.2],
      [0.255, 0.365, 0.2, 0.06],
      [LAMP_X, LAMP_Z, 0.2, 0.2],
    ]),
  );
  return { objects, things, lamp, match: lucifer, plant, showHour: face.show };
}
