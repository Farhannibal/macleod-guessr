export interface Result {
  guess: string; // file name of the chosen song
  correct: boolean;
}

export interface Stats {
  played: number;
  wins: number;
  streak: number;
  maxStreak: number;
}

const KEY = "macleod-guessr:v1";
type History = Record<string, Result>;

function load(): History {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as History;
  } catch {
    return {};
  }
}

export function getResult(day: number): Result | undefined {
  return load()[day];
}

export function saveResult(day: number, result: Result): void {
  const history = load();
  history[day] = result;
  try {
    localStorage.setItem(KEY, JSON.stringify(history));
  } catch {
    /* private mode etc. — game still works for this session */
  }
}

export function computeStats(history: History, today: number): Stats {
  const days = Object.keys(history).map(Number);
  const wins = days.filter((d) => history[d].correct).length;

  let maxStreak = 0;
  let run = 0;
  for (const d of days.sort((a, b) => a - b)) {
    run = history[d].correct ? (history[d - 1]?.correct ? run + 1 : 1) : 0;
    maxStreak = Math.max(maxStreak, run);
  }

  // Current streak counts back from today (or yesterday, if today isn't played yet).
  let streak = 0;
  for (let d = history[today] ? today : today - 1; history[d]?.correct; d--) streak++;

  return { played: days.length, wins, streak, maxStreak };
}

export const getStats = (today: number) => computeStats(load(), today);
