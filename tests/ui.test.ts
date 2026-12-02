// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import catalogData from "../src/data/catalog.json";
import { dateForDay, getPuzzle, type Song } from "../src/game";

const html = readFileSync(resolve(__dirname, "../index.html"), "utf8");
const body = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>")).replace(/<script[\s\S]*?<\/script>/, "");
const puzzle = getPuzzle(3, catalogData as Song[]);

async function boot() {
  document.body.innerHTML = body;
  vi.resetModules();
  await import("../src/main");
}

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const options = () => [...document.querySelectorAll<HTMLButtonElement>(".option")];
const pick = (title: string) => options().find((b) => b.querySelector(".label")!.textContent === title)!.click();
const wrongTitles = (r: number) =>
  puzzle.rounds[r].options.filter((s) => s !== puzzle.rounds[r].answer).map((s) => s.title);
const pills = () => [...document.querySelectorAll(".pill")].map((p) => p.className.replace("pill", "").trim());

describe("5-round game UI", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(dateForDay(3).setHours(12))); // puzzle #3
    localStorage.clear();
    history.replaceState(null, "", "/");
  });

  it("plays a full day, persists progress, and scores correctly", async () => {
    await boot();
    expect($("#puzzle-label").textContent).toBe("Daily puzzle #3");
    expect($("#round-label").textContent).toBe("Round 1 of 5 · 3 guesses left");
    expect(options()).toHaveLength(10);

    // Round 1: three wrong guesses -> miss (0), unlocking clues along the way
    // Each option shows its own details; count how many detail lines every option has.
    const clueLines = () => options().map((b) => b.querySelectorAll(".clue").length);
    const optionText = (song: Song) => options().find((b) => b.querySelector(".label")!.textContent === song.title)!.textContent!;
    expect(clueLines()).toEqual(Array(10).fill(0));
    const w = wrongTitles(0);
    pick(w[0]);
    expect($("#round-label").textContent).toBe("Round 1 of 5 · 2 guesses left");
    expect(clueLines()).toEqual(Array(10).fill(1));
    for (const song of puzzle.rounds[0].options) expect(optionText(song)).toContain(song.genre);
    expect($("#clue-hint").textContent).toContain("Another miss");
    expect(document.querySelectorAll(".clue-full")).toHaveLength(0); // instruments not in the page yet
    pick(w[1]);
    expect(clueLines()).toEqual(Array(10).fill(3)); // genre·tempo·year, feel, instruments
    const optionBtn = (song: Song) => options().find((b) => b.querySelector(".label")!.textContent === song.title)!;
    for (const song of puzzle.rounds[0].options) {
      const btn = optionBtn(song);
      expect(btn.textContent).toContain(song.feel); // every feel, untruncated
      const items = song.instruments.split(",").map((s) => s.trim());
      if (items.length > 3) {
        // shortened list plus the complete one that hover/focus reveals
        expect(btn.querySelector(".clue-short")!.textContent).toBe(`${items.slice(0, 3).join(", ")} +${items.length - 3}`);
        expect(btn.querySelector(".clue-full")!.textContent).toBe(items.join(", "));
      } else {
        expect(btn.querySelector(".clue-full")).toBeNull();
        expect(btn.textContent).toContain(items.join(", "));
      }
    }
    pick(w[2]);
    expect($("#round-reveal").hidden).toBe(false);
    expect($("#answer-title").textContent).toBe(puzzle.rounds[0].answer.title);
    expect($("#verdict").textContent).toContain("Out of guesses");
    $("#next-round").click();

    // Round 2: first try (+3), clues reset for the new round
    expect($("#round-label").textContent).toBe("Round 2 of 5 · 3 guesses left");
    expect(clueLines()).toEqual(Array(10).fill(0));
    pick(puzzle.rounds[1].answer.title);
    expect($("#verdict").textContent).toContain("+3");
    expect(clueLines()).toEqual(Array(10).fill(3)); // round over: everything revealed
    $("#next-round").click();

    // Round 3: one wrong guess, then reload mid-round — progress must survive
    pick(wrongTitles(2)[0]);
    await boot();
    expect($("#round-label").textContent).toBe("Round 3 of 5 · 2 guesses left");
    expect(options().filter((b) => b.classList.contains("wrong"))).toHaveLength(1);
    expect(clueLines()).toEqual(Array(10).fill(1)); // clues survive reload
    pick(puzzle.rounds[2].answer.title); // +2
    $("#next-round").click();

    // Round 4: third try (+1); Round 5: first try (+3)
    pick(wrongTitles(3)[0]);
    pick(wrongTitles(3)[1]);
    pick(puzzle.rounds[3].answer.title);
    $("#next-round").click();
    pick(puzzle.rounds[4].answer.title);
    expect($("#next-round").textContent).toBe("See results");
    $("#next-round").click();

    expect($("#summary").hidden).toBe(false);
    expect($("#game").hidden).toBe(true);
    expect($("#score").textContent).toBe("9 / 15");
    expect(pills()).toEqual(["miss", "hit-3", "hit-2", "hit-1", "hit-3"]);
    expect($("#recap").textContent).toContain("🟥");
    expect($("#stats").textContent).toContain("1Played");

    // Reloading a finished day goes straight to the summary.
    await boot();
    expect($("#summary").hidden).toBe(false);
    expect($("#score").textContent).toBe("9 / 15");
  });
});

describe("archive", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(dateForDay(3).setHours(12))); // today is puzzle #3
    localStorage.clear();
  });

  const visit = async (search: string) => {
    history.replaceState(null, "", `/${search}`);
    await boot();
  };
  const archiveRows = () => [...document.querySelectorAll<HTMLAnchorElement>(".archive-item")];

  it("lists past puzzles, plays one without touching stats, and blocks future days", async () => {
    await visit("?archive");
    expect($("#game").hidden).toBe(true);
    expect(archiveRows().map((a) => a.querySelector(".archive-title")!.textContent)).toEqual([
      "#3 · Today",
      "#2",
      "#1",
    ]);
    expect(archiveRows()[1].getAttribute("href")).toBe("?day=2");
    expect(archiveRows()[1].textContent).toContain("Not played");

    // Play puzzle #2 from the archive, getting every round right first time.
    await visit("?day=2");
    expect($("#puzzle-label").textContent).toMatch(/^Archive puzzle #2 · /);
    const p2 = getPuzzle(2, catalogData as Song[]);
    for (let r = 0; r < 5; r++) {
      pick(p2.rounds[r].answer.title);
      $("#next-round").click();
    }
    expect($("#score").textContent).toBe("15 / 15");
    expect($("#stats").hidden).toBe(true);
    expect($("#next").textContent).toContain("don't count");

    // The archive shows the result; today's stats are untouched.
    await visit("?archive");
    expect(archiveRows()[1].textContent).toContain("🟩🟩🟩🟩🟩 15/15");
    await visit("");
    pick(puzzle.rounds[0].answer.title); // start today: in progress
    await visit("?archive");
    expect(archiveRows()[0].textContent).toContain("In progress");
    const { getStats } = await import("../src/storage");
    expect(getStats(3)).toMatchObject({ played: 0, best: 0 });

    // Future puzzles fall back to today.
    await visit("?day=9");
    expect($("#puzzle-label").textContent).toBe("Daily puzzle #3");
  });
});
