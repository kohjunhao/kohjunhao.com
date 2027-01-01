---
name: verify
description: Check that kohjunhao.com works end to end after a change, with the commands, port, phone size and traps. Use before you claim a change to this site works.
---

# Verify kohjunhao.com

1. Run `npm test`, `npm run lint` and `npx tsc --noEmit`.
2. Run `npm run build`. If it stops at the end with a Next.js upgrade notice after listing the pages, run it again.
3. Start the built site with `npx next start -p 3417`, and stop it by its process ID when you finish.
4. Look at it in a browser that has a GPU, at 1440 by 900 and at 390 by 844. Run one browser at a time.

## What to look at

- The front page at 10:00 and at 21:30. Drag the slider at the bottom right (top right on a phone and on inner pages) to change the hour.
- The first second of the front page, with an empty cache. A still of the room shows at once, and the 3D room fades in over it without a jump. If you changed the room, run `scripts/build-room-stills.mjs` first. The moon in a still follows the date it was taken.
- The room: hover the desk and the shelves for captions, click the ledger to fly through the window to the log, press Escape to fly back, and click the desk clock to swap day and night.
- Open `/contact` first, then press Escape. The room loads last there, and the front page must still arrive in it.
- Click Rain. Drops run down the panes in the room, and rain falls over the harbour on `/log`.
- Scroll on the front page. The view leans to the window and goes out of it to `/log`.
- Move over the window. The spyglass opens and follows the pointer, with the caption clear of it.
- Click Motion off. The sea, the rain and the flame stop within a few seconds, and a camera flight still finishes. Click it on again.
- Tab to the hour slider and press an arrow. It moves 15 minutes and reads out as a time.
- Go between Films, Games and Books. The sheet is there almost at once. Opening another section plays its longer entrance.
- In the console, run `document.querySelector(".frame canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()`. The picture comes back twice, and the third time you get the plain page.
- A window no larger than 526 by 500, such as a desktop zoomed to 400%, is the plain page.
- `/embeds/blackjack/index.html` at 360 and 390 wide. Buy in, deal, and open History, Info and the lab. No button is off the screen.
- Click Sound on a phone, then open an essay. The switch stays in the header.
- `/log`, one entry, `/investments`, `/films`, one essay and `/contact`. Each opens a sheet beside the picture, and the camera moves.
- Click a ship. Its entry opens. Escape goes to the log, then to the front page, and focus goes back to the link in the key.
- On a phone, open `/books` and tap List, then Covers. The search row stays on one line and nothing under it moves.
- On `/log`, click Research in the row of kinds. Only research entries and their months stay. Open one, go back with Log, and the row is as you left it.
- Fetch `/feed.xml` and one share card, such as `/cards/log/built-my-own-music-app`. The feed lists the newest entry first, and the card shows the entry's title and date under the plate.
- `/shorts` at 360 and 1440 wide. Every listed film shows a still once you are within a screen of it, no `.mp4` is fetched before a film is played, and starting a second film stops the first.
- With reduced motion on, nothing moves by itself.
- With WebGL off (Chrome's `--disable-3d-apis`), every page reads as a plain document.

## Traps

- `next start` only serves the public files that were there when it started. Restart it after you add one.
- The picture takes a few seconds to load in development. Wait for `.frame canvas` before a screenshot, then a few seconds more while the day runs on to the real hour.
- `html.live` is the switch between the two layouts. If it is missing, you are looking at the plain page.
- On a phone, sheets cover the key. Go back with Close before you pick another section.
