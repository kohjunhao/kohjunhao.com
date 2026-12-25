#!/bin/zsh
# Late films in one go: adds every film in ~/code/tiny-films/out that has a web/ folder, then runs
# the full check given as the first argument. Commit and push afterwards if it passes.
# usage: scripts/add-late-films.sh /path/to/check-script.sh
cd "${0:A:h}/.." || exit 1
node scripts/add-film.mjs --all || exit 1
git status --short public/shorts src/content/shorts.json
if [ -n "$1" ]; then exec "$1"; fi
