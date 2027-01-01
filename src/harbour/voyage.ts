import * as THREE from "three";
import type { Vessel, View } from "./harbour";
import { shoreAt } from "./ground";
import { clearBearing } from "./roads";
import { v3 } from "./scene";
import type { buildTown } from "./town";

// Where the camera stands for each page, and the spring that takes it there.

export const EYE = [0, 46, 0] as const;
export const AIM = [0, 38.4, -200] as const;
const ROOFTOPS = 21;
/** How far back from the water the first houses stand. */
const TOWN_SETBACK = 7;

export function createStands(
  town: ReturnType<typeof buildTown>,
  staff: THREE.Object3D,
  vessels: Vessel[],
  isWide: () => boolean,
) {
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
  return standFor;
}

const scratch = v3(0, 0, 0);
// Critically damped, so the camera arrives without overshooting.
export function spring(at: THREE.Vector3, speed: THREE.Vector3, to: THREE.Vector3, dt: number, pull: number) {
  scratch.copy(at).sub(to);
  speed.addScaledVector(scratch, -pull * pull * dt).multiplyScalar(1 / (1 + 2 * pull * dt));
  at.addScaledVector(speed, dt);
}
export const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
