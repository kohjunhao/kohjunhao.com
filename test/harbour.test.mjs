import assert from "node:assert/strict";
import { test } from "node:test";
import { governor } from "../src/harbour/governor.ts";
import { anchorage, guessSize } from "../src/harbour/roads.ts";

const entry = (over = {}) => ({
  slug: "a",
  title: "A",
  when: "1 Oct 2026",
  status: null,
  failed: false,
  wrecked: false,
  kind: "build",
  size: "medium",
  ...over,
});

const FRAMES = 45;
/** Feeds frames of one length until the governor answers or the time is up. */
function run(g, ms, frames = FRAMES) {
  for (let i = 0; i < frames; i++) {
    const ratio = g.frame(ms);
    if (ratio !== null) {
      return ratio;
    }
  }
  return null;
}

test("newer entries lie nearer, and every visit finds them in the same place", () => {
  const list = Array.from({ length: 45 }, (_, i) => entry({ slug: String(i) }));
  const a = anchorage(list);
  assert.deepEqual(a, anchorage(list));
  assert.ok(a[0].z > a[22].z && a[22].z > a[44].z);
});

test("the rig tells the kind of work, and a wreck keeps a hull big enough to read", () => {
  const [ship, junk, sampan, wreck] = anchorage([
    entry({ size: "large" }),
    entry({ kind: "research" }),
    entry({ kind: "home" }),
    entry({ kind: "print", wrecked: true }),
  ]);
  assert.deepEqual([ship.rig, junk.rig, sampan.rig, wreck.rig], ["ship", "junk", "sampan", "schooner"]);
});

test("a long write-up with a picture makes a large vessel", () => {
  assert.equal(guessSize({ deck: "x".repeat(200), image: "a", href: "b" }), "large");
  assert.equal(guessSize({ deck: "x".repeat(20) }), "small");
});

test("a fast screen keeps every pixel", () => {
  const g = governor(2);
  assert.equal(run(g, 16.7, 500), null);
  assert.equal(g.ratio(), 2);
});

test("a slow one draws fewer pixels until it keeps up", () => {
  const g = governor(3);
  assert.equal(g.ratio(), 2);
  assert.equal(run(g, 60), 1.5);
  assert.equal(run(g, 34), 1.2);
  assert.equal(run(g, 20), null);
  assert.equal(g.ratio(), 1.2);
});

test("a phone held to 30 frames a second gets its pixels back", () => {
  const g = governor(2);
  assert.equal(run(g, 33.3), 1.5);
  assert.equal(run(g, 33.3), 2);
  assert.equal(run(g, 33.3, 500), null);
});
