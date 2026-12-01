// Pure, deterministic game logic: everyone gets the same puzzle on the same day.

export interface Song {
  title: string;
  file: string;
  genre: string;
  seconds: number;
  feel: string;
  isrc: string;
}

export interface Puzzle {
  day: number;
  answer: Song;
  options: Song[];
  clipStart: number;
}

export const OPTION_COUNT = 10;
export const CLIP_SECONDS = 15;
const SAME_GENRE_DISTRACTORS = 5;
// Puzzle #1 is on this local calendar date (month is 0-based).
export const LAUNCH = { year: 2026, month: 11, day: 1 };

const MS_PER_DAY = 86_400_000;

/** Puzzle number for the player's local calendar date (#1 on launch day). */
export function dayNumber(date: Date = new Date()): number {
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const launch = Date.UTC(LAUNCH.year, LAUNCH.month, LAUNCH.day);
  return Math.max(1, Math.floor((today - launch) / MS_PER_DAY) + 1);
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

export function getPuzzle(day: number, catalog: Song[]): Puzzle {
  if (catalog.length < OPTION_COUNT) throw new Error("catalog too small");
  const answer = catalog[(day - 1) % catalog.length];
  const rand = mulberry32(hashString(`macleod-guessr:${day}`));

  const used = new Set([baseTitle(answer.title)]);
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

  // Mostly same-genre options so the mood alone doesn't give it away, topped up from everything.
  take(catalog.filter((s) => s.genre === answer.genre), SAME_GENRE_DISTRACTORS);
  take(catalog, OPTION_COUNT - 1);

  const options = shuffle([answer, ...distractors], rand);

  // Start somewhere in the middle of the track, never running past the end.
  const latest = Math.max(0, answer.seconds - CLIP_SECONDS - 3);
  const clipStart = Math.floor(Math.min(latest, answer.seconds * (0.15 + rand() * 0.45)));

  return { day, answer, options, clipStart };
}

export const audioUrl = (song: Song) =>
  `https://incompetech.com/music/royalty-free/mp3-royaltyfree/${encodeURIComponent(song.file)}`;

export const songPageUrl = (song: Song) =>
  song.isrc
    ? `https://incompetech.com/music/royalty-free/index.html?isrc=${encodeURIComponent(song.isrc)}`
    : "https://incompetech.com/music/royalty-free/music.html";
