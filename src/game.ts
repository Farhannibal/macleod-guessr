// Pure, deterministic game logic: everyone gets the same puzzle on the same day.

export interface Song {
  title: string;
  file: string;
  genre: string;
  seconds: number;
  feel: string;
  isrc: string;
  bpm: number;
  instruments: string;
  year: number;
}

export interface Clue {
  label: string;
  value: string;
}

export interface Round {
  answer: Song;
  options: Song[];
  clipStart: number;
}

export interface Puzzle {
  day: number;
  rounds: Round[];
}

export interface RoundStatus {
  solved: boolean;
  done: boolean;
  guessesLeft: number;
  points: number;
}

export const ROUNDS = 5;
export const MAX_GUESSES = 3;
export const MAX_SCORE = ROUNDS * MAX_GUESSES;
export const OPTION_COUNT = 10;
export const CLIP_SECONDS = 15;
const SAME_GENRE_DISTRACTORS = 2;
// Puzzle #1 is on this local calendar date (month is 0-based).
export const LAUNCH = { year: 2026, month: 10, day: 23 };

const MS_PER_DAY = 86_400_000;

/** Puzzle number for the player's local calendar date (#1 on launch day). */
export function dayNumber(date: Date = new Date()): number {
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const launch = Date.UTC(LAUNCH.year, LAUNCH.month, LAUNCH.day);
  return Math.max(1, Math.floor((today - launch) / MS_PER_DAY) + 1);
}

/** Local calendar date of puzzle #n. */
export function dateForDay(n: number): Date {
  return new Date(LAUNCH.year, LAUNCH.month, LAUNCH.day + n - 1);
}

/** Which puzzle a `?day=N` value asks for: past or today only, anything else means today. */
export function resolveDay(param: string | null, today: number): number {
  const n = Number(param);
  return param !== null && Number.isInteger(n) && n >= 1 && n <= today ? n : today;
}

export function msUntilNextDay(date: Date = new Date()): number {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return next.getTime() - date.getTime();
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "Local Forecast - Elevator" and "Local Forecast" are the same piece for guessing purposes. */
export function baseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*\(.*?\)\s*/g, " ")
    .split(" - ")[0]
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Day N plays the next ROUNDS songs of the catalog, in order. */
export function getPuzzle(day: number, catalog: Song[]): Puzzle {
  if (catalog.length < OPTION_COUNT + ROUNDS) throw new Error("catalog too small");
  const answers = Array.from({ length: ROUNDS }, (_, r) => catalog[((day - 1) * ROUNDS + r) % catalog.length]);
  // None of today's answers may appear as a distractor in another round (that would be a free hint).
  const reserved = answers.map((a) => baseTitle(a.title));
  const rounds = answers.map((answer, r) =>
    buildRound(answer, catalog, reserved, mulberry32(hashString(`macleod-guessr:${day}:${r}`))),
  );
  return { day, rounds };
}

export function roundStatus(round: Round, guesses: string[]): RoundStatus {
  const hit = guesses.indexOf(round.answer.file);
  const solved = hit !== -1;
  return {
    solved,
    done: solved || guesses.length >= MAX_GUESSES,
    guessesLeft: MAX_GUESSES - guesses.length,
    points: solved ? MAX_GUESSES - hit : 0,
  };
}

/** 🟩 first guess, 🟨 second, 🟧 third, 🟥 missed, ⬜ not played. */
export function roundEmoji(status: RoundStatus): string {
  if (!status.done) return "⬜";
  return status.solved ? (["🟧", "🟨", "🟩"][status.points - 1] ?? "🟩") : "🟥";
}

const formatLength = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function shortList(csv: string, max = 3): string {
  const items = csv.split(",").map((s) => s.trim()).filter(Boolean);
  return items.length > max ? `${items.slice(0, max).join(", ")} +${items.length - max}` : items.join(", ");
}

/**
 * Details shown on each option, unlocked by wrong guesses: tier 0 after the first miss,
 * tier 1 after the second. Missing data is skipped (tempo falls back to track length)
 * so every tier has something.
 */
export function clueTiers(song: Song): Clue[][] {
  const tier1: Clue[] = [{ label: "Genre", value: song.genre }];
  tier1.push(song.bpm ? { label: "Tempo", value: `${song.bpm} BPM` } : { label: "Length", value: formatLength(song.seconds) });
  if (song.year) tier1.push({ label: "Released", value: String(song.year) });

  const tier2: Clue[] = [];
  if (song.feel) tier2.push({ label: "Feel", value: shortList(song.feel) });
  if (song.instruments) tier2.push({ label: "Instruments", value: shortList(song.instruments) });
  if (!tier2.length) tier2.push({ label: "Length", value: formatLength(song.seconds) });

  return [tier1, tier2];
}

export const CLUE_TIERS = 2;

/** How many clue tiers are visible on the options: one per wrong guess, all once the round is over. */
export function cluesUnlocked(round: Round, guesses: string[]): number {
  if (roundStatus(round, guesses).done) return CLUE_TIERS;
  const misses = guesses.filter((g) => g !== round.answer.file).length;
  return Math.min(misses, CLUE_TIERS);
}

function buildRound(answer: Song, catalog: Song[], reserved: string[], rand: () => number): Round {
  const used = new Set(reserved);
  const distractors: Song[] = [];
  const take = (pool: Song[], limit: number) => {
    for (const song of shuffle(pool, rand)) {
      if (distractors.length >= limit) return;
      const key = baseTitle(song.title);
      if (used.has(key)) continue;
      used.add(key);
      distractors.push(song);
    }
  };

  // A couple of same-genre options so genre alone never settles it...
  take(catalog.filter((s) => s.genre === answer.genre), SAME_GENRE_DISTRACTORS);

  // ...and the rest spread across different genres, one each, so the genre clue narrows things down.
  // Genres are picked without replacement, weighted by sqrt(size): big genres turn up more often,
  // but tiny ones (a genre with a single song) don't appear in nearly every round.
  const byGenre = new Map<string, Song[]>();
  for (const s of catalog) {
    if (s.genre === answer.genre) continue;
    byGenre.set(s.genre, [...(byGenre.get(s.genre) ?? []), s]);
  }
  const genreOrder = [...byGenre.entries()]
    .map(([, songs]) => ({ songs, key: rand() ** (1 / Math.sqrt(songs.length)) }))
    .sort((a, b) => b.key - a.key);
  for (const { songs } of genreOrder) take(songs, Math.min(OPTION_COUNT - 1, distractors.length + 1));

  // Safety net if the catalog ever runs short of genres.
  take(catalog, OPTION_COUNT - 1);

  const options = shuffle([answer, ...distractors], rand);

  // Start somewhere in the middle of the track, never running past the end.
  const latest = Math.max(0, answer.seconds - CLIP_SECONDS - 3);
  const clipStart = Math.floor(Math.min(latest, answer.seconds * (0.15 + rand() * 0.45)));

  return { answer, options, clipStart };
}

export const audioUrl = (song: Song) =>
  `https://incompetech.com/music/royalty-free/mp3-royaltyfree/${encodeURIComponent(song.file)}`;

export const songPageUrl = (song: Song) =>
  song.isrc
    ? `https://incompetech.com/music/royalty-free/index.html?isrc=${encodeURIComponent(song.isrc)}`
    : "https://incompetech.com/music/royalty-free/music.html";
