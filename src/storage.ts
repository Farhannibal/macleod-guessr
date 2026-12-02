export interface DayRecord {
  guesses: string[][]; // per round, the file names guessed in order
  done: boolean; // all rounds finished
  score: number; // final score, valid once done
  archive?: boolean; // started from the archive, after its day: excluded from stats & streak
}

export interface Stats {
  played: number;
  average: number;
  streak: number;
  best: number;
}

// Bump when puzzles are rebuilt so old saved guesses aren't matched against different songs.
// v3: catalog limited to songs with full clue data (all puzzles regenerated).
const KEY = "macleod-guessr:v3";
type History = Record<string, DayRecord>;

function load(): History {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as History;
  } catch {
    return {};
  }
}

export function getRecord(day: number): DayRecord | undefined {
  return load()[day];
}

export function saveRecord(day: number, record: DayRecord): void {
  const history = load();
  history[day] = record;
  try {
    localStorage.setItem(KEY, JSON.stringify(history));
  } catch {
    /* private mode etc. — game still works for this session */
  }
}

export const getHistory = load;

/** Stats count only puzzles played on their own day; archive plays never affect them. */
export function computeStats(history: History, today: number): Stats {
  const counts = (r: DayRecord | undefined) => !!r?.done && !r.archive;
  const finished = Object.entries(history).filter(([, r]) => counts(r));
  const scores = finished.map(([, r]) => r.score);
  const total = scores.reduce((a, b) => a + b, 0);

  // Streak = consecutive days completed, counting back from today (or yesterday if today isn't done).
  let streak = 0;
  for (let d = counts(history[today]) ? today : today - 1; counts(history[d]); d--) streak++;

  return {
    played: finished.length,
    average: finished.length ? total / finished.length : 0,
    streak,
    best: scores.length ? Math.max(...scores) : 0,
  };
}

export const getStats = (today: number) => computeStats(load(), today);
