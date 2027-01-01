import * as THREE from "three";
import { upload } from "@/harbour/upload";
import { HASH } from "../lib/glsl";

/** Where the spyglass is held, in canvas pixels, and how far it is open from 0 to 1. */
export type Spyglass = { x: number; y: number; open: number };

/** The radius of the spyglass on screen, and how many times it magnifies. */
export const SPYGLASS = { radius: 98, zoom: 3.4 };

export type Shot = {
  /** Draws the harbour with a camera, into whatever target is set. */
  harbour: (camera: THREE.PerspectiveCamera) => void;
  camera: THREE.PerspectiveCamera;
  /** The part of the canvas that shows the harbour, and the offset that keeps it clear of a sheet. */
  pane: { x: number; y: number; w: number; h: number };
  shift: { x: number; y: number };
  spyglass: Spyglass;
  /** 1 in the room, 0 once the mount has closed round the picture, so the two ways of drawing meet. */
  strength: number;
  /** How hard it rains, 0 to 1. */
  rain: number;
  night: number;
  seconds: number;
};

const BLOOM_LEVELS = 5;
// Samples in each pixel. A phone's small dense screen does as well with half.
const SAMPLES = 4;
const SMALL_SAMPLES = 2;
const EXPOSURE = 1.05;

const QUAD_VERT = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

// The alpha of the room's target says how much of a pixel is lit room. The rest is the engraving,
// which is already in screen colours and must not be tone mapped a second time.
const BRIGHT_FRAG = /* glsl */ `varying vec2 v; uniform sampler2D uFrom; uniform vec2 uPx; uniform float uNight;
vec3 bright(vec2 at){
  vec4 c = texture2D(uFrom, at);
  float l = max(c.r, max(c.g, c.b));
  vec3 lamp = c.rgb * smoothstep(mix(1.6, 0.95, uNight), mix(4.0, 2.2, uNight), l);
  vec3 print = c.rgb * mix(0.16, smoothstep(0.5, 0.95, l) * 0.75, uNight);
  return min(mix(print, lamp, c.a), vec3(6.0));
}
void main(){
  gl_FragColor = vec4((bright(v + uPx * vec2(-1, -1)) + bright(v + uPx * vec2(1, -1)) + bright(v + uPx * vec2(-1, 1)) + bright(v + uPx)) * 0.25, 1.0);
}`;
const DOWN_FRAG = /* glsl */ `varying vec2 v; uniform sampler2D uFrom; uniform vec2 uPx;
void main(){
  vec3 c = texture2D(uFrom, v).rgb * 4.0;
  c += texture2D(uFrom, v + uPx * vec2(-1, -1)).rgb + texture2D(uFrom, v + uPx * vec2(1, -1)).rgb;
  c += texture2D(uFrom, v + uPx * vec2(-1, 1)).rgb + texture2D(uFrom, v + uPx).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const UP_FRAG = /* glsl */ `varying vec2 v; uniform sampler2D uFrom; uniform vec2 uPx;
void main(){
  vec3 c = texture2D(uFrom, v + uPx * vec2(-2, 0)).rgb + texture2D(uFrom, v + uPx * vec2(2, 0)).rgb;
  c += texture2D(uFrom, v + uPx * vec2(0, -2)).rgb + texture2D(uFrom, v + uPx * vec2(0, 2)).rgb;
  c += (texture2D(uFrom, v + uPx * vec2(-1, -1)).rgb + texture2D(uFrom, v + uPx * vec2(1, -1)).rgb) * 2.0;
  c += (texture2D(uFrom, v + uPx * vec2(-1, 1)).rgb + texture2D(uFrom, v + uPx).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0 * 0.8, 1.0);
}`;

const FINISH_FRAG = /* glsl */ `varying vec2 v;
uniform sampler2D uRoom, uBloom, uSpy;
uniform vec2 uRes; uniform vec4 uGlass; uniform float uStrength, uSeconds, uNight, uExposure;
float sat(float a){ return clamp(a, 0.0, 1.0); }
vec3 sat(vec3 a){ return clamp(a, 0.0, 1.0); }
vec3 fit(vec3 x){ return (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); }
vec3 film(vec3 c){
  const mat3 into = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 back = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = sat(back * fit(into * (c * uExposure / 0.6)));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
${HASH}
void main(){
  vec4 c = texture2D(uRoom, v);
  vec3 col = film(c.rgb) * c.a + c.rgb * (1.0 - c.a);
  vec3 bloom = texture2D(uBloom, v).rgb;
  col = 1.0 - (1.0 - col) * (1.0 - sat(bloom * 0.34 * uStrength));

  vec2 at = (v * uRes - uGlass.xy) / max(uGlass.z, 1.0);
  float r = length(at);
  if (uGlass.w > 0.01) {
    float px = 1.5 / uGlass.z;
    col *= 1.0 - 0.5 * uGlass.w * smoothstep(1.45, 0.95, length(at + vec2(-0.05, 0.10)));
    // the glass bulges, and splits colours a little towards its rim
    vec2 bend = at * (0.86 + 0.14 * r * r) / 0.92;
    float split = 0.012 * r * r * r;
    vec3 seen = vec3(texture2D(uSpy, 0.5 + bend * (0.5 + split)).r, texture2D(uSpy, 0.5 + bend * 0.5).g, texture2D(uSpy, 0.5 + bend * (0.5 - split)).b);
    seen *= 1.0 - 0.55 * smoothstep(0.62, 0.93, r);
    seen += vec3(1.0, 0.95, 0.85) * 0.10 * smoothstep(0.25, 0.0, abs(length(at - vec2(0.22, -0.26)) - 1.08)) * smoothstep(0.2, 0.75, at.y - at.x);
    col = mix(col, seen, uGlass.w * smoothstep(0.92 + px, 0.92 - px, r));
    // the brass
    float t = (r - 1.0) / 0.085;
    vec2 out2 = at / max(r, 0.001);
    vec3 n = normalize(vec3(out2 * t, sqrt(max(0.02, 1.0 - t * t))));
    float lit = dot(n, normalize(vec3(-0.5, 0.72, 0.5)));
    float sweep = 0.5 + 0.5 * sin(atan(at.y, at.x) * 3.0 + n.x * 2.4 + 0.6);
    vec3 brass = mix(vec3(0.13, 0.065, 0.02), vec3(0.80, 0.55, 0.23), sat(lit * 0.75 + 0.25) * (0.55 + 0.45 * sweep));
    brass += vec3(1.0, 0.86, 0.56) * (pow(sat(lit), 26.0) * 0.9 + pow(sat(dot(n, normalize(vec3(0.6, -0.55, 0.55)))), 30.0) * 0.35);
    brass *= mix(1.0, 0.72, uNight) * (1.0 - 0.6 * smoothstep(0.07, 0.0, abs(t + 0.55)));
    col = mix(col, brass, uGlass.w * smoothstep(1.0 + px * 11.0, 1.0, abs(t)));
  }

  vec2 q = v - vec2(0.5, 0.46);
  col *= 1.0 - uStrength * 0.5 * smoothstep(0.32, 0.95, length(q * vec2(1.0, 0.92)) * 1.25);
  col += uStrength * 0.028 * (h1(floor(v * uRes) + fract(uSeconds * 7.13) * 311.0) - 0.5);
  gl_FragColor = vec4(col, 1.0);
}`;

/** Draws the harbour, then the room over it, then finishes the picture the way a camera and film would. */
export function createFinish(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  small: boolean,
) {
  const samples = small ? SMALL_SAMPLES : SAMPLES;
  const target = (type: THREE.TextureDataType, samples = 0, depthBuffer = false) =>
    new THREE.WebGLRenderTarget(4, 4, { type, samples, depthBuffer });
  /** The harbour as printed. The window glass blurs and bends it, so it keeps smaller copies of itself. */
  const view = target(THREE.UnsignedByteType, samples, true);
  view.texture.generateMipmaps = true;
  view.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const spy = target(THREE.UnsignedByteType, samples, true);
  const lit = target(THREE.HalfFloatType, samples, true);
  const glow = Array.from({ length: BLOOM_LEVELS }, () => target(THREE.HalfFloatType));

  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
    new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
  const from = () => ({ uFrom: { value: null as THREE.Texture | null }, uPx: { value: new THREE.Vector2() }, uNight: { value: 0 } });
  const bright = pass(BRIGHT_FRAG, from());
  const down = pass(DOWN_FRAG, from());
  const up = pass(UP_FRAG, from(), { blending: THREE.AdditiveBlending, transparent: true });
  const finish = pass(FINISH_FRAG, {
    uRoom: { value: lit.texture },
    uBloom: { value: glow[0].texture },
    uSpy: { value: spy.texture },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGlass: { value: new THREE.Vector4() },
    uStrength: { value: 1 },
    uSeconds: { value: 0 },
    uNight: { value: 0 },
    uExposure: { value: EXPOSURE },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finish);
  quad.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(quad);
  const flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function run(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, source?: THREE.WebGLRenderTarget) {
    if (source) {
      material.uniforms.uFrom.value = source.texture;
      material.uniforms.uPx.value.set(1 / source.width, 1 / source.height);
    }
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(flat, flatCamera);
  }

  function bloom(night: number) {
    bright.uniforms.uNight.value = night;
    run(bright, glow[0], lit);
    for (let i = 1; i < BLOOM_LEVELS; i++) {
      run(down, glow[i], glow[i - 1]);
    }
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      run(up, glow[i - 1], glow[i]);
    }
  }

  const spyCamera = new THREE.PerspectiveCamera();
  function look(shot: Shot) {
    const { x, y } = shot.spyglass;
    const across = (SPYGLASS.radius * 2) / SPYGLASS.zoom;
    const { pane, shift } = shot;
    spyCamera.copy(shot.camera);
    spyCamera.setViewOffset(pane.w, pane.h, shift.x - pane.x + x - across / 2, shift.y - pane.y + y - across / 2, across, across);
    spyCamera.updateMatrixWorld();
    renderer.setRenderTarget(spy);
    shot.harbour(spyCamera);
  }

  let ratio = 1;
  let height = 1;
  const clearColor = new THREE.Color();

  return {
    view: view.texture,
    resize(w: number, h: number, pixelRatio: number) {
      ratio = pixelRatio;
      height = h;
      const [pw, ph] = [Math.floor(w * ratio), Math.floor(h * ratio)];
      view.setSize(pw, ph);
      lit.setSize(pw, ph);
      glow.forEach((g, i) => g.setSize(Math.max(2, pw >> (i + 1)), Math.max(2, ph >> (i + 1))));
      const lens = Math.round(SPYGLASS.radius * 2 * ratio);
      spy.setSize(lens, lens);
      finish.uniforms.uRes.value.set(pw, ph);
    },
    paint(shot: Shot) {
      const { pane, spyglass } = shot;
      view.scissorTest = true;
      view.scissor.set(pane.x * ratio, (height - pane.y - pane.h) * ratio, pane.w * ratio, pane.h * ratio);
      // Only rain on the glass reads the smaller copies, so a dry day doesn't make them.
      view.texture.mipmapsAutoUpdate = shot.rain > 0;
      renderer.setRenderTarget(view);
      shot.harbour(shot.camera);
      if (spyglass.open > 0.01) {
        look(shot);
      }

      renderer.getClearColor(clearColor);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(lit);
      renderer.render(scene, camera);
      renderer.setClearColor(clearColor, alpha);

      const { autoClear } = renderer;
      renderer.autoClear = false;
      bloom(shot.night);
      const u = finish.uniforms;
      const open = spyglass.open;
      u.uGlass.value.set(spyglass.x * ratio, (height - spyglass.y) * ratio, (SPYGLASS.radius * (0.7 + 0.3 * open)) * ratio, open);
      u.uStrength.value = shot.strength;
      u.uSeconds.value = shot.seconds;
      u.uNight.value = shot.night;
      run(finish, null);
      renderer.autoClear = autoClear;
    },
    /** Compiles every material for the target it is drawn to, so the first frame does not stall. */
    async prepare(harbour: THREE.Scene, from: THREE.Camera) {
      const compile = (to: THREE.WebGLRenderTarget | null, what: THREE.Scene, eye: THREE.Camera) => {
        renderer.setRenderTarget(to);
        const ready = renderer.compileAsync(what, eye);
        renderer.setRenderTarget(null);
        return ready;
      };
      const compilePass = (material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
        quad.material = material;
        return compile(to, flat, flatCamera);
      };
      await Promise.all([
        compile(view, harbour, from),
        compile(lit, scene, camera),
        ...[bright, down, up].map((material) => compilePass(material, glow[0])),
        compilePass(finish, null),
      ]);
      await upload(renderer, scene);
    },
    /** Draws the room into its own target, for what that builds. */
    rehearse(eye: THREE.Camera) {
      renderer.setRenderTarget(lit);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
    },
    dispose() {
      for (const t of [view, spy, lit, ...glow]) {
        t.dispose();
      }
    },
  };
}
