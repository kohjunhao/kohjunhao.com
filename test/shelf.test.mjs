import assert from "node:assert/strict";
import { test } from "node:test";
import { buildShelf } from "../scripts/build-shelf.mjs";

const FILM_HEAD = ["Notes", "Title", "Status", "Type", "Year", "Genre", "Director / Creator", "Main cast", "Platform", "Runtime (h)", "Seasons", "On NAS list"];
const film = (title, status, year = "2020.0") => ["private note", title, status, "Movie", year, "Drama", "A Director", "Someone", "Netflix", "2.0", "", "TRUE"];

const sheet = (over = {}) => ({
  "Movies & Shows": [FILM_HEAD, film("Seen", "Watched"), film("Later", "To watch"), film("No status", ""), film("65.0", "Watched", "2023.0")],
  Books: [
    ["Title", "Author", "Read", "Finished", "For kids", "Notes"],
    ["Done Book", "An Author", "TRUE", "42161.0", "FALSE", "private note"],
    ["Unread Book", "An Author", "FALSE", "", "FALSE", ""],
  ],
  Games: [["Title", "Notes"], ["Portal", "private note"]],
  "Board Games": [["Title", "Notes"], ["Catan", ""]],
  ...over,
});

test("only watched films and read books are published", () => {
  const { shelf } = buildShelf(sheet());
  assert.deepEqual(shelf.films.map((f) => f.title), ["Seen", "65"]);
  assert.deepEqual(shelf.books.map((b) => b.title), ["Done Book"]);
});

test("columns are found by header name, wherever they sit", () => {
  const { shelf } = buildShelf(sheet());
  assert.deepEqual(shelf.films[0], {
    slug: "seen-2020",
    title: "Seen",
    year: 2020,
    type: "Movie",
    director: "A Director",
    platform: "Netflix",
    hours: 2,
  });
  assert.deepEqual(shelf.books[0], { slug: "done-book", title: "Done Book", author: "An Author", read: "2015-06-06" });
});

test("notes, flags and other private columns never reach the output", () => {
  const { shelf } = buildShelf(sheet());
  const out = JSON.stringify(shelf);
  assert.doesNotMatch(out, /private note|TRUE|Drama|Someone/);
  assert.deepEqual(Object.keys(shelf.games[0]), ["slug", "title"]);
  assert.deepEqual(Object.keys(shelf.boardGames[0]), ["slug", "title"]);
});

test("a repeated title and year is dropped once and reported with its sheet row", () => {
  const rows = [FILM_HEAD, film("Seen", "Watched"), film("seen ", "Watched"), film("Seen", "Watched", "1999.0")];
  const { shelf, duplicates } = buildShelf(sheet({ "Movies & Shows": rows }));
  assert.deepEqual(shelf.films.map((f) => f.slug), ["seen-2020", "seen-1999"]);
  assert.deepEqual(duplicates, [{ tab: "Movies & Shows", row: 3, title: "seen", firstRow: 2 }]);
});

test("a missing tab stops the build with a plain message", () => {
  const rest = sheet();
  delete rest.Games;
  assert.throws(() => buildShelf(rest), /no tab named "Games"/);
});

test("a missing column stops the build with a plain message", () => {
  const rows = [FILM_HEAD.map((h) => (h === "Status" ? "State" : h)), film("Seen", "Watched")];
  assert.throws(() => buildShelf(sheet({ "Movies & Shows": rows })), /tab "Movies & Shows" has no column named "Status"/);
});
