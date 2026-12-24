import * as THREE from "three";

/** What the window panes and the open gap between them share. */
export function glassUniforms(view: THREE.Texture) {
  return {
    uView: { value: view },
    uRes: { value: new THREE.Vector2(1, 1) },
    uSeconds: { value: 0 },
    /** 0 dry, 1 a downpour. */
    uRain: { value: 0 },
    /** How bright the lamp burns, and so how bright it stands reflected in the glass. */
    uLamp: { value: 0 },
    uShut: { value: 1 },
    uNight: { value: 0 },
  };
}

export type GlassUniforms = ReturnType<typeof glassUniforms>;

const COMMON = /* glsl */ `uniform sampler2D uView; uniform vec2 uRes; uniform float uSeconds, uRain, uLamp, uShut, uNight;
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h2(vec2 p){ float n = h1(p); return vec2(n, h1(p + n * 17.0)); }`;

/** Fills the opening before anything else is drawn, so the harbour also shows where a casement stands open. */
export function openAir(uniforms: GlassUniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `${COMMON}
void main(){
  vec3 c = textureLod(uView, gl_FragCoord.xy / uRes, 0.0).rgb;
  gl_FragColor = vec4(c, 0.0);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

const PANE_FRAG = /* glsl */ `${COMMON}
varying vec3 vW; varying vec2 vP;
// Every drop is a small lens: xy is the tilt of its face, z how much of the glass it covers.
vec3 beads(vec2 p, float size, float seed){
  vec2 q = p / size, cell = floor(q);
  vec2 r = h2(cell + seed);
  vec2 d = fract(q) - 0.5 - (r - 0.5) * 0.55;
  float life = fract(uSeconds * 0.035 * (0.5 + r.x) + r.y);
  float big = (0.13 + 0.25 * r.y * r.x) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.86, life) * step(1.0 - uRain * 0.8, r.x * 0.6 + r.y * 0.4 + 0.12);
  d.y *= 0.86;
  float l = length(d);
  return vec3(d / max(big, 0.001), smoothstep(big, big * 0.72, l) * step(0.02, big));
}
// Drops that run, each leaving a clear trail with beads left behind in it.
vec4 runs(vec2 p, float size, float seed){
  float column = floor(p.x / size);
  float r = h1(vec2(column, seed));
  float t = uSeconds * (0.045 + 0.05 * r) + r * 9.0;
  float y = p.y / (size * 9.0) + t + 0.05 * sin(t * 9.0 + r * 40.0);
  float cell = floor(y);
  float on = step(1.0 - uRain * 0.62, h1(vec2(column, cell + seed)));
  float wander = (h1(vec2(column, cell)) - 0.5) * 0.4 + 0.10 * sin(p.y * 38.0 + r * 30.0);
  vec2 d = vec2(p.x / size - column - 0.5 - wander, (fract(y) - 0.12) * 9.0);
  float head = length(d * vec2(1.0, 0.8));
  float drop = smoothstep(0.23, 0.17, head) * on;
  float trail = smoothstep(0.20, 0.10, abs(d.x)) * smoothstep(0.0, 0.3, d.y) * smoothstep(7.4, 2.5, d.y) * on;
  return vec4(d / 0.23, drop, trail);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 far = textureLod(uView, uv, uRain * 2.1).rgb;
  vec3 c = far;
  if (uRain > 0.01) {
    vec4 a = runs(vP, 0.034, 3.0), b = runs(vP + 0.37, 0.021, 71.0);
    float clear = max(a.w, b.w);
    vec3 sharp = textureLod(uView, uv, 0.0).rgb;
    c = mix(far * mix(1.0, 0.93, uRain), sharp, clear * 0.8);
    vec3 l = beads(vP, 0.017, 5.0), l2 = beads(vP + 0.7, 0.0095, 33.0);
    if (l2.z > l.z) { l = l2; }
    l.z *= 1.0 - clear * 0.85;
    if (a.z > l.z) { l = a.xyz; }
    if (b.z > l.z) { l = b.xyz; }
    // a drop shows the whole view upside down
    vec2 turn = -l.xy * vec2(0.050, 0.085);
    vec3 inside = textureLod(uView, clamp(uv + turn, 0.0, 1.0), 1.0).rgb;
    float rim = dot(l.xy, l.xy);
    inside *= 1.12 - 0.5 * rim * smoothstep(-0.4, 0.9, l.y);
    inside += (0.5 + 0.5 * uNight) * vec3(1.0, 0.94, 0.84) * smoothstep(0.26, 0.10, length(l.xy - vec2(-0.32, 0.42))) * 0.55;
    c = mix(c, inside, l.z);
  }
  // The lamp stands reflected in the panes, as far behind them as it is in front.
  const vec3 lamp = vec3(0.40, 0.352, -0.47);
  vec3 ray = vW - cameraPosition;
  vec3 hit = cameraPosition + ray * ((lamp.z - cameraPosition.z) / ray.z);
  vec2 d = hit.xy - lamp.xy;
  float flame = exp(-dot(d * vec2(70.0, 24.0), d * vec2(70.0, 24.0)));
  vec3 warm = vec3(1.0, 0.66, 0.30) * flame * 0.9 + vec3(1.0, 0.50, 0.20) * exp(-length(d) * 9.0) * 0.20;
  // and so, faintly, does the lit room
  warm += vec3(0.42, 0.24, 0.10) * 0.13 * smoothstep(0.9, 0.0, abs(hit.x - 0.1)) * smoothstep(0.75, 0.1, hit.y);
  c += warm * uLamp * uShut;
  float sheen = smoothstep(0.02, 0.0, abs(fract(vP.x * 1.1 + vP.y * 0.55 + 0.12) - 0.5) - 0.07);
  c += sheen * 0.022 * (1.0 - uNight);
  gl_FragColor = vec4(c, 0.0);
}`;

/** One sheet of glass, `w` by `h` metres, with its middle at `x`, `y` in its casement. */
export function paneOfGlass(uniforms: GlassUniforms, w: number, h: number, x: number, y: number) {
  const m = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader:
      "varying vec3 vW; varying vec2 vP; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; vP = position.xy + vec2(3.0 + modelMatrix[3][0], 0.0); gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: PANE_FRAG,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x, y, 0), m);
}
