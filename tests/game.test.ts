import { describe, expect, it } from "vitest";
import catalogData from "../src/data/catalog.json";
import {
  CLIP_SECONDS,
  LAUNCH,
  MAX_GUESSES,
  OPTION_COUNT,
  ROUNDS,
  baseTitle,
  clueTiers,
  cluesUnlocked,
  dateForDay,
  dayNumber,
  resolveDay,
  getPuzzle,
  roundEmoji,
  roundStatus,
  type Song,
} from "../src/game";
import { computeStats, type DayRecord } from "../src/storage";

const catalog = catalogData as Song[];

describe("dayNumber", () => {
  const { year, month, day } = LAUNCH;

  it("is #1 on launch day and counts local calendar days", () => {
    expect(dayNumber(new Date(year, month, day, 0, 0, 1))).toBe(1);
    expect(dayNumber(new Date(year, month, day, 23, 59))).toBe(1);
    expect(dayNumber(new Date(year, month, day + 1, 0, 0))).toBe(2);
    expect(dayNumber(new Date(year + 1, month, day))).toBe(366);
  });

  it("never goes below 1 before launch", () => {
    expect(dayNumber(new Date(year, month, day - 30))).toBe(1);
  });
});

describe("archive days", () => {
  it("maps puzzle numbers back to dates", () => {
    expect(dateForDay(1)).toEqual(new Date(LAUNCH.year, LAUNCH.month, LAUNCH.day));
    expect(dateForDay(32)).toEqual(new Date(LAUNCH.year, LAUNCH.month, LAUNCH.day + 31));
    expect(dayNumber(dateForDay(100))).toBe(100);
  });

  it("only allows past puzzles and today", () => {
    expect(resolveDay(null, 10)).toBe(10);
    expect(resolveDay("3", 10)).toBe(3);
    expect(resolveDay("10", 10)).toBe(10);
    for (const bad of ["11", "0", "-2", "2.5", "abc", ""]) expect(resolveDay(bad, 10)).toBe(10);
  });
});

describe("baseTitle", () => {
  it("treats variants as the same piece", () => {
    expect(baseTitle("Local Forecast - Elevator")).toBe(baseTitle("Local Forecast"));
    expect(baseTitle("Something (Remix)")).toBe(baseTitle("Something"));
  });
});

describe("getPuzzle", () => {
  it("is deterministic per day", () => {
    expect(getPuzzle(42, catalog)).toEqual(getPuzzle(42, catalog));
    expect(getPuzzle(42, catalog).rounds[0].answer).not.toEqual(getPuzzle(43, catalog).rounds[0].answer);
  });

  it("produces valid rounds for several years of days", () => {
    for (let day = 1; day <= 1500; day++) {
      const { rounds } = getPuzzle(day, catalog);
      expect(rounds).toHaveLength(ROUNDS);
      const todaysAnswers = new Set(rounds.map((r) => baseTitle(r.answer.title)));
      for (const round of rounds) {
        expect(round.options).toHaveLength(OPTION_COUNT);
        expect(round.options).toContain(round.answer);
        const bases = round.options.map((s) => baseTitle(s.title));
        expect(new Set(bases).size).toBe(OPTION_COUNT);
        // other rounds' answers never appear as distractors
        const leaks = round.options.filter(
          (s) => s !== round.answer && todaysAnswers.has(baseTitle(s.title)),
        );
        expect(leaks).toEqual([]);
        expect(round.clipStart).toBeGreaterThanOrEqual(0);
        expect(round.clipStart + CLIP_SECONDS).toBeLessThanOrEqual(round.answer.seconds);
      }
    }
  });

  it("spreads options across genres so the genre clue is useful", () => {
    for (let day = 1; day <= 300; day++) {
      for (const round of getPuzzle(day, catalog).rounds) {
        const same = round.options.filter((s) => s.genre === round.answer.genre);
        expect(same.length).toBeLessThanOrEqual(3); // answer + 2
        const others = round.options.filter((s) => s.genre !== round.answer.genre).map((s) => s.genre);
        expect(new Set(others).size).toBe(others.length); // one per other genre
      }
    }
  });

  it("does not repeat an answer until the catalog is exhausted", () => {
    const days = Math.floor(catalog.length / ROUNDS);
    const seen = new Set<string>();
    for (let day = 1; day <= days; day++) for (const r of getPuzzle(day, catalog).rounds) seen.add(r.answer.file);
    expect(seen.size).toBe(days * ROUNDS);
  });
});

describe("roundStatus", () => {
  const round = getPuzzle(1, catalog).rounds[0];
  const wrong = round.options.filter((s) => s !== round.answer).map((s) => s.file);
  const right = round.answer.file;

  it("scores by guess number", () => {
    expect(roundStatus(round, [right])).toMatchObject({ solved: true, done: true, points: 3 });
    expect(roundStatus(round, [wrong[0], right])).toMatchObject({ solved: true, points: 2 });
    expect(roundStatus(round, [wrong[0], wrong[1], right])).toMatchObject({ solved: true, points: 1 });
  });

  it("ends after the last wrong guess", () => {
    expect(roundStatus(round, [])).toMatchObject({ done: false, guessesLeft: MAX_GUESSES });
    expect(roundStatus(round, [wrong[0]])).toMatchObject({ done: false, guessesLeft: 2 });
    expect(roundStatus(round, wrong.slice(0, 3))).toMatchObject({ solved: false, done: true, points: 0 });
  });

  it("maps to share emoji", () => {
    expect(roundEmoji(roundStatus(round, [right]))).toBe("🟩");
    expect(roundEmoji(roundStatus(round, [wrong[0], right]))).toBe("🟨");
    expect(roundEmoji(roundStatus(round, [wrong[0], wrong[1], right]))).toBe("🟧");
    expect(roundEmoji(roundStatus(round, wrong.slice(0, 3)))).toBe("🟥");
    expect(roundEmoji(roundStatus(round, []))).toBe("⬜");
  });
});

describe("clues", () => {
  const round = getPuzzle(1, catalog).rounds[0];
  const wrong = round.options.filter((s) => s !== round.answer).map((s) => s.file);
  const labels = (tiers: { label: string }[][]) => tiers.map((t) => t.map((c) => c.label));

  it("has genre/tempo/year then feel/instruments tiers", () => {
    expect(labels(clueTiers(round.answer))).toEqual([
      ["Genre", "Tempo", "Released"],
      ["Feel", "Instruments"],
    ]);
  });

  it("unlocks one tier per wrong guess, and everything once the round is over", () => {
    expect(cluesUnlocked(round, [])).toBe(0);
    expect(cluesUnlocked(round, wrong.slice(0, 1))).toBe(1);
    expect(cluesUnlocked(round, wrong.slice(0, 2))).toBe(2);
    expect(cluesUnlocked(round, wrong.slice(0, 3))).toBe(2);
    expect(cluesUnlocked(round, [round.answer.file])).toBe(2); // solved: reveal all
  });

  it("only includes songs with every piece of clue data", () => {
    const incomplete = catalog.filter((s) => !(s.bpm > 0 && s.year > 0 && s.genre && s.feel.trim() && s.instruments.trim()));
    expect(incomplete.map((s) => s.title)).toEqual([]);
  });

  it("shortens long instrument lists but keeps the full list for expanding", () => {
    const song = { ...catalog[0], instruments: "A, B, C, D, E, F, G, H" };
    expect(clueTiers(song)[1]).toContainEqual({
      label: "Instruments",
      value: "A, B, C",
      more: 5,
      full: "A, B, C, D, E, F, G, H",
    });
    expect(clueTiers({ ...song, instruments: "A, B" })[1]).toContainEqual({ label: "Instruments", value: "A, B" });
  });
});

describe("computeStats", () => {
  const rec = (score: number, done = true): DayRecord => ({ guesses: [], done, score });

  it("tracks played, average, best and streak", () => {
    const h = { 1: rec(10), 2: rec(12), 3: rec(6), 5: rec(15), 6: rec(9), 7: rec(0, false) };
    expect(computeStats(h, 6)).toEqual({ played: 5, average: 52 / 5, streak: 2, best: 15 });
    expect(computeStats(h, 7)).toMatchObject({ streak: 2 }); // today in progress
    expect(computeStats(h, 8)).toMatchObject({ streak: 0 }); // missed a day
  });

  it("ignores archive plays, so they can't patch a broken streak", () => {
    const h = { 1: rec(10), 2: { ...rec(15), archive: true }, 3: rec(6) };
    expect(computeStats(h, 3)).toEqual({ played: 2, average: 8, streak: 1, best: 10 });
  });
});
