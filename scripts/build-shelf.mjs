// Builds src/data/shelf.json, the public part of kjh's "Books + Games + Movies" sheet, from
// the private export in data/raw/shelf.json (gitignored). Only the columns that describe
// the work itself are copied; his notes, flags and source columns stay private.
// usage: node scripts/build-shelf.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SOURCE = join(ROOT, "data", "raw", "shelf.json");
const OUT = join(ROOT, "src", "data", "shelf.json");

// Each list names its tab and the column headers it reads. Columns are found by header, so a
// column that moves in the sheet is still read, and a renamed one stops the build.
const FILMS = {
  tab: "Movies & Shows",
  columns: {
    title: "Title",
    status: "Status",
    type: "Type",
    year: "Year",
    director: "Director / Creator",
    platform: "Platform",
    hours: "Runtime (h)",
  },
};
const BOOKS = { tab: "Books", columns: { title: "Title", author: "Author", read: "Read", finished: "Finished" } };
const GAMES = { tab: "Games", columns: { title: "Title" } };
const BOARD_GAMES = { tab: "Board Games", columns: { title: "Title" } };
// The films tab also holds the watchlist; only these rows are finished.
const WATCHED = "Watched";
const CHECKED = "TRUE";
// The header is row 1 of a sheet tab, so the first data row is row 2.
const FIRST_DATA_ROW = 2;
// Sheets stores dates as days since 30 Dec 1899.
const SHEET_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

// A title that is only a number, such as the film "65" or the series "1899", comes out of
// the sheet export as "65.0", so the float formatting is undone.
const clean = (value) =>
  (value ?? "")
    .toString()
    .trim()
    .replace(/^(\d+)\.0$/, "$1");
// A title that is a percentage, such as the series "3%", comes out as "0.03".
const filmTitle = (title) => title.replace(/^0\.\d+$/, (share) => `${Number((share * 100).toFixed(2))}%`);
const number = (text) => (text === "" || text === "N/A" ? null : Number(text));

export function slugify(title, year) {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return year ? `${base}-${year}` : base;
}

/**
 * The rows of one tab as objects keyed by the names in `columns`, each with the number of its
 * row in the sheet. Rows with no title are skipped.
 */
function read(raw, { tab, columns }) {
  const rows = raw[tab];
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`The sheet export has no tab named "${tab}". Its tabs are: ${Object.keys(raw).join(", ")}.`);
  }

  const headers = rows[0].map(clean);
  const at = {};
  for (const [key, header] of Object.entries(columns)) {
    at[key] = headers.indexOf(header);
    if (at[key] === -1) {
      throw new Error(`The tab "${tab}" has no column named "${header}". Its columns are: ${headers.join(", ")}.`);
    }
  }

  return rows
    .slice(1)
    .map((row, i) => {
      const item = { row: i + FIRST_DATA_ROW };
      for (const key of Object.keys(columns)) {
        item[key] = clean(row[at[key]]);
      }
      return item;
    })
    .filter((item) => item.title);
}

/** Keeps the first row for each slug and records every later one in `duplicates`. */
function unique(tab, entries, duplicates) {
  const firstRow = new Map();
  const kept = [];
  for (const { row, item } of entries) {
    if (firstRow.has(item.slug)) {
      duplicates.push({ tab, row, title: item.title, firstRow: firstRow.get(item.slug) });
      continue;
    }
    firstRow.set(item.slug, row);
    kept.push(item);
  }
  return kept;
}

function films(raw, duplicates) {
  const entries = read(raw, FILMS)
    .filter((r) => r.status === WATCHED)
    .map((r) => {
      const title = filmTitle(r.title);
      const year = number(r.year);
      const item = {
        slug: slugify(title, year),
        title,
        year,
        type: r.type || "Movie",
        director: r.director,
        platform: r.platform,
        hours: number(r.hours),
      };
      return { row: r.row, item };
    });
  return unique(FILMS.tab, entries, duplicates);
}

function books(raw, duplicates) {
  const entries = read(raw, BOOKS)
    .filter((r) => r.read === CHECKED)
    .map((r) => {
      const serial = number(r.finished);
      const read = serial ? new Date(SHEET_EPOCH + serial * DAY_MS).toISOString().slice(0, 10) : null;
      return { row: r.row, item: { slug: slugify(r.title), title: r.title, author: r.author, read } };
    });
  return unique(BOOKS.tab, entries, duplicates);
}

function titles(raw, list, duplicates) {
  const entries = read(raw, list).map((r) => ({ row: r.row, item: { slug: slugify(r.title), title: r.title } }));
  return unique(list.tab, entries, duplicates);
}

/**
 * The public shelf from the parsed sheet export, and the repeated rows that were left out.
 * Throws when a tab or a column it needs is missing.
 */
export function buildShelf(raw, built = new Date().toISOString().slice(0, 10)) {
  const duplicates = [];
  const shelf = {
    built,
    films: films(raw, duplicates),
    books: books(raw, duplicates),
    games: titles(raw, GAMES, duplicates),
    boardGames: titles(raw, BOARD_GAMES, duplicates),
  };
  return { shelf, duplicates };
}

function main() {
  let result;
  try {
    result = buildShelf(JSON.parse(readFileSync(SOURCE, "utf8")));
  } catch (error) {
    console.error(`build-shelf stopped, ${OUT} is unchanged: ${error.message}`);
    process.exit(1);
  }

  const { shelf, duplicates } = result;
  writeFileSync(OUT, JSON.stringify(shelf));
  console.log(
    `ok ${OUT}: ${shelf.films.length} films and shows, ${shelf.books.length} books, ${shelf.games.length} games, ${shelf.boardGames.length} board games`,
  );
  for (const d of duplicates) {
    console.log(`left out a repeat: ${d.tab} row ${d.row} "${d.title}" repeats row ${d.firstRow}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
