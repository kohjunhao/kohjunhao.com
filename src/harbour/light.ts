import * as THREE from "three";
import { clamp, smooth } from "./random";

const HOURS = 24;
const NOON = 13.05;
/** Hours from noon to the horizon. */
const HALF_DAY = 6.1;
const SYNODIC_DAYS = 29.530588853;
const DAY_MS = 864e5;
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);

export function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// The paper and the ink printed on it, by the hour.
const KEYS: [hour: number, paper: string, ink: string][] = [
  [0, "#26315d", "#090d22"],
  [5.4, "#2b3664", "#0a0e24"],
  [6.5, "#b99a92", "#231c2c"],
  [7.3, "#f3dcb9", "#2a1f1a"],
  [8.6, "#f6eed9", "#1e1a16"],
  [16.4, "#f6eed9", "#1e1a16"],
  [18.2, "#f5d9ae", "#2a1c17"],
  [19.0, "#dba684", "#261826"],
  [19.9, "#46497a", "#0f1130"],
  [20.8, "#26315d", "#090d22"],
  [24, "#26315d", "#090d22"],
];

function palette(hour: number) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= hour) {
    i++;
  }
  const [from, paper, line] = KEYS[i];
  const [to, nextPaper, nextLine] = KEYS[i + 1];
  const t = smooth(from, to, hour);
  return { paper: ink(paper).lerp(ink(nextPaper), t), ink: ink(line).lerp(ink(nextLine), t) };
}

/** 0 at new moon, 0.5 at full. From the mean month, so it can be half a day out. */
export function moonPhase(ms: number) {
  const months = (ms - KNOWN_NEW_MOON_MS) / DAY_MS / SYNODIC_DAYS;
  return months - Math.floor(months);
}

/** The colours and the lights that the shaders share. */
export function lightUniforms(phase: number) {
  return {
    uNight: { value: 0 },
    uDusk: { value: 0 },
    uMoonUp: { value: 0 },
    uSunShow: { value: 0 },
    uPaper: { value: ink("#f6eed9") },
    uInk: { value: ink("#1e1a16") },
    uHi: { value: ink("#efe6cb") },
    uGold: { value: ink("#c98d22") },
    uKey: { value: new THREE.Vector3(0, 1, 0) },
    uSunDir: { value: new THREE.Vector3(0, -1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uPhase: { value: phase },
    uMoonSize: { value: 0.031 },
  };
}

type Arc = { middle: number; sweep: number };
// The paths are drawn low and narrow so both lights stay inside the picture. A phone shows a tall
// slice of it with one gap between the leaves, and they keep to that gap.
const WIDE_ARC: Arc = { middle: 0.05, sweep: 0.22 };
const NARROW_ARC: Arc = { middle: -0.088, sweep: 0.035 };
const SUN_HEIGHT = 0.245;
const MOON_HEIGHT = 0.235;

function onArc(into: THREE.Vector3, arc: Arc, travel: number, height: number) {
  const up = height * Math.cos((clamp(travel, -1.15, 1.15) * Math.PI) / 2);
  const across = arc.middle + travel * arc.sweep;
  into.set(Math.sin(across) * Math.cos(up), Math.sin(up), -Math.cos(across) * Math.cos(up));
  return up;
}

export function lightHour(u: ReturnType<typeof lightUniforms>, hour: number, narrow: boolean) {
  const colours = palette(hour);
  u.uPaper.value.copy(colours.paper);
  u.uInk.value.copy(colours.ink);
  const night = 1 - smooth(5.6, 6.9, hour) * (1 - smooth(18.9, 20.2, hour));
  u.uNight.value = night;
  const dawn = smooth(5.9, 6.8, hour) * (1 - smooth(7.2, 8.8, hour));
  const dusk = smooth(16.6, 18.5, hour) * (1 - smooth(19.2, 20.2, hour));
  u.uDusk.value = Math.max(dawn, dusk);

  const arc = narrow ? NARROW_ARC : WIDE_ARC;
  const sun = (hour - NOON) / HALF_DAY;
  onArc(u.uSunDir.value, arc, sun, SUN_HEIGHT);
  u.uSunShow.value = Math.abs(sun) < 1.12 ? 1 : 0;

  let moonHours = hour - (NOON + u.uPhase.value * HOURS);
  moonHours -= Math.round(moonHours / HOURS) * HOURS;
  const moon = moonHours / HALF_DAY;
  const moonHeight = onArc(u.uMoonDir.value, arc, moon, MOON_HEIGHT);
  u.uMoonUp.value = smooth(0, 0.03, moonHeight) * smooth(0.25, 0.8, night);

  const byMoon = night > 0.5;
  const travel = byMoon ? moon : sun;
  const offNoon = Math.abs(travel) < 0.15 ? 0.2 : 0;
  u.uKey.value.set(clamp(travel, -1, 1) * 0.8 + offNoon, 0.55, byMoon ? 0.3 : 0.42).normalize();
  u.uGold.value.copy(ink("#c98d22")).lerp(ink("#f3bd5c"), night);
}
