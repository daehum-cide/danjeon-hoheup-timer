"use strict";

/* 소개 페이지의 소리 듣기. 소리는 app.js의 playClick, getTempleBellBuffer와 같은 방식으로 합성한다.
 * 앱의 소리를 바꾸면 이 파일의 값도 함께 바꾼다. */

const BREATHS = [2, 3, 4]; // 들려줄 호흡 초수. 호흡마다 한 번씩
const BELL_GAINS = { step: 0.45, target: 0.72, end: 1.2 };
const LEAD_SECONDS = 0.15;
const END_BELL_SECONDS = 9;

const score = document.getElementById("score");
const playBtn = document.getElementById("playBtn");
const statusEl = document.getElementById("listenStatus");
const idleStatus = statusEl.textContent;

let audioCtx = null;
let run = null; // 재생 중인 듣기: { master, startTime, frame }

/* ── 악보: 한 줄이 호흡 한 번 ── */
const events = []; // { at(초), type, el }
let totalSeconds = 0;

BREATHS.forEach((n, index) => {
  const row = document.createElement("div");
  row.className = "score-row";
  const label = document.createElement("b");
  label.textContent = `${n}초`;
  const line = document.createElement("div");
  line.className = "score-line";
  line.style.setProperty("--beats", n * 2);

  for (let i = 0; i < n * 2; i++) {
    const beat = document.createElement("span");
    beat.className = i < n ? "beat" : "beat beat-tok";
    if (i === 0 && index > 0) {
      const bell = addBell(beat, "bell");
      events.push({ at: totalSeconds, type: index === BREATHS.length - 1 ? "target" : "step", el: bell });
    }
    line.append(beat);
    events.push({ at: totalSeconds + i, type: i < n ? "tick" : "tok", el: beat });
    if (index === BREATHS.length - 1 && i === n * 2 - 1) {
      events.push({ at: totalSeconds + n * 2, type: "end", el: addBell(beat, "bell bell-end") });
    }
  }
  totalSeconds += n * 2;
  row.append(label, line);
  score.append(row);
});

function addBell(parent, className) {
  const bell = document.createElement("i");
  bell.className = className;
  parent.append(bell);
  return bell;
}

/* ── 소리 ── */
function getContext() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();
  return audioCtx;
}

function playClick(output, time, isInhale) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = isInhale ? "sine" : "triangle";
  osc.frequency.value = isInhale ? 880 : 440;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(isInhale ? 0.6 : 0.85, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
  osc.connect(gain).connect(output);
  osc.start(time);
  osc.stop(time + 0.12);
}

function playBell(output, time, type) {
  const source = audioCtx.createBufferSource();
  const gain = audioCtx.createGain();
  source.buffer = getBellBuffer(type === "end" ? END_BELL_SECONDS : 2.5);
  gain.gain.value = BELL_GAINS[type];
  source.connect(gain).connect(output);
  source.start(time);
}

const bellBuffers = {};

function getBellBuffer(seconds) {
  if (bellBuffers[seconds]) return bellBuffers[seconds];
  const sr = audioCtx.sampleRate;
  const length = Math.floor(sr * seconds);
  const buffer = audioCtx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  const partials = [
    [110, 0.8, 0.375, 0.9],
    [289, 1, 0.3, 1.3],
    [437, 0.35, 0.175, 1.7],
    [610, 0.16, 0.1, 0],
    [905, 0.06, 0.045, 0],
  ];
  partials.forEach(([freq, level, decay, beat]) => {
    const w1 = 2 * Math.PI * freq;
    const w2 = 2 * Math.PI * (freq + beat);
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      data[i] += level * Math.exp(-t / (decay * seconds)) * (0.65 * Math.sin(w1 * t) + 0.35 * Math.sin(w2 * t));
    }
  });
  let low = 0;
  const lowpass = 1 - Math.exp((-2 * Math.PI * 350) / sr);
  for (let i = 0; i < sr * 0.15; i++) {
    low += lowpass * (Math.random() * 2 - 1 - low);
    data[i] += 1.2 * low * Math.exp(-i / sr / 0.03);
  }
  let peak = 0;
  for (let i = 0; i < length; i++) {
    data[i] *= (1 - Math.exp(-i / sr / 0.005)) * Math.min(1, (length - i) / sr);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < length; i++) data[i] /= peak;
  bellBuffers[seconds] = buffer;
  return buffer;
}

/* ── 듣기 시작과 멈춤 ── */
function start() {
  const ctx = getContext();
  getBellBuffer(2.5);
  getBellBuffer(END_BELL_SECONDS); // 합성하는 동안 첫 박자가 밀리지 않도록 먼저 만들어 둔다
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const startTime = ctx.currentTime + LEAD_SECONDS;
  events.forEach(({ at, type }) => {
    if (type === "tick" || type === "tok") playClick(master, startTime + at, type === "tick");
    else playBell(master, startTime + at, type);
  });
  run = { master, startTime, frame: 0 };
  score.classList.add("playing");
  playBtn.textContent = "멈추기";
  draw();
}

function stop() {
  if (!run) return;
  cancelAnimationFrame(run.frame);
  run.master.disconnect();
  run = null;
  score.classList.remove("playing");
  events.forEach(({ el }) => el.classList.remove("done", "now"));
  playBtn.textContent = "다시 듣기";
  statusEl.textContent = idleStatus;
}

function draw() {
  const elapsed = audioCtx.currentTime - run.startTime;
  if (elapsed > totalSeconds + END_BELL_SECONDS) {
    stop();
    return;
  }
  let phase = "";
  events.forEach(({ at, type, el }) => {
    const done = elapsed >= at;
    const isBeat = type === "tick" || type === "tok";
    const now = isBeat && done && elapsed < at + 1;
    el.classList.toggle("done", done);
    if (isBeat) el.classList.toggle("now", now);
    if (now) phase = type === "tick" ? "숨을 들이 쉽니다." : "숨을 내쉽니다.";
  });
  if (elapsed >= totalSeconds) phase = "수련을 마쳤습니다. 긴 범종이 울립니다.";
  if (phase && statusEl.textContent !== phase) statusEl.textContent = phase;
  run.frame = requestAnimationFrame(draw);
}

playBtn.addEventListener("click", () => (run ? stop() : start()));

document.querySelectorAll("[data-sound]").forEach((button) => {
  button.addEventListener("click", () => {
    stop();
    const ctx = getContext();
    const time = ctx.currentTime + 0.05;
    if (button.dataset.sound === "bell") playBell(ctx.destination, time, "target");
    else playClick(ctx.destination, time, button.dataset.sound === "tick");
  });
});
