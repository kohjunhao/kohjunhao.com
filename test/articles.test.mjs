import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const articles = JSON.parse(readFileSync(new URL("../src/content/articles.json", import.meta.url), "utf8"));

test("every picture in an essay comes with its size, so the text below it stays put", () => {
  for (const article of articles) {
    const pictures = [...article.markdown.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    for (const src of pictures) {
      const size = article.pictures.find((p) => p.src === src);
      assert.ok(size && size.w > 0 && size.h > 0, `${article.slug}: ${src} has no size`);
    }
  }
});
