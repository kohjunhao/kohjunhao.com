import assert from "node:assert/strict";
import { test } from "node:test";
import { atomFeed } from "../src/lib/feed.ts";

const FEED = {
  title: "Koh Jun Hao",
  subtitle: "Things made & written.",
  site: "https://kohjunhao.com",
  path: "/feed.xml",
  author: "Koh Jun Hao",
  entries: [
    { path: "/log/older", title: "Older", summary: "It came first.", day: "2026-04-22" },
    { path: "/log/r-and-d", title: "R&D <fast>", summary: 'He said "go" & left.', day: "2026-12-25" },
  ],
};

test("the feed lists the newest entry first and dates itself by it", () => {
  const xml = atomFeed(FEED);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">'));
  assert.ok(xml.indexOf("/log/r-and-d") < xml.indexOf("/log/older"));
  assert.match(xml, /<feed[^>]*>\n<title>Koh Jun Hao<\/title>\n<subtitle>Things made &amp; written\.<\/subtitle>\n<id>https:\/\/kohjunhao\.com\/<\/id>\n<updated>2026-12-25T00:00:00\+08:00<\/updated>/);
  assert.match(xml, /<link rel="self" type="application\/atom\+xml" href="https:\/\/kohjunhao\.com\/feed\.xml"\/>/);
});

test("each entry has an address, a day in Singapore and its text", () => {
  const xml = atomFeed(FEED);
  assert.match(
    xml,
    /<entry>\n<title>Older<\/title>\n<link href="https:\/\/kohjunhao\.com\/log\/older"\/>\n<id>https:\/\/kohjunhao\.com\/log\/older<\/id>\n<updated>2026-04-22T00:00:00\+08:00<\/updated>\n<summary>It came first\.<\/summary>\n<\/entry>/,
  );
});

test("signs that mean something in XML are escaped", () => {
  const xml = atomFeed(FEED);
  assert.ok(xml.includes("<title>R&amp;D &lt;fast&gt;</title>"));
  assert.ok(xml.includes("<summary>He said &quot;go&quot; &amp; left.</summary>"));
  assert.ok(!xml.includes("<fast>"));
});

test("a feed with nothing in it still has a date", () => {
  assert.match(atomFeed({ ...FEED, entries: [] }), /<updated>1970-01-01T00:00:00\+08:00<\/updated>/);
});

test("an address with an ampersand is escaped too", () => {
  const xml = atomFeed({ ...FEED, entries: [{ path: "/log/a?b=1&c=2", title: "A", summary: "B", day: "2026-01-01" }] });
  assert.ok(xml.includes('<link href="https://kohjunhao.com/log/a?b=1&amp;c=2"/>'));
  assert.ok(xml.includes("<id>https://kohjunhao.com/log/a?b=1&amp;c=2</id>"));
});
