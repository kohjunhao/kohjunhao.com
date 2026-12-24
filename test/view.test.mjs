import assert from "node:assert/strict";
import { test } from "node:test";
import { log } from "../src/content/log.ts";
import { slugify } from "../src/lib/format.ts";
import { oldAnchor, placeOf, spotFor } from "../src/lib/view.ts";

test("every page points the picture at its own part of the harbour", () => {
  assert.deepEqual(spotFor("/"), { at: "home" });
  assert.deepEqual(spotFor("/log"), { at: "log" });
  assert.deepEqual(spotFor("/log/nkhy-launches"), { at: "entry", slug: "nkhy-launches" });
  assert.deepEqual(spotFor("/books"), { at: "shelf" });
  assert.deepEqual(spotFor("/articles/write-up-on-convex"), { at: "writing" });
  assert.deepEqual(spotFor("/investments"), { at: "portfolio" });
});

test("an entry belongs to the log, and the front page to nothing", () => {
  assert.equal(placeOf(spotFor("/log/nkhy-launches")), "log");
  assert.equal(placeOf(spotFor("/")), null);
});

test("links to the old folds still lead somewhere", () => {
  assert.equal(oldAnchor("#portfolio"), "/investments");
  assert.equal(oldAnchor(""), null);
  assert.equal(oldAnchor("#elsewhere"), null);
});

test("every log entry has an address of its own", () => {
  const slugs = log.map((e) => slugify(e.title));
  assert.equal(new Set(slugs).size, log.length);
  slugs.forEach((s) => assert.match(s, /^[a-z0-9]+(-[a-z0-9]+)*$/));
  assert.equal(slugify("Humanity's Last Ledger"), "humanitys-last-ledger");
});
