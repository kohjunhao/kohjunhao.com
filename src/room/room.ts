import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { smooth } from "@/harbour/random";
import { nextTurn } from "@/harbour/upload";
import { desk, type Furniture, type RoomEntry, type RoomEssay, type Thing } from "./desk";
import { createFinish, type Shot } from "./finish";
import { glassUniforms, openAir } from "./glass";
import { joinery, OPENING, woods } from "./joinery";
import { volumes, type RoomBook, type RoomCompany } from "./volumes";

export { orderFurniture } from "./desk";

export type RoomContents = {
  name: string;
  role: string;
  companies: RoomCompany[];
  books: RoomBook[];
  essays: RoomEssay[];
  whale: { over: string; title: string; href: string } | null;
};

export type Rect = { x: number; y: number; w: number; h: number };

/** What the pointer is on, with where its caption goes. A null `href` means it moves the day on. */
export type Find = { over: string; title: string; href: string | null; x: number; top: number; base: number };

type RoomOptions = RoomContents & {
  renderer: THREE.WebGLRenderer;
  furniture: Furniture;
  entries: RoomEntry[];
  still: boolean;
  small: boolean;
};

/** What the harbour knows of the picture that the room needs to paint it. */
export type Outlook = Omit<Shot, "night" | "seconds"> & { rain: number };

const FOV = 28;
const TAN = Math.tan((FOV * Math.PI) / 360);
const EYE_ABOVE = 0.42;
const MIDDLE = 0.6;
// How much of the wall shows, from top to bottom, in metres.
const TALL_WIDE = 1.72;
const TALL_NARROW = 2.05;
const NARROW = 0.9;
/** Ends the walk a little past the point where the opening fills the screen. */
const PAST_FULL = 0.84;
const OPEN_ANGLE = 1.95;
/** How much of the sun the rain clouds take. */
const OVERCAST = 0.82;
const LIFT = 0.016;
const LIFT_PULL = 12;
const DUST = 170;

const mix = THREE.MathUtils.lerp;
const DUSK_AT = 18.95;
const DAWN_AT = 6.9;

function dustMotes() {
  const at = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    at.set([(Math.random() - 0.5) * 3.4, Math.random() * 1.6 - 0.1, 0.1 + Math.random() * 0.9], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(at, 3));
  const m = new THREE.PointsMaterial({ color: 0xffe6bd, size: 0.0045, transparent: true, opacity: 0.4, depthWrite: false });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return {
    points,
    drift(seconds: number) {
      for (let i = 0; i < DUST; i++) {
        at[i * 3] += Math.sin(seconds * 0.2 + i) * 0.00016;
        at[i * 3 + 1] += 0.00006 + Math.cos(seconds * 0.3 + i * 2) * 0.0001;
        if (at[i * 3 + 1] > 1.6) {
          at[i * 3 + 1] = -0.1;
        }
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}

/** The front page: a desk and two bookcases round a window. The harbour is drawn first, and shows through the opening. */
export async function createRoom(options: RoomOptions) {
  const { renderer, furniture, still, small, companies, books, entries } = options;
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-text") || "Georgia, serif";
  await document.fonts.load(`20px ${font}`).catch(() => {});

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 30);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const swatch = new THREE.WebGLRenderTarget(1, 1);
  renderer.setRenderTarget(swatch);
  const studioReady = renderer.compileAsync(studio, camera);
  renderer.setRenderTarget(null);
  await studioReady;
  swatch.dispose();
  const surroundings = pmrem.fromScene(studio, 0.04);
  studio.dispose();
  pmrem.dispose();
  scene.environment = surroundings.texture;

  const loader = new THREE.TextureLoader();
  const veneer = async (file: string) => {
    const t = await loader.loadAsync(`/room/${file}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const [grain, normal, rough] = await Promise.all(["walnut", "walnut-normal", "walnut-rough"].map(veneer));
  grain.colorSpace = THREE.SRGBColorSpace;
  const materials = woods(grain, normal, rough);
  const finish = createFinish(renderer, scene, camera);
  const glass = glassUniforms(finish.view);
  const wall = joinery(materials, glass);
  const [table, shelved] = await Promise.all([
    desk(materials, { ...options, entries, font }, furniture, small),
    volumes(companies, books, font, small ? 0.5 : 1),
  ]);
  const dust = dustMotes();
  dust.points.visible = !still;

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(-2.1, 2.55, 3.2);
  sun.target.position.set(0, 0.5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.014;
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2, bottom: -2, near: 0.2, far: 9 });
  const sky = new THREE.PointLight(0xbfd8ff, 1, 1.7, 1.4);
  sky.position.set(0, 0.62, 0.02);
  const air = new THREE.HemisphereLight(0xffffff, 0x6b5138, 1);
  scene.add(openAir(glass), ...wall.objects, ...table.objects, shelved.mesh, dust.points, sun, sun.target, sky, air);

  let width = 1;
  let height = 1;
  let lampStrength = 1;
  let day = 1;
  let rain = 0;
  const full = { sun: 0, air: 0, sky: 0, around: 0 };
  let shadowsStale = true;
  let swing = -1;
  let hovered: Thing | null = null;

  function setHour(hour: number) {
    day = smooth(6.3, 7.6, hour) * (1 - smooth(18.4, 19.7, hour));
    const dusk = Math.min(1, Math.exp(-((hour - DUSK_AT) ** 2) / 0.35) + Math.exp(-((hour - DAWN_AT) ** 2) / 0.25));
    const blend = (c: THREE.Color, night: number, noon: number, low?: number, much = 1) => {
      c.set(night).lerp(new THREE.Color(noon), day);
      if (low !== undefined) {
        c.lerp(new THREE.Color(low), dusk * much);
      }
    };
    blend(sun.color, 0x8fa8dc, 0xffd9a0, 0xff9a55, 0.7);
    full.sun = 0.75 + day * 4.5 + dusk * 0.8;
    blend(air.color, 0x4a5578, 0xeef2f5);
    blend(air.groundColor, 0x3a2716, 0x9a8468);
    full.air = 0.7 + day * 0.2;
    blend(sky.color, 0x5a78c8, 0xe4f0ff, 0xff9a60);
    full.sky = 0.35 + day * 1.1;
    full.around = 0.12 + day * 0.22;
    lampStrength = 1 - day * 0.86;
    dust.points.material.opacity = 0.12 + 0.3 * day;
    table.showHour(hour);
    light();
  }

  function light() {
    sun.intensity = full.sun * (1 - OVERCAST * rain);
    air.intensity = full.air;
    sky.intensity = full.sky;
    scene.environmentIntensity = full.around;
  }

  /** Stands the camera between the desk, at 0, and the open window, at 1. */
  function stand(travel: number, swayX: number, swayY: number) {
    const aspect = width / height;
    const tall = aspect < NARROW ? TALL_NARROW : TALL_WIDE;
    const back = tall / 2 / TAN - 0.03;
    const { half, bottom, top } = OPENING;
    const middle = (bottom + top) / 2;
    const full = Math.min((top - bottom) / 2, half / aspect) / TAN;
    const sway = 1 - travel;
    const eyeY = mix(MIDDLE + EYE_ABOVE + swayY * 0.04, middle, smooth(0, 0.8, travel));
    camera.position.set(swayX * 0.1 * sway, eyeY, mix(back, OPENING.back + full * PAST_FULL, travel));
    camera.lookAt(swayX * 0.02 * sway, mix(MIDDLE, middle, travel), mix(0, OPENING.back, travel));
    camera.updateMatrixWorld();
    const angle = smooth(0.02, 0.62, travel) * OPEN_ANGLE;
    if (angle !== swing) {
      swing = angle;
      wall.open(angle);
      glass.uShut.value = 1 - smooth(0, 0.5, angle);
      shadowsStale = true;
    }
  }

  const point = new THREE.Vector3();
  function project(x: number, y: number, z: number) {
    point.set(x, y, z).project(camera);
    return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height };
  }

  /** The part of the screen that shows the harbour. */
  function opening(): Rect {
    const { half, bottom, top, back } = OPENING;
    const corners = [-half, half].flatMap((x) => [bottom, top].map((y) => project(x, y, back)));
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const x = Math.max(0, Math.min(...xs));
    const y = Math.max(0, Math.min(...ys));
    return { x, y, w: Math.min(width, Math.max(...xs)) - x, h: Math.min(height, Math.max(...ys)) - y };
  }

  const ray = new THREE.Raycaster();
  const touched = new THREE.Vector3();
  const wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  function boundsOf(object: THREE.Object3D) {
    const b = new THREE.Box3().setFromObject(object);
    const x = (b.min.x + b.max.x) / 2;
    const head = project(x, b.max.y, b.max.z);
    return { x: head.x, top: head.y, base: project(x, b.min.y, b.max.z).y };
  }

  function aim(x: number, y: number) {
    ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
  }

  /** Lifts what lies at a point on the screen, and says what it is. */
  function hover(x: number, y: number): Find | null {
    aim(x, y);
    hovered = table.things.find((t) => ray.intersectObject(t.object).length > 0) ?? null;
    let book = -1;
    if (!hovered && ray.ray.intersectPlane(wallPlane, touched)) {
      book = shelved.list.findIndex((v) => {
        const half = (v.faces ? v.deep : v.thick) / 2;
        return Math.abs(touched.x - v.x) <= half && touched.y >= v.y && touched.y <= v.y + v.tall;
      });
    }
    shelved.pull(book);
    if (hovered) {
      return { over: hovered.over, title: hovered.title, href: hovered.href, ...boundsOf(hovered.object) };
    }
    if (book < 0) {
      return null;
    }
    const v = shelved.list[book];
    const head = project(v.x, v.y + v.tall, 0.05);
    return {
      over: v.over,
      title: v.title,
      href: v.kind === "company" ? "/investments" : "/books",
      x: head.x,
      top: head.y,
      base: project(v.x, v.y, 0.05).y,
    };
  }

  /** Whether the plant stands in front of the window at a point on the screen. */
  function hides(x: number, y: number) {
    aim(x, y);
    return ray.intersectObject(table.plant).length > 0;
  }

  function release() {
    hovered = null;
    shelved.pull(-1);
  }

  function lift(dt: number) {
    for (const t of table.things) {
      const goal = t === hovered && t.href !== null ? 1 : 0;
      if (t.lift === goal && t.speed === 0) {
        continue;
      }
      t.speed = (t.speed - LIFT_PULL * LIFT_PULL * (t.lift - goal) * dt) / (1 + 2 * LIFT_PULL * dt);
      t.lift += t.speed * dt;
      if (still || (Math.abs(t.lift - goal) < 0.001 && Math.abs(t.speed) < 0.001)) {
        t.lift = goal;
        t.speed = 0;
      }
      t.object.position.y = t.rest + t.lift * LIFT;
      shadowsStale = true;
    }
  }

  /** Draws each thing's shadow once by itself, facing away from the room, because three builds shadows as it draws them. */
  async function castShadows() {
    const casters: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.castShadow && o instanceof THREE.Mesh) {
        casters.push(o);
      }
    });
    const away = camera.clone();
    away.position.set(0, 0, 100);
    away.lookAt(0, 0, 200);
    casters.forEach((o) => (o.castShadow = false));
    for (const o of casters) {
      o.castShadow = true;
      renderer.shadowMap.needsUpdate = true;
      finish.rehearse(away);
      o.castShadow = false;
      await nextTurn();
    }
    casters.forEach((o) => (o.castShadow = true));
    shadowsStale = true;
  }

  function render(dt: number, seconds: number, outlook: Outlook) {
    lift(dt);
    if (shelved.update(dt, still)) {
      shadowsStale = true;
    }
    if (!still) {
      dust.drift(seconds);
    }
    table.lamp.burn(lampStrength, still ? 0 : seconds, camera);
    if (rain !== outlook.rain) {
      rain = outlook.rain;
      light();
    }
    glass.uSeconds.value = seconds;
    glass.uRain.value = rain;
    glass.uLamp.value = lampStrength;
    glass.uNight.value = 1 - day;
    renderer.shadowMap.needsUpdate = shadowsStale;
    shadowsStale = false;
    finish.paint({ ...outlook, night: 1 - day, seconds });
  }

  return {
    resize(w: number, h: number, pixelRatio: number) {
      width = w;
      height = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      finish.resize(w, h, pixelRatio);
      glass.uRes.value.set(Math.floor(w * pixelRatio), Math.floor(h * pixelRatio));
    },
    setHour,
    stand,
    opening,
    hover,
    hides,
    release,
    render,
    /** Gets everything onto the graphics card in small steps, so the first frame does not stall. */
    async prepare(harbour: THREE.Scene, from: THREE.Camera) {
      await finish.prepare(harbour, from);
      await castShadows();
    },
    /** How brightly the lamp burns, 0 to 1. */
    lamp: () => lampStrength,
    dispose() {
      shelved.dispose();
      surroundings.dispose();
      finish.dispose();
    },
  };
}

export type Room = Awaited<ReturnType<typeof createRoom>>;
