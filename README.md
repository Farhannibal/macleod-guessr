# macleod-guessr

A daily guessing game: five rounds of 15-second clips from [Kevin MacLeod](https://incompetech.com) tracks. For each one, pick the real title from 10 options in up to 3 guesses (3 points for a first-try hit, 2 for second, 1 for third; 15 max). Everyone gets the same puzzle each day.

## Development

```sh
npm install
npm run dev       # local dev server
npm test          # game-logic + simulated-browser UI tests
npm run build     # static site in dist/
```

`dist/` is a fully static site (relative paths), so it can be deployed to GitHub Pages, Netlify, Cloudflare Pages, etc.

## How it works

- **Catalogue** – `src/data/catalog.json` is a snapshot of incompetech's public catalogue (`pieces.json` + `genre.json`), excluding stings, tracks shorter than 60s, and tracks missing any clue data (BPM, instruments, feel, year).
- **Schedule** – the catalogue's order *is* the schedule: puzzle #N (counted in local calendar days from 23 Nov 2026, see `LAUNCH` in `src/game.ts`) uses the next 5 entries (rounds), so the catalogue lasts ~7 months before repeating. `npm run catalog` refreshes metadata and appends new uploads to the end without reordering, so past and upcoming puzzles stay stable.
- **Options** – per round, 9 distractors chosen with a day-seeded RNG, up to 5 from the answer's genre. Variants of the same piece (e.g. `Local Forecast` / `Local Forecast - Elevator`) never appear together, and no round's answer appears as a distractor in another round that day.
- **Audio** – streamed directly from incompetech.com; the clip starts at a seeded point 15–60% into the track.
- **Progress** – saved to `localStorage` after every guess, so a reload resumes mid-game.
- **Archive** – `?archive` lists every past puzzle; `?day=N` plays one. Archive plays are saved but never count towards stats or streaks. Future days fall back to today.

## Licensing

Music by Kevin MacLeod (incompetech.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The game credits each track after it's revealed, and every page has a site-wide credit in the footer. This is a fan project and is not affiliated with Kevin MacLeod.
