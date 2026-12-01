import "./style.css";
import catalogData from "./data/catalog.json";
import {
  CLIP_SECONDS,
  audioUrl,
  dayNumber,
  getPuzzle,
  msUntilNextDay,
  songPageUrl,
  type Song,
} from "./game";
import { getResult, getStats, saveResult, type Result } from "./storage";

const catalog = catalogData as Song[];
const day = dayNumber();
const puzzle = getPuzzle(day, catalog);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const playBtn = $<HTMLButtonElement>("play");
const progress = $("progress");
const clipStatus = $("clip-status");
const optionsEl = $<HTMLOListElement>("options");

$("puzzle-label").textContent = `Daily puzzle #${day}`;

// ---- Clip playback -------------------------------------------------------

const clip = new Audio();
clip.preload = "metadata";
clip.src = audioUrl(puzzle.answer);
let playing = false;
let frame = 0;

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
  const elapsed = clip.currentTime - puzzle.clipStart;
  progress.style.width = `${Math.min(100, Math.max(0, (elapsed / CLIP_SECONDS) * 100))}%`;
  if (elapsed >= CLIP_SECONDS || clip.ended) return stopClip();
  frame = requestAnimationFrame(tick);
}

async function playClip() {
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
    clip.currentTime = puzzle.clipStart;
    await clip.play();
    clipStatus.textContent = "Listening…";
    frame = requestAnimationFrame(tick);
  } catch {
    stopClip();
    clipStatus.textContent = "Couldn't load the audio. Check your connection and try again.";
    return;
  }
}

clip.addEventListener("pause", () => {
  if (playing && clip.currentTime - puzzle.clipStart < CLIP_SECONDS) stopClip();
  if (!getResult(day)) clipStatus.textContent = "Play again, or make your guess below.";
});

playBtn.addEventListener("click", () => (playing ? stopClip() : playClip()));

// ---- Options & guessing --------------------------------------------------

const buttons = puzzle.options.map((song, i) => {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "option";
  btn.innerHTML = `<span class="num">${i + 1}</span><span class="label"></span>`;
  btn.querySelector(".label")!.textContent = song.title;
  btn.addEventListener("click", () => guess(song));
  li.append(btn);
  optionsEl.append(li);
  return { song, btn };
});

function guess(song: Song) {
  if (getResult(day)) return;
  const result: Result = { guess: song.file, correct: song.file === puzzle.answer.file };
  saveResult(day, result);
  reveal(result);
}

// Number keys 1-9 and 0 (for option 10) pick an answer; space toggles the clip.
document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLButtonElement && e.key === " ") return; // native button press
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === " " && !(e.target instanceof HTMLAudioElement)) {
    e.preventDefault();
    if (getResult(day)) return;
    return playing ? stopClip() : void playClip();
  }
  const n = e.key === "0" ? 10 : Number(e.key);
  if (n >= 1 && n <= buttons.length) guess(buttons[n - 1].song);
});

// ---- Reveal --------------------------------------------------------------

function reveal(result: Result) {
  stopClip();
  const { answer } = puzzle;

  for (const { song, btn } of buttons) {
    btn.disabled = true;
    if (song.file === answer.file) btn.classList.add("correct");
    else if (song.file === result.guess) btn.classList.add("wrong");
  }

  playBtn.disabled = true;
  clipStatus.textContent = "Listen to the full track below.";

  $("verdict").textContent = result.correct ? "Nailed it!" : "Not quite. Today's track was";
  $("verdict").className = `verdict ${result.correct ? "good" : "bad"}`;
  $("answer-title").textContent = answer.title;
  $("answer-meta").textContent = [answer.genre, answer.feel].filter(Boolean).join(" · ");

  const full = $<HTMLAudioElement>("full");
  full.src = audioUrl(answer);

  const credit = $("credit");
  credit.textContent = "";
  const link = document.createElement("a");
  link.href = songPageUrl(answer);
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = `"${answer.title}"`;
  credit.append(
    link,
    " Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License.",
  );

  const stats = getStats(day);
  const pct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  $("stats").innerHTML = [
    [stats.played, "Played"],
    [`${pct}%`, "Correct"],
    [stats.streak, "Streak"],
    [stats.maxStreak, "Best"],
  ]
    .map(([v, l]) => `<div><strong>${v}</strong><span>${l}</span></div>`)
    .join("");

  $("share").onclick = () => share(result, stats.streak);
  $("reveal").hidden = false;
  startCountdown();
}

async function share(result: Result, streak: number) {
  const lines = [
    `macleod-guessr #${day} 🎵`,
    result.correct ? `✅ Got it!${streak > 1 ? ` 🔥${streak}` : ""}` : "❌ Stumped today",
    location.origin + location.pathname,
  ];
  const text = lines.join("\n");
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
    next.textContent = `Next track in ${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  update();
  setInterval(update, 1000);
}

const previous = getResult(day);
if (previous) reveal(previous);
