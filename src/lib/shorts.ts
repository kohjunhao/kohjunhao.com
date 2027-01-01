import { existsSync } from "node:fs";
import { join } from "node:path";
import list from "@/content/shorts.json";

// Written by scripts/add-film.mjs, which also puts each film's files in public/shorts.
type Listed = { slug: string; title: string; line: string; href?: string };

export type Short = Listed & { video: string; poster: string };

/** Every film is 16 by 9, and the page holds that shape before a poster arrives. */
export const SHORT_SIZE = { width: 1280, height: 720 };

const FOLDER = "shorts";
const onDisk = (file: string) => existsSync(join(process.cwd(), "public", FOLDER, file));

/** The films that have both their files. One that is still missing a file is left off the page. */
export const shorts: Short[] = (list as Listed[])
  .filter((f) => onDisk(`${f.slug}.mp4`) && onDisk(`${f.slug}.webp`))
  .map((f) => ({ ...f, video: `/${FOLDER}/${f.slug}.mp4`, poster: `/${FOLDER}/${f.slug}.webp` }));
