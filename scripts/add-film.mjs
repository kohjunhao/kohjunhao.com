// Puts short films on the /shorts page: a 1280-wide copy and a 960-wide WebP poster into public/shorts/, named
// by slug, and a line each in src/content/shorts.json. It only reads from ~/code/tiny-films.
// A film already on the site is left alone unless its source is newer or --force is given; its
// line in the list is updated.
//
// usage: node scripts/add-film.mjs <name> [--title "Shoe"] [--line "One plain sentence."] [--href https://...]
//                                  [--slug shoe] [--from /path/to/film.mp4] [--poster /path/to/still.jpg] [--force]
//        node scripts/add-film.mjs --all     every film in ~/code/tiny-films/out that has a web/ folder
//
// A film's web/ folder holds <name>.mp4 (1280 wide), <name>.jpg (the poster) and title.txt (the
// title, a tab, one sentence). The film and the words are used as they are, and the poster is
// re-encoded. Without web/, ffmpeg makes the copy and takes a still from out/<name>/<name>.mp4 or
// from --from, and --title and --line are needed.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "public", "shorts");
const LIST = join(ROOT, "src", "content", "shorts.json");
const FILMS_HOME = join(homedir(), "code", "tiny-films", "out");
const WEB_WIDTH = 1280;
const VIDEO_QUALITY = "25";
const AUDIO_BITRATE = "128k";
const POSTER_WIDTH = 960;
const POSTER_QUALITY = 80;
/** How far into the film the poster is taken, as a share of its length. */
const POSTER_AT = 0.4;
// Some films stay off the site, whatever their folder, slug or title is called. Their words are listed
// one to a line in a file git ignores, so that the names stay out of this public repo.
const OFF_SITE = join(ROOT, "data", "raw", "films-off-site.txt");
const offSite = existsSync(OFF_SITE) ? readFileSync(OFF_SITE, "utf8").split("\n").map((w) => w.trim()).filter(Boolean) : [];
if (!offSite.length) {
  console.warn(`note   no ${OFF_SITE}, so no film is held back`);
}
const NEVER = offSite.length ? new RegExp(`\\b(${offSite.join("|")})\\b`, "i") : null;
const barred = (...words) => words.some((word) => word && NEVER?.test(word.replace(/[-_]/g, " ")));

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const force = args.includes("--force");

const ffmpeg = (...rest) => execFileSync("ffmpeg", ["-v", "error", "-y", ...rest], { stdio: "inherit" });
const seconds = (file) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));

/** Returns false when the film could not be added. */
async function add(name, given) {
  const slug = given.slug ?? name;
  if (barred(name, slug, given.title)) {
    console.log(`skip   ${name}: it stays off the site`);
    return true;
  }
  const folder = join(FILMS_HOME, name);
  const web = join(folder, "web");
  const webVideo = join(web, `${name}.mp4`);
  const webPoster = join(web, `${name}.jpg`);
  const webWords = join(web, "title.txt");
  const source = given.from ?? join(folder, `${name}.mp4`);
  const hasWeb = !given.from && existsSync(webVideo);
  if (!hasWeb && !existsSync(source)) {
    console.error(`fail   ${name}: no film at ${source}`);
    return false;
  }

  const [webTitle, webLine] = hasWeb && existsSync(webWords) ? readFileSync(webWords, "utf8").trim().split("\t") : [];
  if (barred(webTitle)) {
    console.log(`skip   ${name}: it stays off the site`);
    return true;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const video = join(OUT_DIR, `${slug}.mp4`);
  const poster = join(OUT_DIR, `${slug}.webp`);
  // A film rendered again since it was brought in is brought in again.
  const newer = (from, to) => existsSync(from) && existsSync(to) && statSync(from).mtimeMs > statSync(to).mtimeMs;
  const videoFrom = hasWeb ? webVideo : source;
  const posterFrom = given.poster ?? (hasWeb && existsSync(webPoster) ? webPoster : null);
  const remakeVideo = force || !existsSync(video) || newer(videoFrom, video);
  if (remakeVideo) {
    if (hasWeb) {
      copyFileSync(webVideo, video);
    } else {
      // faststart puts the index first, so the film starts before all of it has arrived.
      ffmpeg("-i", source, "-vf", `scale=${WEB_WIDTH}:-2`, "-c:v", "libx264", "-preset", "medium", "-crf", VIDEO_QUALITY,
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", AUDIO_BITRATE, "-movflags", "+faststart", video);
    }
    console.log(`film   ${video}`);
  }
  if (remakeVideo || !existsSync(poster) || given.poster || (posterFrom && newer(posterFrom, poster))) {
    // With no still to start from, one is taken out of the film.
    const frame = join(tmpdir(), `${slug}-poster.png`);
    if (!posterFrom) {
      ffmpeg("-ss", String(seconds(video) * POSTER_AT), "-i", video, "-frames:v", "1", frame);
    }
    await sharp(posterFrom ?? frame).resize({ width: POSTER_WIDTH }).webp({ quality: POSTER_QUALITY }).toFile(poster);
    rmSync(frame, { force: true });
    console.log(`poster ${poster}`);
  }

  const list = existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : [];
  const at = list.findIndex((f) => f.slug === slug);
  const title = given.title ?? webTitle?.trim() ?? list[at]?.title;
  const line = given.line ?? webLine?.trim() ?? list[at]?.line;
  if (!title || !line) {
    console.error(`fail   ${slug}: its files are in, but it needs a title and a line before it shows on the page`);
    return false;
  }
  const href = given.href ?? list[at]?.href;
  const entry = { slug, title, line, ...(href ? { href } : {}) };
  if (at >= 0) {
    list[at] = entry;
  } else {
    list.push(entry);
  }
  writeFileSync(LIST, `${JSON.stringify(list, null, 2)}\n`);
  console.log(`listed ${slug}: ${title}`);
  return true;
}

let ok = true;
if (args.includes("--all")) {
  const names = existsSync(FILMS_HOME) ? readdirSync(FILMS_HOME).filter((n) => existsSync(join(FILMS_HOME, n, "web", `${n}.mp4`))) : [];
  for (const name of names.sort()) {
    ok = (await add(name, {})) && ok;
  }
  console.log(`${names.length} films with a web folder`);
} else if (args[0] && !args[0].startsWith("--")) {
  ok = await add(args[0], {
    slug: flag("slug"),
    from: flag("from"),
    poster: flag("poster"),
    title: flag("title"),
    line: flag("line"),
    href: flag("href"),
  });
} else {
  console.error("usage: node scripts/add-film.mjs <name> [--title <title>] [--line <one sentence>] [--href <link>] | --all");
  ok = false;
}
process.exit(ok ? 0 : 1);
