"use strict";

/* 9-2장: 수련 자동 기록 — 실제로 수련한 내용을 계산하고 기기에 보관한다.
 * 서버로 올리는 일은 practice-sync.js가 맡는다. */

const PRACTICE_ACTIVE_KEY = "danjeon-active-practice"; // 진행 중인 수련(앱이 갑자기 닫혀도 남도록)
const PRACTICE_QUEUE_KEY = "danjeon-practice-queue"; // 아직 서버에 올리지 못한 기록
const PRACTICE_MEMBER_KEY = "danjeon-member-id"; // 이 기기에 로그인한 회원. practice-sync.js가 적는다
const PRACTICE_MIN_SECONDS = 60; // 이보다 짧게 하고 멈춘 수련은 기록하지 않는다
const PRACTICE_SAVE_INTERVAL_MS = 5000;
const PRACTICE_STALE_MS = 20000; // 이 시간 동안 갱신되지 않은 수련은 중단된 것으로 본다

/* 5-3: 어떤 호흡이 시작되는 시점(경과 ms)의 호흡 초수 */
function breathSecondsAt(settings, elapsedMs) {
  const stepCount = settings.breathTarget - settings.breathStart;
  if (stepCount <= 0) return settings.breathStart;
  const stepLengthMs = (settings.riseMinutes * 60 * 1000) / stepCount;
  return Math.min(settings.breathTarget, settings.breathStart + Math.floor(elapsedMs / stepLengthMs));
}

/* segments: 일시정지로 나뉜 구간 [[시작 ms, 끝 ms], ...]. 재개할 때마다 새 들숨부터 시작한다(5-4).
 * 도달 초수는 들숨과 날숨을 끝까지 마친 호흡만 인정한다. */
function summarizePractice(settings, segments) {
  const msByBreath = new Map();
  let actualMs = 0;
  let breathCount = 0;
  let reached = 0;

  segments.forEach(([startMs, endMs]) => {
    let t = startMs;
    while (t < endMs) {
      const n = breathSecondsAt(settings, t);
      const breathEnd = t + n * 2 * 1000;
      const spent = Math.min(breathEnd, endMs) - t;
      msByBreath.set(n, (msByBreath.get(n) || 0) + spent);
      actualMs += spent;
      if (breathEnd <= endMs) {
        breathCount += 1;
        reached = Math.max(reached, n);
      }
      t = breathEnd;
    }
  });

  if (reached === 0) reached = settings.breathStart;
  return {
    actual_seconds: Math.round(actualMs / 1000),
    reached_seconds: reached,
    held_seconds: Math.round((msByBreath.get(reached) || 0) / 1000),
    breath_count: breathCount,
  };
}

/* crypto.randomUUID가 없는 오래된 브라우저에서도 타이머가 멈추지 않게 한다 */
function newPracticeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function readPracticeStore(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writePracticeStore(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("[기록] 기기에 저장하지 못했습니다.", error);
  }
}

const practiceRecorder = {
  active: null,

  start(settings) {
    const leftover = readPracticeStore(PRACTICE_ACTIVE_KEY, null);
    if (leftover) this.closeLeftover(leftover);
    this.active = {
      id: newPracticeId(),
      startedAt: Date.now(),
      settings: { ...settings },
      segments: [],
      segmentStartMs: 0,
      elapsedMs: 0,
      savedAt: 0,
    };
    this.save();
  },

  /* 수련 중에 계속 불린다. 5초마다 한 번만 저장한다. */
  progress(elapsedMs) {
    if (!this.active) return;
    this.active.elapsedMs = elapsedMs;
    if (Date.now() - this.active.savedAt >= PRACTICE_SAVE_INTERVAL_MS) this.save();
  },

  pause(elapsedMs) {
    if (!this.active) return;
    this.closeSegment(this.active, Math.max(0, elapsedMs));
    this.save();
  },

  /* 자동 종료(completed = true) 또는 "처음으로"(false) */
  end(elapsedMs, completed) {
    if (!this.active) return;
    const practice = this.active;
    this.active = null;
    this.closeSegment(practice, elapsedMs);
    writePracticeStore(PRACTICE_ACTIVE_KEY, null);
    this.enqueue(practice, completed);
  },

  save() {
    this.active.savedAt = Date.now();
    writePracticeStore(PRACTICE_ACTIVE_KEY, this.active);
  },

  closeSegment(practice, elapsedMs) {
    if (elapsedMs > practice.segmentStartMs) practice.segments.push([practice.segmentStartMs, elapsedMs]);
    practice.segmentStartMs = elapsedMs;
    practice.elapsedMs = elapsedMs;
  },

  closeLeftover(practice) {
    writePracticeStore(PRACTICE_ACTIVE_KEY, null);
    this.closeSegment(practice, practice.elapsedMs);
    this.enqueue(practice, false);
  },

  /* 앱이 수련 도중 닫혔다면 마지막으로 저장된 시점까지를 기록한다.
   * 다른 탭에서 진행 중인 수련일 수 있으므로, 갱신이 멈춘 것을 확인한 뒤에만 처리한다. */
  recover() {
    const seen = readPracticeStore(PRACTICE_ACTIVE_KEY, null);
    if (!seen) return;
    const wait = Math.max(0, PRACTICE_STALE_MS - (Date.now() - seen.savedAt));
    setTimeout(() => {
      const now = readPracticeStore(PRACTICE_ACTIVE_KEY, null);
      if (!this.active && now && now.id === seen.id && now.savedAt === seen.savedAt) this.closeLeftover(now);
    }, wait);
  },

  /* 로그인한 회원의 기록만 남긴다 */
  enqueue(practice, completed) {
    const owner = readPracticeStore(PRACTICE_MEMBER_KEY, null);
    const summary = summarizePractice(practice.settings, practice.segments);
    if (!owner || summary.actual_seconds < PRACTICE_MIN_SECONDS) return;

    const started = new Date(practice.startedAt);
    const pad = (n) => String(n).padStart(2, "0");
    const values = {
      practice_date: `${started.getFullYear()}-${pad(started.getMonth() + 1)}-${pad(started.getDate())}`,
      practice_time: `${pad(started.getHours())}:${pad(started.getMinutes())}`,
      breath_start: practice.settings.breathStart,
      breath_target: practice.settings.breathTarget,
      total_minutes: practice.settings.totalMinutes,
      ...summary,
      completed,
    };
    const queue = readPracticeStore(PRACTICE_QUEUE_KEY, []);
    queue.push({ kind: "record", id: practice.id, owner, values });
    writePracticeStore(PRACTICE_QUEUE_KEY, queue);
    window.dispatchEvent(new CustomEvent("danjeon:practice-recorded", { detail: { id: practice.id, values } }));
  },
};

/* 계산 부분은 Node에서도 검증할 수 있게 내보낸다(tests/practice-log.test.js) */
if (typeof module !== "undefined") module.exports = { breathSecondsAt, summarizePractice };
