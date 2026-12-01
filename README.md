# macleod-guessr

A daily guessing game: hear a 15-second clip of a [Kevin MacLeod](https://incompetech.com) track and pick its real title from 10 options. One guess per day; everyone gets the same puzzle.

## Development

```sh
npm install
npm run dev       # local dev server
npm test          # game-logic tests
npm run build     # static site in dist/
```

`dist/` is a fully static site (relative paths), so it can be deployed to GitHub Pages, Netlify, Cloudflare Pages, etc.

## How it works

- **Catalogue** – `src/data/catalog.json` is a snapshot of incompetech's public catalogue (`pieces.json` + `genre.json`), excluding stings and tracks shorter than 60s.
- **Schedule** – the catalogue's order *is* the schedule: puzzle #N (counted in local calendar days from 1 Dec 2026, see `LAUNCH` in `src/game.ts`) uses entry N. `npm run catalog` refreshes metadata and appends new uploads to the end without reordering, so past and upcoming puzzles stay stable.
- **Options** – 9 distractors chosen with a day-seeded RNG, up to 5 from the answer's genre. Variants of the same piece (e.g. `Local Forecast` / `Local Forecast - Elevator`) never appear together.
- **Audio** – streamed directly from incompetech.com; the clip starts at a seeded point 15–60% into the track.
- **Progress** – results and stats are stored in `localStorage`.

## Licensing

Music by Kevin MacLeod (incompetech.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The game credits each track after it's revealed, and every page has a site-wide credit in the footer. This is a fan project and is not affiliated with Kevin MacLeod.
