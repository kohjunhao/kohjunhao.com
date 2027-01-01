# kohjunhao.com

Koh Jun Hao's personal site. The front page is a lamplit room with a desk, two bookcases and a
window. Outside it lies a 3D harbour drawn as a hand-coloured engraving, built round the trees of
an 1828 view of Singapore. Open anything in the room and the camera flies out over the harbour.
Every ship is an entry in the log, every godown window is a company in the portfolio, and the sky
follows the hour in Singapore. Next.js 16, App Router, three.js, deployed on Vercel from `main`.

## Run it

```bash
npm install
npm run dev
npm test
```

## How it is built

The data lives in `src/content/` and `src/data/`. Each kind of content has one typed model in
`src/lib/`, and both the picture and the page read from it:

- `log.ts` groups the log by month and gives each entry its date, status and link.
- `shelf.ts` describes the films, games and books as columns and rows, with their covers.
- `portfolio.ts` lists the companies A to Z with their sectors and counts. `stock.ts` holds names
  only: notes, years and links about an investment never go in this repo.
- `articles.ts` holds the essays.
- `feed.ts` writes the log and the essays as an Atom feed, served at `/feed.xml`.

`src/lib/format.ts` formats dates and counts. `src/lib/clock.ts` gives the time in Singapore, and
`src/lib/plate.ts` is the sky behind the share card. `src/lib/view.ts` says which part of the harbour each
address looks at.

The pages in `src/app/(harbour)/` share one layout, which keeps the picture alive while you move
between them. Each page is server-rendered HTML that opens in a sheet beside the picture. A script
in that layout adds the class `live` to the page when the browser has WebGL 2. Without the class,
the same HTML reads as a plain document under the 1828 plate.

The picture itself is in `src/harbour/`:

- `harbour.ts` runs the picture and moves the camera. `scene.ts` builds what stands in it, `voyage.ts`
  says where the camera stands for each page, and `picking.ts` answers what lies under the pointer.
- `fleet.ts` puts together the seven rigs from `western.ts` and `eastern.ts`, which use the hulls and
  sails in `rigging.ts` and the mesh builder in `mesh.ts`. `town.ts` holds the buildings, `roads.ts`
  where each vessel lies.
- `shaders.ts` cuts the engraved lines, and `light.ts` sets the colours for each hour.
- `governor.ts` draws fewer pixels on a slow device until it keeps up.

The room is in `src/room/`, and the harbour shows through its window:

- `room.ts` holds the camera, the light for each hour and what lies under the pointer.
- `joinery.ts` builds the wall, the shelves and the casements, `desk.ts` the things on the desk.
- `volumes.ts` binds a book for each company and each book read, and prints their spines.
- `finish.ts` paints the frame: the harbour behind the pane, the spyglass, the glow and the film grade.
- `glass.ts` runs rain down the panes, and `sound.ts` makes the sea, the rain and the clock.

`src/lib/room.ts` picks what the room shows. The lamp, clock, plant, whale and walnut in
`public/room/` come from Poly Haven, which releases them under CC0.

A log entry's kind picks its rig and its `size` in `src/content/log.ts` picks how big it is. An
entry without a `size` gets one from the length of its write-up. Failed work is a wreck.

To see another hour, drag the slider beside the clock, or click the clock on the desk.

## Data

Everything on the site comes from generated files under `src/data/` and `src/content/`, so
the pages themselves hold no numbers. The one live figure is the rain: `src/app/weather/route.ts`
reads Singapore's rain gauges from data.gov.sg and keeps the answer for five minutes.

```bash
npm run data
```

runs, in order:

- `scripts/build-shelf.mjs`: the public columns of the private shelf sheet
  (`data/raw/shelf.json`, not in the repo) into `src/data/shelf.json`.
- `scripts/build-shelf-covers.mjs`: cover art for the shelf, first from the pictures chosen in
  `scripts/cover-picks.json`, then from Open Library, the Steam store and English Wikipedia, into `public/shelf/`, with `src/data/covers.json` as the manifest.

Also:

- `scripts/build-room-stills.mjs`: photographs the 3D room into `public/room/first-*.webp`, by day and by
  night. The front page shows them until the room has been drawn, so run it again when the room changes.
- `scripts/build-plate.mjs data/raw/singapore-1828.jpg` crops and levels the raw scan of the
  engraving into `public/plate/` at two widths, and renders the dusk plate for the share card.
- `scripts/build-cutouts.py` cuts the trees out of the same scan into `public/harbour/`.
- `scripts/fetch-articles.mjs` pulls the essays from Paragraph as Markdown into
  `data/raw/articles/`; `scripts/build-articles.mjs` turns them into `src/content/articles.json`.
- `scripts/build-log-media.mjs` makes the thumbnails for the log from `scripts/log-media.json`.
- `scripts/shot.mjs` screenshots pages with the installed Chrome.
- `scripts/add-film.mjs <name>` puts a short film from `~/code/tiny-films/out` on `/shorts`: a 1280 wide
  copy and a poster into `public/shorts/`, and its title and line into `src/content/shorts.json`.
  `--all` adds every film that has a `web/` folder. A listed film with a file missing is left off the page.

`data/raw/` is gitignored: it holds the private sheet export, commit emails, raw essays and the
raw scan.

## Type

Libre Caslon Text and Libre Caslon Display, loaded from Google Fonts by `next/font`. The share card
draws with a static Newsreader file in `src/og/` (SIL Open Font License, see
`src/og/OFL-Newsreader.txt`). Each log entry and essay has a share card of its own
under `/cards/`, drawn by `src/og/card.tsx` with its title and date.
