import assert from "node:assert/strict";
import { test } from "node:test";
import { rainOver } from "../src/lib/weather.ts";

const answer = (readings) => ({
  data: {
    stations: [
      { id: "marina", location: { latitude: 1.28, longitude: 103.87 } },
      { id: "jurong", location: { latitude: 1.33, longitude: 103.7 } },
    ],
    readings: [{ timestamp: "2026-12-25T01:25:00+08:00", data: readings }],
  },
});

test("only rain on the town counts", () => {
  assert.equal(rainOver(answer([{ stationId: "marina", value: 0 }, { stationId: "jurong", value: 9 }])), 0);
  assert.ok(rainOver(answer([{ stationId: "marina", value: 0.2 }])) > 0.3);
});

test("a cloudburst is as hard as it gets", () => {
  assert.equal(rainOver(answer([{ stationId: "marina", value: 40 }])), 1);
});

test("an answer without readings is a dry one", () => {
  assert.equal(rainOver({}), 0);
});
