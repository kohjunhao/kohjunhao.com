import { smooth } from "./random";

const SHORE = -206;
/** The level the town stands on. */
export const QUAY = 1.9;

export const shoreAt = (x: number) =>
  SHORE +
  9 * Math.sin(x * 0.021 + 1) +
  5 * Math.sin(x * 0.057) +
  (x < -60 ? (x + 60) * 0.22 : 0) -
  Math.max(0, x - 130) * 0.55;

/** 1 in the middle of the river, 0 on its banks. */
export function river(x: number, z: number) {
  const bend = 22 + (z + 150) * -0.55 + 10 * Math.sin(z * 0.05);
  return smooth(11, 6, Math.abs(x + 24 - bend * 0.5));
}

export function groundY(x: number, z: number) {
  const inland = smooth(-6, 7, z - shoreAt(x));
  const hill = 26 * smooth(-105, -48, z);
  return -2 + 4 * inland * (1 - river(x, z) * 0.95) + hill;
}
