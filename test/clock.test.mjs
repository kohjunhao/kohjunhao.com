import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, MINUTES_PER_DAY, singaporeMinute } from "../src/lib/clock.ts";

const at = (h, min = 0) => h * 60 + min;

test("the clock reads hours and minutes", () => {
  assert.equal(clock(0), "00:00");
  assert.equal(clock(at(21, 4)), "21:04");
  assert.equal(clock(MINUTES_PER_DAY - 1), "23:59");
});

test("Singapore time is UTC plus eight, wrapping past midnight", () => {
  assert.equal(singaporeMinute(new Date("2026-11-13T13:04:00Z")), at(21, 4));
  assert.equal(singaporeMinute(new Date("2026-11-13T16:30:00Z")), at(0, 30));
});

test("the time runs from its own source, as the inline script runs it", () => {
  const copy = new Function(`return (${singaporeMinute})`)();
  assert.equal(copy(new Date("2026-11-13T13:04:00Z")), at(21, 4));
});
