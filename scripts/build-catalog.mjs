// Builds src/data/catalog.json from Kevin MacLeod's public incompetech catalogue.
//
// The order of catalog.json IS the daily schedule (day N plays entry N-1), so this
// script never reorders existing entries: it keeps them in place and appends any
// newly published songs (shuffled with a fixed seed) to the end.
//
// Usage: npm run catalog

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "src/data/catalog.json");
const BASE = "https://incompetech.com/music/royalty-free";
const MIN_SECONDS = 60; // need room for a clip taken from the middle of the song
const EXCLUDED_GENRES = new Set(["Stings"]); // short stingers make poor puzzles

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "macleod-guessr-catalog-builder" } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

function toSeconds(len) {
  const parts = String(len ?? "").split(":").map(Number);
  if (parts.some(Number.isNaN)) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const [pieces, genres] = await Promise.all([
  getJson(`${BASE}/pieces.json`),
  getJson(`${BASE}/genre.json`),
]);
const genreName = new Map(genres.map((g) => [String(g.id), g.genre]));

// Every clue needs real data, so tracks missing any of it are left out of the game entirely.
const isComplete = (s) => s.bpm > 0 && s.instruments && s.feel && s.year > 0;

const fresh = new Map();
let incomplete = 0;
for (const p of pieces) {
  const genre = genreName.get(String(p.genre)) ?? "Unclassifiable";
  const seconds = toSeconds(p.length);
  if (!p.title || !p.filename || seconds < MIN_SECONDS || EXCLUDED_GENRES.has(genre)) continue;
  const song = {
    title: p.title.trim(),
    file: p.filename,
    genre,
    seconds,
    feel: (p.feel ?? "").trim(),
    isrc: p.isrc ?? "",
    bpm: Number(p.bpm) || 0,
    instruments: (p.instruments ?? "").trim(),
    year: Number(String(p.uploaded ?? "").slice(0, 4)) || 0,
  };
  if (isComplete(song)) fresh.set(p.filename, song);
  else incomplete++;
}

let existing = [];
try {
  existing = JSON.parse(await readFile(OUT, "utf8"));
} catch {
  /* first run */
}

// Keep existing schedule order (refreshing metadata where the song still exists),
// dropping any song whose data has become incomplete.
const kept = existing.map((s) => fresh.get(s.file) ?? s).filter(isComplete);
const known = new Set(kept.map((s) => s.file));
const added = shuffle(
  [...fresh.values()].filter((s) => !known.has(s.file)).sort((a, b) => a.file.localeCompare(b.file)),
  mulberry32(0x4d61634c + kept.length),
);

const catalog = [...kept, ...added];
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(catalog, null, 0).replace(/\},\{/g, "},\n{") + "\n");

const dropped = existing.length - kept.length;
console.log(
  `catalog: ${catalog.length} songs (${added.length} added, ${dropped} dropped; ` +
    `${incomplete} upstream tracks skipped for missing BPM/instruments/feel/year)`,
);
