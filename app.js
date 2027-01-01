"use strict";

/* 설정값 (대기 상태 기본값 — 2장: 마지막으로 고른 값은 이후 단계에서 localStorage로 저장) */
const settings = {
  breathStart: 3,
  breathTarget: 6,
  riseMinutes: 10,
  totalMinutes: 30,
};

/* 9장: 조식 일지 작성 화면이 현재 설정값을 읽어갈 수 있도록 전역에 노출한다(참조 공유 — settings가 바뀌면 함께 바뀐다) */
window.danjeonSettings = settings;

/* 각 설정 항목의 정의: 범위, 단위, 표시 형식, 선택 창 제목 */
const SETTING_DEFS = {
  breathStart: {
    title: "호흡 시작 초수를 선택하세요.",
    min: 2,
    max: 180,
    step: 1,
    format: (v) => `${v}초`,
  },
  breathTarget: {
    title: "최종 목표 초수를 선택하세요.",
    min: 2,
    max: 180,
    step: 1,
    format: (v) => `${v}초`,
    // 목표 초수는 호흡 초수 이상의 값만 보여준다 (6장)
    minFloor: () => settings.breathStart,
  },
  riseMinutes: {
    title: "높이기 시간을 선택해주세요.",
    min: 5,
    max: 600,
    step: 5,
    format: (v) => `${v}분`,
  },
  totalMinutes: {
    title: "수련 시간을 선택해주세요.",
    min: 5,
    max: 600,
    step: 5,
    format: (v) => `${v}분`,
    // 총 수련 시간은 높이기 시간 이상의 값만 보여준다 (6장)
    minFloor: () => settings.riseMinutes,
  },
};

const modalOverlay = document.getElementById("modalOverlay");
const modalTitle = document.getElementById("modalTitle");
const modalList = document.getElementById("modalList");
const toast = document.getElementById("toast");

let toastTimer = null;

function showToast(message, duration = 2200) {
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, duration);
}

function updateDisplay(key) {
  const def = SETTING_DEFS[key];
  const valueEl = document.getElementById(`val-${key}`);
  valueEl.textContent = def.format(settings[key]);
  if (key === "totalMinutes") {
    document.getElementById("status-time").textContent = formatHMS(settings.totalMinutes * 60);
  }
}

/* 이미지 위의 큰 남은 시간: 한 시간이 안 되면 "29:46", 넘으면 "1:29:46" */
function formatClock(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

function formatHMS(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(h)} : ${pad(m)} : ${pad(s)}`;
}

/* --- 7단계: 설정 저장 (2장) — 마지막으로 고른 값을 localStorage에 저장하고, 앱을 다시 열면 불러온다 --- */
const SETTINGS_STORAGE_KEY = "danjeon-hoheup-timer:settings";

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function loadSettings() {
  let raw;
  try {
    raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
  } catch (e) {
    return; // localStorage를 쓸 수 없는 환경(프라이빗 모드 등)에서는 기본값을 그대로 쓴다
  }
  if (!raw) return;

  let saved;
  try {
    saved = JSON.parse(raw);
  } catch (e) {
    return; // 저장된 값이 손상되어 있으면 기본값을 그대로 쓴다
  }

  Object.keys(SETTING_DEFS).forEach((key) => {
    const def = SETTING_DEFS[key];
    const value = saved[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      settings[key] = clamp(value, def.min, def.max);
    }
  });

  // 6장 입력값 검사: 저장된 조합이 더 이상 유효하지 않으면 조용히 맞춘다(토스트 없이)
  if (settings.breathTarget < settings.breathStart) settings.breathTarget = settings.breathStart;
  if (settings.totalMinutes < settings.riseMinutes) settings.totalMinutes = settings.riseMinutes;
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    // localStorage를 쓸 수 없는 환경에서는 조용히 무시한다
  }
}

/* 6장 입력값 검사: 목표 초수 ≥ 호흡 초수, 총 수련 시간 ≥ 높이기 시간 */
function enforceConstraints(changedKey) {
  if (changedKey === "breathStart" && settings.breathTarget < settings.breathStart) {
    settings.breathTarget = settings.breathStart;
    updateDisplay("breathTarget");
    showToast(`목표 초수를 ${settings.breathTarget}초로 함께 조정했습니다.`);
  }
  if (changedKey === "riseMinutes" && settings.totalMinutes < settings.riseMinutes) {
    settings.totalMinutes = settings.riseMinutes;
    updateDisplay("totalMinutes");
    showToast(`총 수련 시간을 ${settings.totalMinutes}분으로 함께 조정했습니다.`);
  }
}

function buildOptionList(key) {
  const def = SETTING_DEFS[key];
  const floor = def.minFloor ? Math.max(def.min, def.minFloor()) : def.min;
  const options = [];
  for (let v = floor; v <= def.max; v += def.step) {
    options.push(v);
  }
  return options;
}

function openSettingModal(key) {
  const def = SETTING_DEFS[key];
  const options = buildOptionList(key);

  modalTitle.textContent = def.title;
  modalList.innerHTML = "";

  let selectedItem = null;

  options.forEach((value) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "modal-item";
    btn.textContent = def.format(value);

    if (value === settings[key]) {
      btn.classList.add("selected");
      selectedItem = btn;
    }

    btn.addEventListener("click", () => {
      settings[key] = value;
      updateDisplay(key);
      enforceConstraints(key);
      saveSettings();
      closeModal();
    });

    li.appendChild(btn);
    modalList.appendChild(li);
  });

  modalOverlay.hidden = false;

  /* 현재 값 위치로 자동 스크롤 (4장) */
  if (selectedItem) {
    selectedItem.scrollIntoView({ block: "center" });
  }
}

function closeModal() {
  modalOverlay.hidden = true;
}

modalOverlay.addEventListener("click", (event) => {
  if (event.target === modalOverlay) closeModal();
});

document.querySelectorAll(".setting-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (state !== "idle") return; // 4장: 설정은 대기 상태에서만 변경 가능
    openSettingModal(btn.dataset.setting);
  });
});

/* 저장된 설정을 불러온 뒤 초기 표시값에 반영 */
loadSettings();
Object.keys(SETTING_DEFS).forEach(updateDisplay);

/* ========================================================================
 * 3단계: 상태 관리(대기 / 수련 중 / 일시정지)와 카운트다운
 * 4단계: 틱·톡 소리를 AudioContext.currentTime 기준으로 미리 예약 재생하고,
 *        일시정지 시 예약된 소리를 모두 취소한다.
 * 5단계: 호흡 길이를 1초씩 단계적으로 높이고, 올라갈 때마다 단계 범종 소리를 울린다.
 * 6단계: 총 수련 시간이 끝나면 종료 범종을 울린다.
 * 7단계: 화면 켜짐 유지와 설정 저장은 파일 맨 아래에 따로 둔다.
 * ==================================================================== */

const primaryBtn = document.querySelector(".btn-primary");
const secondaryBtn = document.querySelector(".btn-secondary");
const statusPausedEl = document.querySelector(".status-paused");
const settingsListEl = document.querySelector(".settings");
const heroOverlayEl = document.getElementById("heroOverlay");
const heroPhaseEl = document.getElementById("heroPhase");
const heroCountEl = document.getElementById("heroCount");
const heroTimeEl = document.getElementById("heroTime");
const breathBallEl = document.getElementById("breathBall");
const timeBarEl = document.getElementById("timeBar");
const timeBarFillEl = document.getElementById("timeBarFill");
const BREATH_BALL_MIN_SCALE = 0.82; // 날숨이 끝났을 때 호흡 원의 크기(들숨이 끝났을 때가 1)

let state = "idle"; // "idle" | "running" | "paused"
let totalSeconds = settings.totalMinutes * 60;
let elapsedBeforePauseMs = 0; // 일시정지 시점까지 누적된 경과 시간(ms). 일시정지 구간은 더해지지 않는다(5-3 마지막 줄)
let schedulerHandle = null;
let lastLoggedSecond = -1;

/* --- 오디오 --- */
let audioCtx = null;
let masterGain = null;
let scheduledNodes = []; // 일시정지 시 취소할 수 있도록 예약된 소리를 보관
const SCHEDULE_AHEAD_SECONDS = 5; // 미리 예약해 두는 범위. 휴대폰은 화면 처리가 1초 넘게 멈추기도 하는데, 그동안 예약이 늦은 틱·톡은 아예 울리지 않으므로 넉넉히 둔다
const START_LEAD_SECONDS = 0.1; // 시작 직후 첫 틱의 앞부분이 잘리지 않도록 두는 짧은 여유
const TICK_FREQ = 880; // 틱(들숨)과 톡(날숨)이 함께 쓰는 음
const TOK_DULLNESS = 0.75; // 톡(날숨)의 둔탁한 정도(0~1). 클수록 한 옥타브 아래 음이 많이 섞여 더 둔탁해진다
const TICK_PEAK_GAIN = 0.85;
const TOK_PEAK_GAIN = 1; // 톡의 크기. 틱과 비슷하게 들리도록 맞춘 값
const STEP_BELL_GAIN = 0.8; // 단계 범종 크기. 더 약하게/크게 하려면 이 값만 바꾼다
const TARGET_BELL_GAIN = 0.9; // 목표 초수에 도달했을 때의 범종 크기. 단계 범종보다 조금 크게
const END_BELL_GAIN = 1.2; // 종료 범종 크기. 모든 소리 중 가장 크게
const STEP_BELL_SECONDS = 2.5; // 단계 범종이 울리는 길이(초)
const END_BELL_SECONDS = 9; // 종료 범종이 울리는 길이(초)

/* 합성음이 마음에 들지 않을 때를 대비한 교체용 파일(8장). 있으면 이 파일을 대신 재생한다. */
let stepBellBuffer = null;
let endChimeBuffer = null;
let customAudioLoadStarted = false;

async function tryLoadAudioBuffer(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return await audioCtx.decodeAudioData(arrayBuffer);
  } catch (e) {
    return null; // 파일이 없거나 디코딩할 수 없으면 합성음을 그대로 쓴다
  }
}

function loadCustomAudioFiles() {
  if (customAudioLoadStarted) return;
  customAudioLoadStarted = true;
  tryLoadAudioBuffer("assets/step-bell.mp3").then((buf) => {
    stepBellBuffer = buf;
  });
  tryLoadAudioBuffer("assets/end-chime.mp3").then((buf) => {
    endChimeBuffer = buf;
  });
}

function ensureAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" }); // 반응 속도보다 끊기지 않는 재생을 우선한다
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.8;
    masterGain.connect(audioCtx.destination);
  }
  resumeAudioIfStopped();
  loadCustomAudioFiles();
  // 수련 중에 박자가 밀리지 않도록 범종 소리를 미리 합성해 둔다
  getTempleBellBuffer(STEP_BELL_SECONDS);
  getTempleBellBuffer(END_BELL_SECONDS);
  return audioCtx;
}

/* 전화나 다른 앱 때문에 멈춘 소리를 다시 잇는다. 아이폰은 이때 상태가 "suspended"가 아니라 "interrupted"가 된다. */
function resumeAudioIfStopped() {
  if (audioCtx.state === "running") return;
  audioCtx.resume().catch(() => {
    /* 아직 허용되지 않으면 다음에 화면으로 돌아오거나 버튼을 누를 때 다시 시도한다 */
  });
}

document.addEventListener("visibilitychange", () => {
  if (state === "running" && document.visibilityState === "visible") resumeAudioIfStopped();
});

/* 디코딩된 파일(AudioBuffer)을 예약 재생한다. 틱·범종과 같은 취소 체계(scheduledNodes)를 함께 쓴다. */
function playBufferAt(buffer, time, gainValue) {
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const gain = audioCtx.createGain();
  gain.gain.value = gainValue;
  src.connect(gain).connect(masterGain);
  src.start(time);

  const entry = { osc: src, gain, time };
  scheduledNodes.push(entry);
  src.onended = () => {
    scheduledNodes = scheduledNodes.filter((n) => n !== entry);
  };
  return entry;
}

/* 들숨/날숨 1초마다 나는 짧은 소리(5-2). 둘은 같은 음, 같은 음색이다.
 * 톡(날숨)은 틱과 같은 소리에 한 옥타브 아래 음을 섞고 앞을 살짝 둥글려 둔탁하게 만든다. */
function playClick(time, isInhale) {
  if (isInhale) {
    playTone(time, TICK_FREQ, TICK_PEAK_GAIN, 0.008);
  } else {
    playTone(time, TICK_FREQ, TOK_PEAK_GAIN * (1 - TOK_DULLNESS), 0.012);
    playTone(time, TICK_FREQ / 2, TOK_PEAK_GAIN * TOK_DULLNESS, 0.012);
  }
}

function playTone(time, freq, peakGain, attackSeconds) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peakGain, time + attackSeconds);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);

  osc.connect(gain).connect(masterGain);
  osc.start(time);
  osc.stop(time + 0.12);

  const entry = { osc, gain, time };
  scheduledNodes.push(entry);
  osc.onended = () => {
    scheduledNodes = scheduledNodes.filter((n) => n !== entry);
  };
}

/* 절의 범종 소리를 길이별로 한 번만 합성해 두고 재사용한다. 길수록 여운이 천천히 사라진다.
 * 나무 당목이 종을 치는 둔하고 부드러운 "데—" 소리 뒤로 낮은 울림이 은은하게 사라진다.
 * 각 배음을 진동수가 아주 조금 다른 두 음으로 만들어, 범종 특유의 "웅— 웅—" 하는 맥놀이를 낸다. */
const templeBellBuffers = {};

function getTempleBellBuffer(seconds) {
  if (templeBellBuffers[seconds]) return templeBellBuffers[seconds];
  const sr = audioCtx.sampleRate;
  const length = Math.floor(sr * seconds);
  const buffer = audioCtx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);

  // [주파수(Hz), 세기, 감쇠(전체 길이에 대한 비율), 맥놀이(Hz)] — 휴대폰 스피커는 낮은 음을 거의 못 내므로 437Hz와 610Hz 울림을 함께 살린다
  const partials = [
    [110, 0.6, 0.375, 0.9],
    [289, 1, 0.3, 1.3],
    [437, 0.6, 0.24, 1.7],
    [610, 0.3, 0.16, 0],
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

  // 당목이 닿는 순간의 둔한 타격음(낮은 잡음)
  let low = 0;
  const lowpass = 1 - Math.exp((-2 * Math.PI * 350) / sr);
  for (let i = 0; i < sr * 0.15; i++) {
    low += lowpass * (Math.random() * 2 - 1 - low);
    data[i] += 1.2 * low * Math.exp(-i / sr / 0.03);
  }

  let peak = 0;
  for (let i = 0; i < length; i++) {
    const attack = 1 - Math.exp(-i / sr / 0.005); // 앞을 둥글려 쇳소리가 나지 않게 한다
    const fadeOut = Math.min(1, (length - i) / sr); // 마지막 1초 동안 자연스럽게 사라지게 한다
    data[i] *= attack * fadeOut;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < length; i++) data[i] /= peak;
  templeBellBuffers[seconds] = buffer;
  return buffer;
}

/* 단계 범종: 호흡 초수가 올라갈 때 새 초수의 첫 틱과 같은 시점에 한 번 울린다(5-2).
 * 목표 초수에 도달한 순간(높이기 시간이 끝난 지점)에는 같은 소리를 조금 더 크게 울려 구분한다.
 * assets/step-bell.mp3가 있으면 합성음 대신 그 파일을 재생한다(8장). */
function playStepBell(time, reachedTarget) {
  const entry = playBufferAt(stepBellBuffer || getTempleBellBuffer(STEP_BELL_SECONDS), time, reachedTarget ? TARGET_BELL_GAIN : STEP_BELL_GAIN);
  entry.stopWhileRinging = true; // 여운이 길어 일시정지할 때 울리는 중이어도 멈춘다
}

/* 종료 범종: 총 수련 시간이 끝났을 때 한 번, 단계 범종과 같은 종을 더 길고 크게 울린다(5-2).
 * assets/end-chime.mp3가 있으면 합성음 대신 그 파일을 재생한다(8장). */
function playEndBell(time) {
  const entry = playBufferAt(endChimeBuffer || getTempleBellBuffer(END_BELL_SECONDS), time, END_BELL_GAIN);
  entry.stopWhileRinging = true; // 여운이 남았을 때 새 수련을 시작하면 멈춘다
}

/* 일시정지 시 아직 울리지 않은 예약 소리를 전부 취소하고, 울리는 중인 범종의 여운도 멈춘다(5-4) */
function cancelScheduledSounds() {
  const now = audioCtx ? audioCtx.currentTime : 0;
  scheduledNodes.forEach(({ osc, gain, time, stopWhileRinging }) => {
    if (time >= now) {
      try {
        osc.stop();
      } catch (e) {
        /* 이미 멈춘 노드는 무시 */
      }
    } else if (stopWhileRinging) {
      gain.gain.setTargetAtTime(0, now, 0.02); // 툭 끊기는 잡음이 없도록 아주 짧게 줄인다
      osc.stop(now + 0.15);
    }
  });
  scheduledNodes = [];
}

/* --- 가상 시계: 일시정지 구간을 뺀 "경과 시간" 을 오디오 클록에 맞춰 계산한다 --- */
let audioAnchorTime = 0; // 이 값을 기록한 시점의 audioCtx.currentTime
let elapsedAnchorMs = 0; // 위 시점의 가상 경과 시간(ms)

function virtualElapsedMs() {
  if (state !== "running" || !audioCtx) return elapsedBeforePauseMs;
  return elapsedAnchorMs + (audioCtx.currentTime - audioAnchorTime) * 1000;
}

function audioTimeFor(elapsedMs) {
  return audioAnchorTime + (elapsedMs - elapsedAnchorMs) / 1000;
}

/* --- 호흡 길이 높이기 (5-3) ---
 * 현재 초수 = min(목표 초수, 호흡 초수 + floor(그 호흡이 시작될 때까지의 경과 시간 ÷ 한 단계의 길이))
 * 목표 초수와 호흡 초수가 같으면(단계 수 0) 높이기 없이 호흡 초수로 고정한다.
 */
function computeBreathSeconds(elapsedAtBreathStartMs) {
  return breathSecondsAt(settings, elapsedAtBreathStartMs); // 자동 기록(practice-log.js)과 같은 계산을 쓴다
}

/* 호흡 구간 진행 상태: { breathStartElapsedMs, breathN, isFirstBreath } */
let audioCursor = { breathStartElapsedMs: 0, breathN: settings.breathStart, isFirstBreath: true };
let displayCursor = { breathStartElapsedMs: 0, breathN: settings.breathStart, isFirstBreath: true };
let nextSoundElapsedMs = 0; // 아직 예약하지 않은 다음 틱/톡 소리의 가상 경과 시간(ms)

/* cursor를 targetElapsedMs 시점까지 완료된 호흡만큼 전진시킨다.
 * 초수가 오르면 onStepUp(newN)을 호출해 단계 범종(5-2)을 알린다.
 * 단, 시작(재개) 직후 첫 호흡이 끝나며 오르는 경우는 초수만 올리고 범종 소리는 울리지 않는다.
 * 높이기 시간이 짧아 첫 호흡 만에 올라갈 때, 시작하자마자 전환 소리가 나는 것을 막기 위함이다. */
function advanceCursorTo(cursor, targetElapsedMs, onStepUp) {
  while (cursor.breathStartElapsedMs + cursor.breathN * 2 * 1000 <= targetElapsedMs) {
    const newStart = cursor.breathStartElapsedMs + cursor.breathN * 2 * 1000;
    const newN = computeBreathSeconds(newStart);
    const steppedUp = newN > cursor.breathN;
    const suppressBell = cursor.isFirstBreath;
    cursor.breathStartElapsedMs = newStart;
    cursor.breathN = newN;
    cursor.isFirstBreath = false;
    if (steppedUp && onStepUp && !suppressBell) onStepUp(newN);
  }
}

function schedulerTick() {
  if (!audioCtx) return;

  // 1) 오디오 클록 기준으로 룩어헤드 범위 안의 틱·톡·단계 범종을 미리 예약한다
  while (nextSoundElapsedMs < totalSeconds * 1000 && audioTimeFor(nextSoundElapsedMs) < audioCtx.currentTime + SCHEDULE_AHEAD_SECONDS) {
    advanceCursorTo(audioCursor, nextSoundElapsedMs, (newN) => {
      playStepBell(audioTimeFor(nextSoundElapsedMs), newN >= settings.breathTarget); // 새 초수의 첫 틱과 같은 시점(5-3)
    });
    const idxInBreath = Math.round((nextSoundElapsedMs - audioCursor.breathStartElapsedMs) / 1000);
    const isInhale = idxInBreath < audioCursor.breathN;
    playClick(audioTimeFor(nextSoundElapsedMs), isInhale);
    nextSoundElapsedMs += 1000;
  }

  // 2) 카운트다운/상태 표시/콘솔 로그 갱신 (실제 "지금" 시각 기준)
  // 시작 직후 첫 틱 전의 짧은 선행 구간에는 가상 경과 시간이 음수가 될 수 있어 0으로 고정한다.
  const virtualNowMs = Math.max(0, virtualElapsedMs());
  advanceCursorTo(displayCursor, virtualNowMs, (newN) => {
    console.log(`[단계] 호흡 길이가 ${newN}초로 늘었습니다 — ${newN >= settings.breathTarget ? "목표 도달 범종(크게)" : "단계 범종"}.`);
  });

  const elapsedSeconds = Math.floor(virtualNowMs / 1000);
  const remaining = Math.max(0, totalSeconds - elapsedSeconds);
  document.getElementById("status-time").textContent = formatHMS(remaining);

  const posSeconds = Math.floor((virtualNowMs - displayCursor.breathStartElapsedMs) / 1000);
  const isInhale = posSeconds < displayCursor.breathN;

  /* "들숨 …초"와 "날숨 …초"를 번갈아 보여주며, 초수는 그 단계 안에서 매초 카운트다운한다(3장).
   * 단계가 끝나면(카운트다운이 끝나면) 다음 단계의 현재 설정 초수로 다시 시작한다. */
  const phaseElapsed = isInhale ? posSeconds : posSeconds - displayCursor.breathN;
  const remainingInPhase = displayCursor.breathN - phaseElapsed;
  heroPhaseEl.textContent = isInhale ? "들숨" : "날숨";
  heroCountEl.textContent = `${remainingInPhase}초`;

  // 호흡 원은 들숨 동안 커지고 날숨 동안 작아진다
  const phaseMs = virtualNowMs - displayCursor.breathStartElapsedMs - (isInhale ? 0 : displayCursor.breathN * 1000);
  const phaseRatio = phaseMs / (displayCursor.breathN * 1000);
  const fullness = isInhale ? phaseRatio : 1 - phaseRatio;
  breathBallEl.style.transform = `scale(${BREATH_BALL_MIN_SCALE + (1 - BREATH_BALL_MIN_SCALE) * fullness})`;

  // 남은 시간과, 지나간 만큼 차오르는 타임바
  const progressPercent = Math.min(100, (virtualNowMs / (totalSeconds * 1000)) * 100);
  heroTimeEl.textContent = formatClock(remaining);
  timeBarFillEl.style.width = `${progressPercent}%`;
  timeBarEl.setAttribute("aria-valuenow", Math.floor(progressPercent));

  if (elapsedSeconds !== lastLoggedSecond) {
    lastLoggedSecond = elapsedSeconds;
    const phase = isInhale ? "들숨" : "날숨";
    const secInPhase = (posSeconds % displayCursor.breathN) + 1;
    console.log(`[진행] 남음 ${formatHMS(remaining)} · 호흡 ${displayCursor.breathN}초 · ${phase} ${secInPhase}/${displayCursor.breathN}`);
  }

  practiceRecorder.progress(virtualNowMs);

  if (remaining <= 0) {
    finishPractice();
  }
}

function applyStateUI() {
  heroOverlayEl.hidden = state === "idle"; // 대기 중에는 이미지만 보여준다(3장)
  if (state === "idle") {
    primaryBtn.textContent = "시작";
    secondaryBtn.hidden = true;
    statusPausedEl.hidden = true;
    settingsListEl.classList.remove("settings-disabled");
  } else if (state === "running") {
    primaryBtn.textContent = "일시정지";
    secondaryBtn.hidden = true;
    statusPausedEl.hidden = true;
    settingsListEl.classList.add("settings-disabled");
  } else if (state === "paused") {
    primaryBtn.textContent = "재개";
    secondaryBtn.hidden = false;
    statusPausedEl.hidden = false;
    settingsListEl.classList.add("settings-disabled");
  }
  syncWakeLock(); // 수련 중에만 화면 켜짐 유지(2장)
}

/* 새 호흡 구간을 지금 시점(가상 경과 ms)에서 다시 시작하도록 초기화한다 */
function beginBreathAt(elapsedMs) {
  const n = computeBreathSeconds(elapsedMs);
  audioCursor = { breathStartElapsedMs: elapsedMs, breathN: n, isFirstBreath: true };
  displayCursor = { breathStartElapsedMs: elapsedMs, breathN: n, isFirstBreath: true };
  nextSoundElapsedMs = elapsedMs;
}

function startPractice() {
  ensureAudioContext(); // 2장: 첫 소리는 사용자가 시작 버튼을 누른 뒤 생성/재개
  cancelScheduledSounds(); // 지난 수련의 종료 범종이 아직 울리고 있으면 멈춘다
  totalSeconds = settings.totalMinutes * 60;
  elapsedBeforePauseMs = 0;

  const now = audioCtx.currentTime;
  elapsedAnchorMs = 0;
  audioAnchorTime = now + START_LEAD_SECONDS; // 별도의 시작음 없이 들숨(틱)부터 진행한다(5-4)

  lastLoggedSecond = -1;
  beginBreathAt(0);
  practiceRecorder.start(settings);
  state = "running";
  applyStateUI();
  console.log("[상태] 시작 — 들숨(틱)부터 수련을 시작합니다.");
  clearInterval(schedulerHandle);
  schedulerHandle = setInterval(schedulerTick, 100);
  schedulerTick();
}

function pausePractice() {
  elapsedBeforePauseMs = virtualElapsedMs();
  state = "paused";
  practiceRecorder.pause(elapsedBeforePauseMs);
  clearInterval(schedulerHandle);
  cancelScheduledSounds();
  applyStateUI();
  console.log("[상태] 일시정지 — 소리와 카운트다운을 멈추고 예약된 소리를 취소합니다.");
}

function resumePractice() {
  ensureAudioContext();
  elapsedAnchorMs = elapsedBeforePauseMs;
  audioAnchorTime = audioCtx.currentTime;
  lastLoggedSecond = -1; // 재개 직후 바로 한 번 로그를 남기기 위해 초기화
  beginBreathAt(elapsedBeforePauseMs); // 호흡은 새 들숨부터 다시 시작(5-4)
  state = "running";
  applyStateUI();
  console.log("[상태] 재개 — 새 들숨부터 다시 시작합니다.");
  clearInterval(schedulerHandle);
  schedulerHandle = setInterval(schedulerTick, 100);
  schedulerTick();
}

function resetToIdle() {
  clearInterval(schedulerHandle);
  cancelScheduledSounds();
  state = "idle";
  practiceRecorder.end(elapsedBeforePauseMs, false);
  elapsedBeforePauseMs = 0;
  applyStateUI();
  document.getElementById("status-time").textContent = formatHMS(settings.totalMinutes * 60);
  console.log("[상태] 처음으로 — 대기 상태로 되돌립니다.");
}

function finishPractice() {
  clearInterval(schedulerHandle);
  cancelScheduledSounds(); // 호흡 도중이라도 틱·톡을 즉시 멈춘다(5-4)
  playEndBell(audioCtx.currentTime); // ...그리고 종료 범종을 울린다
  state = "idle";
  applyStateUI();
  document.getElementById("status-time").textContent = formatHMS(0);
  console.log("[상태] 자동 종료 — 수련을 마쳤습니다. (종료 범종)");
  showToast("수련을 마쳤습니다", 4000);
  practiceRecorder.end(totalSeconds * 1000, true); // 로그인한 회원이면 기록 화면이 열린다(9-2)
  setTimeout(() => {
    document.getElementById("status-time").textContent = formatHMS(settings.totalMinutes * 60);
  }, 1500);
}

primaryBtn.addEventListener("click", () => {
  if (state === "idle") startPractice();
  else if (state === "running") pausePractice();
  else if (state === "paused") resumePractice();
});

secondaryBtn.addEventListener("click", () => {
  if (state !== "paused") return;
  const confirmed = window.confirm("수련을 처음으로 되돌릴까요?");
  if (confirmed) resetToIdle();
});

/* ========================================================================
 * 7단계: 화면 켜짐 유지 (2장)
 * 수련 중(running)에만 화면이 꺼지지 않게 한다. 대기·일시정지·종료 상태에서는
 * 잠금을 풀어 기기의 화면 꺼짐·잠금 설정이 평소대로 작동하게 한다.
 * ==================================================================== */

let wakeLock = null;
let wakeLockPending = false;
let wakeLockUnsupportedNoticeShown = false;

function notifyWakeLockUnsupported() {
  if (wakeLockUnsupportedNoticeShown) return;
  wakeLockUnsupportedNoticeShown = true;
  showToast("이 브라우저는 화면 켜짐 유지를 지원하지 않아요. 휴대폰 화면 자동 꺼짐 시간을 늘려 주세요.", 6000);
}

function shouldHoldWakeLock() {
  return state === "running" && document.visibilityState === "visible";
}

/* 현재 상태에 맞춰 잠금을 얻거나 푼다. 상태가 바뀔 때마다 applyStateUI()에서 부른다. */
async function syncWakeLock() {
  if (!shouldHoldWakeLock()) {
    if (wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      lock.release().catch(() => {});
    }
    return;
  }
  if (wakeLock || wakeLockPending) return;
  if (!("wakeLock" in navigator)) {
    notifyWakeLockUnsupported();
    return;
  }

  wakeLockPending = true;
  try {
    const lock = await navigator.wakeLock.request("screen");
    console.log("[화면 켜짐 유지] 잠금을 획득했습니다.");
    lock.addEventListener("release", () => {
      console.log("[화면 켜짐 유지] 잠금이 풀렸습니다.");
      if (wakeLock === lock) wakeLock = null;
    });
    wakeLock = lock.released ? null : lock;
  } catch (e) {
    // 실패하면 사용자가 화면을 다음에 누를 때 다시 시도한다
    console.log("[화면 켜짐 유지] 요청 실패 — 화면을 누르면 다시 시도합니다.", e.message);
    bindWakeLockRetryOnNextTouch();
    return;
  } finally {
    wakeLockPending = false;
  }

  // 요청을 기다리는 사이에 일시정지하거나 화면을 전환했으면 지금 상태에 다시 맞춘다
  if (shouldHoldWakeLock() !== Boolean(wakeLock)) syncWakeLock();
}

let wakeLockRetryBound = false;
function bindWakeLockRetryOnNextTouch() {
  if (wakeLockRetryBound) return;
  wakeLockRetryBound = true;
  document.addEventListener(
    "pointerdown",
    () => {
      wakeLockRetryBound = false;
      syncWakeLock();
    },
    { once: true }
  );
}

/* 다른 앱에 갔다 돌아오면 잠금이 풀리므로, 수련 중이면 다시 보일 때 재요청한다 */
document.addEventListener("visibilitychange", syncWakeLock);

/* ========================================================================
 * 8단계: PWA (홈 화면 설치, 오프라인)
 * file://로 직접 열었을 때(서비스 워커를 쓸 수 없는 origin)는 조용히 건너뛴다.
 * ==================================================================== */

if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("sw.js")
      .then((registration) => {
        console.log("[PWA] 서비스 워커 등록 완료:", registration.scope);
      })
      .catch((e) => {
        console.log("[PWA] 서비스 워커 등록 실패:", e.message);
      });
  });
}

practiceRecorder.recover(); // 지난번에 앱이 수련 도중 닫혔다면 그때까지를 기록한다(9-2)
