import type * as THREE from "three";
import type { Box, Point, Vessel } from "./harbour";
import { v3 } from "./scene";
import type { buildTown, GodownSpot, Pane } from "./town";

// What lies under the pointer.

export function createPicking(
  camera: THREE.Camera,
  /** The size of the canvas in CSS pixels, which changes with the window. */
  size: () => { width: number; height: number },
  vessels: Vessel[],
  town: ReturnType<typeof buildTown>,
) {
  const projected = v3(0, 0, 0);
  function project(x: number, y: number, z: number): Point {
    const { width, height } = size();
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
  return { project, boxOf, vesselAt, godownAt, paneAt };
}
