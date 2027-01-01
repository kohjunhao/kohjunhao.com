// Photographs the 3D room for the front page, which shows a still until the room has been drawn.
// Run it again whenever the room changes. It needs Chrome and the built site running.
// usage: npm run build && npx next start -p 3417, then node scripts/build-room-stills.mjs http://127.0.0.1:3417
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SITE = process.argv[2] ?? "http://127.0.0.1:3417";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "room");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9377;
const MORNING = 10 * 60;
const EVENING = 21.5 * 60;
const DRAW_LIMIT_MS = 20_000;
const POLL_MS = 250;
const SETTLE_MS = 2500;
const QUALITY = 68;
// The room keeps its height on every screen and only shows more or less at the sides, so a
// picture serves every screen no wider than itself. site.css picks one by the shape of the window.
const SHAPES = [
  { suffix: "", width: 2300, height: 1000, scale: 1 },
  { suffix: "-wide", width: 3600, height: 1000, scale: 1 },
  { suffix: "-tall", width: 896, height: 1000, scale: 1.4 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "room-stills-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--use-angle=metal", "about:blank"],
  { stdio: "ignore" },
);

async function connect() {
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => []);
    const page = pages.find((p) => p.type === "page");
    if (page) {
      return new WebSocket(page.webSocketDebuggerUrl);
    }
  }
  throw new Error("Chrome did not start");
}

try {
  const socket = await connect();
  await new Promise((r) => (socket.onopen = r));
  let last = 0;
  const waiting = new Map();
  socket.onmessage = (e) => {
    const { id, result, error } = JSON.parse(e.data);
    waiting.get(id)?.(result ?? { errorText: error?.message });
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      waiting.set(++last, r);
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  };
  const roomDrawn = async () => {
    for (let waited = 0; waited < DRAW_LIMIT_MS; waited += POLL_MS) {
      await sleep(POLL_MS);
      if (await run(`location.origin === ${JSON.stringify(new URL(SITE).origin)} && !!document.querySelector(".indoors .frame canvas")`)) {
        return;
      }
    }
    throw new Error("The room was never drawn");
  };
  const pictures = [];

  for (const { suffix, width, height, scale } of SHAPES) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    const { errorText } = await send("Page.navigate", { url: SITE });
    if (errorText) {
      throw new Error(`${SITE}: ${errorText}`);
    }
    await roomDrawn();
    await run(`
      document.querySelector('.toggle:not(.motion)[aria-pressed="true"]')?.click();
      document.head.insertAdjacentHTML("beforeend", "<style>.top,.key,.hint,.mount{visibility:hidden!important}.frame{background:none!important}</style>");
    `);
    for (const [name, minute] of [["day", MORNING], ["night", EVENING]]) {
      await run(`{
        const range = document.querySelector(".clock input");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(range, ${minute});
        range.dispatchEvent(new Event("input", { bubbles: true }));
      }`);
      await sleep(SETTLE_MS);
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const file = join(OUT, `first-${name}${suffix}.webp`);
      pictures.push({ file, webp: await sharp(Buffer.from(data, "base64")).webp({ quality: QUALITY }).toBuffer() });
    }
  }
  socket.close();
  for (const { file, webp } of pictures) {
    writeFileSync(file, webp);
    console.log(`${file} ${Math.round(webp.length / 1000)} kB`);
  }
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
