import "./style.css";
import catalogData from "./data/catalog.json";
import {
  CLIP_SECONDS,
  MAX_GUESSES,
  MAX_SCORE,
  ROUNDS,
  audioUrl,
  dateForDay,
  dayNumber,
  getPuzzle,
  resolveDay,
  msUntilNextDay,
  roundEmoji,
  roundStatus,
  clueTiers,
  cluesUnlocked,
  songPageUrl,
  type Song,
} from "./game";
import { getHistory, getRecord, getStats, saveRecord, type DayRecord } from "./storage";

const catalog = catalogData as Song[];
const params = new URLSearchParams(location.search);
const today = dayNumber();
const showArchive = params.has("archive");
const day = resolveDay(params.get("day"), today);
const isArchive = day !== today;
const puzzle = getPuzzle(day, catalog);

const record: DayRecord = getRecord(day) ?? {
  guesses: Array.from({ length: ROUNDS }, () => []),
  done: false,
  score: 0,
  ...(isArchive ? { archive: true } : {}),
};

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const playBtn = $<HTMLButtonElement>("play");
const progress = $("progress");
const clipStatus = $("clip-status");
const optionsEl = $<HTMLOListElement>("options");
const nextRoundBtn = $<HTMLButtonElement>("next-round");

$("puzzle-label").textContent = isArchive
  ? `Archive puzzle #${day} · ${dateFmt.format(dateForDay(day))}`
  : `Daily puzzle #${day}`;
$("nav-today").classList.toggle("active", !showArchive && !isArchive);
$("nav-archive").classList.toggle("active", showArchive || isArchive);

const statusOf = (r: number) => roundStatus(puzzle.rounds[r], record.guesses[r]);
const firstUnfinished = () => puzzle.rounds.findIndex((_, r) => !statusOf(r).done);

let current = 0;

// ---- Round indicator -----------------------------------------------------

function renderPills() {
  $("rounds").innerHTML = puzzle.rounds
    .map((_, r) => {
      const s = statusOf(r);
      const state = !s.done ? (r === current && !record.done ? "current" : "") : s.solved ? `hit-${s.points}` : "miss";
      return `<li class="pill ${state}" aria-label="Round ${r + 1}">${r + 1}</li>`;
    })
    .join("");
}

// ---- Clip playback -------------------------------------------------------

const clip = new Audio();
clip.preload = "metadata";
let playing = false;
let frame = 0;

const clipStart = () => puzzle.rounds[current].clipStart;

function setPlaying(on: boolean) {
  playing = on;
  $("icon-play").hidden = on;
  $("icon-stop").hidden = !on;
  playBtn.setAttribute("aria-label", on ? "Stop clip" : "Play clip");
  playBtn.classList.toggle("on", on);
}

function stopClip() {
  cancelAnimationFrame(frame);
  clip.pause();
  setPlaying(false);
  progress.style.width = "0%";
}

function tick() {
  const elapsed = clip.currentTime - clipStart();
  progress.style.width = `${Math.min(100, Math.max(0, (elapsed / CLIP_SECONDS) * 100))}%`;
  if (elapsed >= CLIP_SECONDS || clip.ended) return stopClip();
  frame = requestAnimationFrame(tick);
}

async function playClip() {
  if (statusOf(current).done) return;
  setPlaying(true);
  clipStatus.textContent = "Loading…";
  try {
    if (clip.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise<void>((ok, fail) => {
        clip.addEventListener("loadedmetadata", () => ok(), { once: true });
        clip.addEventListener("error", () => fail(new Error("load failed")), { once: true });
        clip.load();
      });
    }
    clip.currentTime = clipStart();
    await clip.play();
    clipStatus.textContent = "Listening…";
    frame = requestAnimationFrame(tick);
  } catch {
    stopClip();
    clipStatus.textContent = "Couldn't load the audio. Check your connection and try again.";
  }
}

clip.addEventListener("pause", () => {
  if (playing && clip.currentTime - clipStart() < CLIP_SECONDS) stopClip();
  if (!statusOf(current).done) clipStatus.textContent = "Play again, or make your guess below.";
});

playBtn.addEventListener("click", () => (playing ? stopClip() : void playClip()));

// ---- Rounds --------------------------------------------------------------

let buttons: { song: Song; btn: HTMLButtonElement }[] = [];

function updateRoundLabel() {
  const s = statusOf(current);
  const left = s.done ? "" : ` · ${s.guessesLeft} ${s.guessesLeft === 1 ? "guess" : "guesses"} left`;
  $("round-label").textContent = `Round ${current + 1} of ${ROUNDS}${left}`;
}

const CLUE_HINTS = [
  `${MAX_GUESSES} guesses: ${MAX_GUESSES} points for a first-try hit, down to 1 on your last. ` +
    "Each miss reveals more about every option.",
  "Genre, tempo and year revealed on every option. Another miss reveals feel and instruments.",
  "Feel and instruments revealed on every option. Last guess!",
];

/** Show the unlocked detail lines under every option's title. */
function renderClues(animate = false) {
  const round = puzzle.rounds[current];
  const unlocked = cluesUnlocked(round, record.guesses[current]);
  const done = statusOf(current).done;
  for (const { song, btn } of buttons) {
    // Tier 0 (genre · tempo · year) is short enough for one line; tier 1's feel and
    // instruments each get their own labelled line so the full feel list wraps cleanly.
    const lines = clueTiers(song)
      .slice(0, unlocked)
      .flatMap((tier, t) => {
        const make = (clues: typeof tier, labelled: boolean) => {
          const line = document.createElement("span");
          line.className = `clue t${t}${animate && t === unlocked - 1 ? " new" : ""}`;
          if (labelled) {
            const label = document.createElement("span");
            label.className = "clue-label";
            label.textContent = `${clues[0].label} `;
            line.append(label);
          }
          const [only] = clues;
          if (clues.length === 1 && only.full) {
            // Shortened list: "A, B, C +9" normally, the full list instantly on hover/focus (CSS).
            const short = document.createElement("span");
            short.className = "clue-short";
            const more = document.createElement("span");
            more.className = "clue-more";
            more.textContent = `+${only.more}`;
            short.append(`${only.value} `, more);
            const full = document.createElement("span");
            full.className = "clue-full";
            full.textContent = only.full;
            line.append(short, full);
          } else {
            line.append(clues.map((c) => c.value).join(" · "));
          }
          return line;
        };
        return t === 0 ? [make(tier, false)] : tier.map((c) => make([c], true));
      });
    btn.querySelector(".clues")!.replaceChildren(...lines);
  }
  $("clue-hint").textContent = done ? "" : CLUE_HINTS[unlocked];
}

function startRound(r: number) {
  stopClip();
  current = r;
  const round = puzzle.rounds[r];
  clip.src = audioUrl(round.answer);
  playBtn.disabled = false;
  clipStatus.textContent = `Which Kevin MacLeod track is this? Press play for a ${CLIP_SECONDS}-second clip, as often as you like.`;
  $("round-reveal").hidden = true;
  $("player").hidden = false;

  optionsEl.innerHTML = "";
  buttons = round.options.map((song, i) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option";
    btn.innerHTML = `<span class="num">${(i + 1) % 10}</span><span class="text"><span class="label"></span><span class="clues"></span></span>`;
    btn.querySelector(".label")!.textContent = song.title;
    btn.addEventListener("click", () => guess(song));
    if (record.guesses[r].includes(song.file)) markWrong(btn);
    li.append(btn);
    optionsEl.append(li);
    return { song, btn };
  });

  updateRoundLabel();
  renderClues();
  renderPills();
}

function markWrong(btn: HTMLButtonElement) {
  btn.disabled = true;
  btn.classList.add("wrong");
}

function guess(song: Song) {
  const guesses = record.guesses[current];
  if (statusOf(current).done || guesses.includes(song.file)) return;

  guesses.push(song.file);
  const s = statusOf(current);
  if (s.done && current === ROUNDS - 1) {
    record.done = true;
    record.score = puzzle.rounds.reduce((sum, _, r) => sum + statusOf(r).points, 0);
  }
  saveRecord(day, record);

  if (s.done) return finishRound();
  const btn = buttons.find((b) => b.song.file === song.file)!.btn;
  markWrong(btn);
  updateRoundLabel();
  renderClues(true);
  clipStatus.textContent = `Not that one. ${s.guessesLeft} ${s.guessesLeft === 1 ? "guess" : "guesses"} left.`;
}

function finishRound() {
  stopClip();
  const round = puzzle.rounds[current];
  const s = statusOf(current);

  for (const { song, btn } of buttons) {
    btn.disabled = true;
    if (song.file === round.answer.file) btn.classList.add("correct");
  }
  playBtn.disabled = true;
  clipStatus.textContent = "Listen to the full track below.";
  updateRoundLabel();
  renderClues();
  renderPills();

  const verdict = $("verdict");
  verdict.textContent = s.solved
    ? `${["Third time lucky!", "Got it on the second try!", "First try!"][s.points - 1]} +${s.points}`
    : "Out of guesses. The track was";
  verdict.className = `verdict ${s.solved ? "good" : "bad"}`;
  $("answer-title").textContent = round.answer.title;
  $<HTMLAudioElement>("full").src = audioUrl(round.answer);
  $("credit").replaceChildren(...credit(round.answer));

  nextRoundBtn.textContent = current < ROUNDS - 1 ? "Next round →" : "See results";
  $("player").hidden = true; // the result takes the player's slot, so nothing shifts below the fold
  $("round-reveal").hidden = false;
  nextRoundBtn.focus({ preventScroll: true });
}

nextRoundBtn.addEventListener("click", () => {
  $<HTMLAudioElement>("full").pause();
  const next = firstUnfinished();
  if (next === -1) showSummary();
  else startRound(next);
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function credit(song: Song): (Node | string)[] {
  const link = document.createElement("a");
  link.href = songPageUrl(song);
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = `"${song.title}"`;
  return [link, " Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License."];
}

// ---- Keyboard ------------------------------------------------------------
// 1-9 and 0 pick an option, space toggles the clip, Enter advances.

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || $("game").hidden) return;
  if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
  if (e.target instanceof HTMLAudioElement) return;
  if (e.key === " ") {
    e.preventDefault();
    return playing ? stopClip() : void playClip();
  }
  if (e.key === "Enter" && !$("round-reveal").hidden) return nextRoundBtn.click();
  const n = e.key === "0" ? 10 : Number(e.key);
  if (n >= 1 && n <= buttons.length) guess(buttons[n - 1].song);
});

// ---- Summary -------------------------------------------------------------

function showSummary() {
  stopClip();
  $("game").hidden = true;
  $("summary").hidden = false;
  renderPills();

  $("score").textContent = `${record.score} / ${MAX_SCORE}`;

  $("recap").replaceChildren(
    ...puzzle.rounds.map((round, r) => {
      const s = statusOf(r);
      const li = document.createElement("li");
      const head = document.createElement("div");
      head.className = "recap-head";
      head.textContent = `${roundEmoji(s)} ${round.answer.title}`;
      const pts = document.createElement("span");
      pts.className = "pts";
      pts.textContent = s.solved ? `+${s.points}` : "0";
      head.append(pts);
      const small = document.createElement("p");
      small.className = "credit";
      small.append(...credit(round.answer));
      li.append(head, small);
      return li;
    }),
  );

  const stats = getStats(today);
  $("stats").hidden = isArchive;
  $("stats").innerHTML = [
    [stats.played, "Played"],
    [stats.average.toFixed(1), "Avg score"],
    [stats.streak, "Streak"],
    [stats.best, "Best"],
  ]
    .map(([v, l]) => `<div><strong>${v}</strong><span>${l}</span></div>`)
    .join("");

  $("share").onclick = () => share(stats.streak);
  if (isArchive) {
    const next = $("next");
    next.textContent = "Archive games don't count towards your stats. ";
    const back = document.createElement("a");
    back.href = "?archive";
    back.textContent = "Back to the archive";
    next.append(back);
  } else startCountdown();
}

async function share(streak: number) {
  const grid = puzzle.rounds.map((_, r) => roundEmoji(statusOf(r))).join("");
  const base = location.origin + location.pathname;
  const head = isArchive
    ? `macleod-guessr #${day} (archive) 🎵 ${record.score}/${MAX_SCORE}`
    : `macleod-guessr #${day} 🎵 ${record.score}/${MAX_SCORE}${streak > 1 ? ` 🔥${streak}` : ""}`;
  const text = [head, grid, isArchive ? `${base}?day=${day}` : base].join("\n");
  const btn = $<HTMLButtonElement>("share");
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Share result"), 2000);
    }
  } catch {
    /* user cancelled share sheet */
  }
}

function startCountdown() {
  const next = $("next");
  const update = () => {
    const ms = msUntilNextDay();
    if (ms <= 1000) return location.reload();
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    next.textContent = `Next puzzle in ${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  update();
  setInterval(update, 1000);
}

// ---- Archive -------------------------------------------------------------

function renderArchive() {
  $("game").hidden = true;
  $("puzzle-label").textContent = "Archive";
  $("rules").textContent = "Play any past puzzle. Archive games don't count towards your stats or streak.";
  $("rules").hidden = false;
  $("rounds").hidden = true;
  $("archive").hidden = false;

  const history = getHistory();
  const items = [];
  for (let d = today; d >= 1; d--) {
    const rec = history[d];
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "archive-item";
    a.href = d === today ? "./" : `?day=${d}`;

    const title = document.createElement("span");
    title.className = "archive-title";
    title.textContent = `#${d}${d === today ? " · Today" : ""}`;
    const date = document.createElement("span");
    date.className = "archive-date";
    date.textContent = dateFmt.format(dateForDay(d));

    const result = document.createElement("span");
    result.className = "archive-result";
    if (rec?.done) {
      const p = getPuzzle(d, catalog);
      const grid = p.rounds.map((round, r) => roundEmoji(roundStatus(round, rec.guesses[r] ?? []))).join("");
      result.textContent = `${grid} ${rec.score}/${MAX_SCORE}`;
      a.classList.add("done");
    } else if (rec?.guesses.some((g) => g.length)) {
      result.textContent = "In progress";
      a.classList.add("started");
    } else {
      result.textContent = "Not played";
    }

    a.append(title, date, result);
    li.append(a);
    items.push(li);
  }
  $("archive-list").replaceChildren(...items);
}

// ---- Boot ----------------------------------------------------------------

if (showArchive) renderArchive();
else if (record.done) showSummary();
else startRound(Math.max(0, firstUnfinished()));
