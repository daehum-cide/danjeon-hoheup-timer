/* 9-2장: 수련 자동 기록을 Supabase에 올리고, 수련 직후 소감을 받는다.
 * 인터넷이 없으면 practice-log.js의 보관함에 남겨 두었다가 다음에 올린다. */
import { supabase } from "./supabase-client.js";

export const MIND_OPTIONS = ["산란함", "무거움", "보통", "차분함", "맑음"];
const BODY_OPTIONS = ["아랫배가 따뜻함", "손발이 따뜻함", "어깨가 뭉침", "다리가 저림", "졸림", "느낌 없음"];

let session = null;
let flushing = null;
const savedListeners = new Set();

/* 기록이나 소감이 서버에 저장될 때마다 불린다(대시보드 갱신용) */
export function onPracticeSaved(listener) {
  savedListeners.add(listener);
}

/* ---------- 로그인한 회원 ---------- */
supabase.auth.onAuthStateChange((event, nextSession) => {
  session = nextSession;
  if (nextSession) {
    writePracticeStore(PRACTICE_MEMBER_KEY, nextSession.user.id);
    setTimeout(flushPracticeQueue, 0); // 이 콜백 안에서 바로 Supabase를 부르면 멈출 수 있다
  } else if (event === "SIGNED_OUT") {
    writePracticeStore(PRACTICE_MEMBER_KEY, null); // 인터넷이 끊겨 세션을 못 읽은 경우에는 지우지 않는다
  }
});

/* ---------- 보관함 올리기 ---------- */
const readQueue = () => readPracticeStore(PRACTICE_QUEUE_KEY, []);
const isPending = (id) => readQueue().some((item) => item.id === id);

async function send(item) {
  if (item.kind === "record") {
    /* 같은 기록을 두 번 올려도 한 행만 남도록 id를 기기에서 정한다 */
    const { error } = await supabase.from("journal_entries").upsert({ id: item.id, user_id: item.owner, ...item.values });
    return error;
  }
  const { data, error } = await supabase.from("journal_entries").update(item.values).eq("id", item.id).select("id");
  return error || (data.length === 0 ? new Error("소감을 붙일 기록을 찾지 못했습니다.") : null);
}

export function flushPracticeQueue() {
  if (!flushing) {
    flushing = runFlush().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function runFlush() {
  if (!session) return;
  const owner = session.user.id;
  const tried = new Set();
  const failed = new Set(); // 기록이 못 올라갔으면 그 기록의 소감도 다음으로 미룬다
  let saved = false;

  for (;;) {
    const item = readQueue().find((q) => q.owner === owner && !tried.has(JSON.stringify(q)) && !failed.has(q.id));
    if (!item) break;
    const key = JSON.stringify(item);
    tried.add(key);
    const error = await send(item).catch((e) => e);
    if (error) {
      console.warn("[기록] 아직 올리지 못했습니다. 다음에 다시 시도합니다.", error.message);
      failed.add(item.id);
      continue;
    }
    writePracticeStore(PRACTICE_QUEUE_KEY, readQueue().filter((q) => JSON.stringify(q) !== key));
    saved = true;
  }
  if (saved) savedListeners.forEach((listener) => listener());
}

window.addEventListener("online", flushPracticeQueue);

/* ---------- 수련 직후 기록 / 소감 고치기 ---------- */
const overlay = document.getElementById("practiceModalOverlay");
const titleEl = document.getElementById("practiceModalTitle");
const statusEl = document.getElementById("practiceStatus");
const factsEl = document.getElementById("practiceFacts");
const form = document.getElementById("practiceForm");
const memoInput = document.getElementById("practiceMemo");
const messageEl = document.getElementById("practiceMessage");

let current = null; // { id, owner, notes }

export function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts = [];
  if (h) parts.push(`${h}시간`);
  if (m) parts.push(`${m}분`);
  if (!h && s) parts.push(`${s}초`);
  return parts.join(" ") || "0초";
}

function renderFacts(entry) {
  const facts = [
    ["수련한 시간", formatDuration(entry.actual_seconds)],
    ["도달한 호흡", `${entry.reached_seconds}초`],
    [`${entry.reached_seconds}초를 유지한 시간`, formatDuration(entry.held_seconds)],
    ["호흡 횟수", `${entry.breath_count}번`],
    ["완주", entry.completed ? `${entry.total_minutes}분 모두 마침` : `${entry.total_minutes}분 가운데 멈춤`],
  ];
  factsEl.replaceChildren(
    ...facts.map(([label, value]) => {
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    })
  );
}

/* 버튼 묶음 하나. multiple이면 여러 개를, 아니면 하나만 고른다. 다시 누르면 취소된다. */
function renderChoices(name, options, multiple) {
  const box = form.querySelector(`[data-choices="${name}"]`);
  const isOn = (option) => (multiple ? (current.notes[name] || []).includes(option) : current.notes[name] === option);
  box.replaceChildren(
    ...options.map((option) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.textContent = option;
      btn.setAttribute("aria-pressed", String(isOn(option)));
      btn.addEventListener("click", () => {
        if (multiple) {
          const list = current.notes[name] || [];
          const next = isOn(option) ? list.filter((o) => o !== option) : [...list, option];
          current.notes[name] = next.length ? next : null;
        } else {
          current.notes[name] = isOn(option) ? null : option;
        }
        [...box.children].forEach((child, i) => child.setAttribute("aria-pressed", String(isOn(options[i]))));
      });
      return btn;
    })
  );
}

function updateStatus() {
  if (!current || !current.isNew) return;
  statusEl.textContent = isPending(current.id)
    ? "이 기기에 기록했습니다. 연결되면 일지에 올립니다."
    : "오늘 수련을 일지에 기록했습니다.";
}

/* entry: 방금 끝난 수련의 기록이거나 일지 목록의 한 행 */
export function openPracticeNotes(entry, isNew = false) {
  current = {
    id: entry.id,
    owner: readPracticeStore(PRACTICE_MEMBER_KEY, null),
    isNew,
    notes: {
      mind_before: entry.mind_before ?? null,
      mind_after: entry.mind_after ?? null,
      focus: entry.focus ?? null,
      body_feelings: entry.body_feelings ?? null,
    },
  };
  const hasFacts = entry.actual_seconds != null;
  titleEl.textContent = isNew ? "수련을 마쳤습니다" : "수련 소감";
  statusEl.textContent = `${entry.practice_date} ${(entry.practice_time || "").slice(0, 5)}`;
  factsEl.hidden = !hasFacts;
  if (hasFacts) renderFacts(entry);
  renderChoices("mind_before", MIND_OPTIONS);
  renderChoices("mind_after", MIND_OPTIONS);
  renderChoices("focus", [1, 2, 3, 4, 5]);
  renderChoices("body_feelings", BODY_OPTIONS, true);
  memoInput.value = entry.memo || "";
  messageEl.hidden = true;
  document.getElementById("practiceLater").textContent = isNew ? "소감은 나중에 쓰기" : "닫기";
  updateStatus();
  overlay.hidden = false;
  overlay.querySelector(".modal").scrollTop = 0;
}

function closePracticeNotes() {
  overlay.hidden = true;
  current = null;
}

document.getElementById("practiceLater").addEventListener("click", closePracticeNotes);
document.getElementById("practiceModalClose").addEventListener("click", closePracticeNotes);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!current) return;
  const { id, owner, notes } = current;
  if (!owner) {
    messageEl.textContent = "로그인한 뒤 다시 저장해 주세요.";
    messageEl.hidden = false;
    return;
  }
  const values = { ...notes, memo: memoInput.value.trim() || null };
  const others = readQueue().filter((q) => !(q.kind === "notes" && q.id === id));
  writePracticeStore(PRACTICE_QUEUE_KEY, [...others, { kind: "notes", id, owner, values }]);
  closePracticeNotes();
  if (flushing) await flushing;
  await flushPracticeQueue();
  window.showToast(isPending(id) ? "이 기기에 보관했어요. 연결되면 일지에 올릴게요." : "소감을 저장했어요.");
});

/* ---------- 수련이 끝났을 때 ---------- */
window.addEventListener("danjeon:practice-recorded", async ({ detail }) => {
  const { id, values } = detail;
  if (values.completed) {
    document.getElementById("toast").hidden = true; // 같은 문구가 창 제목에 있고, 토스트가 아래 버튼을 가린다
    openPracticeNotes({ id, ...values }, true);
  }
  else window.showToast(`수련 ${formatDuration(values.actual_seconds)}을 기록했어요.`);
  if (flushing) await flushing;
  await flushPracticeQueue();
  if (current && current.id === id) updateStatus();
});
