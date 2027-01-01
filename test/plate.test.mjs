import assert from "node:assert/strict";
import { test } from "node:test";
import { plateModel } from "../src/lib/plate.ts";

const m = plateModel();
const at = (h, min = 0) => h * 60 + min;

test("the sky is cream by day, indigo at night and amber at dusk", () => {
  assert.deepEqual(m.skyAt(at(12)), [247, 244, 234]);
  assert.deepEqual(m.skyAt(at(2)), [38, 49, 88]);
  assert.deepEqual(m.skyAt(at(18, 30)), [241, 196, 150]);
});

test("the sky blends between keys before dawn", () => {
  const sky = m.skyAt(at(6));
  const night = [38, 49, 88];
  const dawn = [232, 198, 187];
  sky.forEach((v, i) => assert.ok(v > night[i] && v < dawn[i], `channel ${i} is ${v}`));
});

test("the sun rises at the left, peaks mid-arc and sets at the right", () => {
  const rise = m.orbAt(at(6, 51));
  assert.equal(rise.body, "sun");
  assert.ok(Math.abs(rise.x - 0.05) < 1e-9);

  const peak = m.orbAt(at(12, 57));
  assert.ok(Math.abs(peak.y - 0.1) < 1e-9);

  const set = m.orbAt(at(19, 3));
  assert.equal(set.body, "sun");
  assert.ok(Math.abs(set.x - 0.95) < 1e-9);
});

test("the moon takes over after sunset", () => {
  assert.equal(m.orbAt(at(21)).body, "moon");
  assert.equal(m.orbAt(at(3)).body, "moon");
});

test("the sun is orange at the horizon and yellow overhead", () => {
  assert.equal(m.sunColor(0), "rgb(240,108,54)");
  assert.equal(m.sunColor(0.5), "rgb(240,178,64)");
});

test("the pixel radius grows with the plate above a floor", () => {
  assert.equal(m.orbRadius(1000, "sun"), 26 * 1.15);
  assert.equal(m.orbRadius(300, "moon"), 16 * 0.9);
});
