import { describe, expect, it } from "vitest";
import catalogData from "../src/data/catalog.json";
import { CLIP_SECONDS, OPTION_COUNT, baseTitle, dayNumber, getPuzzle, type Song } from "../src/game";
import { computeStats } from "../src/storage";

const catalog = catalogData as Song[];

describe("dayNumber", () => {
  it("is #1 on launch day and counts local calendar days", () => {
    expect(dayNumber(new Date(2026, 11, 1, 0, 0, 1))).toBe(1);
    expect(dayNumber(new Date(2026, 11, 1, 23, 59))).toBe(1);
    expect(dayNumber(new Date(2026, 11, 2, 0, 0))).toBe(2);
    expect(dayNumber(new Date(2027, 11, 1))).toBe(366);
  });

  it("never goes below 1 before launch", () => {
    expect(dayNumber(new Date(2026, 0, 1))).toBe(1);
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
    expect(getPuzzle(42, catalog).answer).not.toEqual(getPuzzle(43, catalog).answer);
  });

  it("produces valid puzzles for several years of days", () => {
    for (let day = 1; day <= 2000; day++) {
      const p = getPuzzle(day, catalog);
      expect(p.options).toHaveLength(OPTION_COUNT);
      expect(p.options).toContain(p.answer);
      const bases = p.options.map((s) => baseTitle(s.title));
      expect(new Set(bases).size).toBe(OPTION_COUNT);
      expect(p.clipStart).toBeGreaterThanOrEqual(0);
      expect(p.clipStart + CLIP_SECONDS).toBeLessThanOrEqual(p.answer.seconds);
    }
  });

  it("does not repeat an answer until the catalog is exhausted", () => {
    const seen = new Set<string>();
    for (let day = 1; day <= catalog.length; day++) seen.add(getPuzzle(day, catalog).answer.file);
    expect(seen.size).toBe(catalog.length);
  });
});

describe("computeStats", () => {
  it("tracks streaks", () => {
    const h = {
      1: { guess: "a", correct: true },
      2: { guess: "a", correct: true },
      3: { guess: "a", correct: true },
      4: { guess: "b", correct: false },
      6: { guess: "a", correct: true },
      7: { guess: "a", correct: true },
    };
    expect(computeStats(h, 7)).toEqual({ played: 6, wins: 5, streak: 2, maxStreak: 3 });
    expect(computeStats(h, 8)).toMatchObject({ streak: 2 }); // today not played yet
    expect(computeStats(h, 9)).toMatchObject({ streak: 0 }); // missed a day
  });
});
