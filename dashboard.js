/* 9-3장: 조식 일지의 대시보드와 지난 일지 화면. 계산은 dashboard-stats.js가 맡는다. */
import {
  addDays, breathChange, dateKey, dateLabel, entryFeelings, entryTitle, findEntries,
  growthBars, practicedSeconds, secondsByDate, streakDays, summarizeTime,
} from "./dashboard-stats.js";
import { MIND_OPTIONS, formatDuration, openPracticeNotes } from "./practice-sync.js";

const $ = (id) => document.getElementById(id);
const BAR_MAX_PX = 130;
const CIRCLE_PX = 270;
const CIRCLE_CORE_PX = 114; // 가운데 글자 자리. style.css의 .breath-core와 같다
const PAGE_SIZE = 30;

let entries = [];
let today = new Date();
let range = "quarter";
let month = null; // 달력에 보이는 달의 1일
let mood = "";
let shown = PAGE_SIZE;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const minutesText = (seconds) => (seconds < 60 ? "0분" : formatDuration(Math.floor(seconds / 60) * 60));

/* 여러 버튼 가운데 하나만 눌린 상태로 만든다 */
function press(box, target) {
  box.querySelectorAll("button").forEach((btn) => btn.setAttribute("aria-pressed", String(btn === target)));
}

export function renderEntries(nextEntries) {
  entries = nextEntries;
  today = new Date();
  if (!month || dateKey(month).slice(0, 7) > dateKey(today).slice(0, 7)) month = new Date(today.getFullYear(), today.getMonth(), 1);
  syncRange();
  renderBreath();
  renderGrowth();
  renderCalendar();
  renderTime();
  renderRecent();
  renderMoods();
  renderList();
}

/* 다른 회원으로 로그인했을 때 앞 회원의 화면 상태가 남지 않게 한다 */
export function resetDashboard() {
  range = "quarter";
  month = null;
  mood = "";
  shown = PAGE_SIZE;
  $("journalSearch").value = "";
  renderEntries([]);
}

/* ---------- 호흡 원 ---------- */
function periodText(days) {
  if (days >= 75) return "석 달";
  if (days >= 50) return "두 달";
  if (days >= 25) return "한 달";
  return `${Math.round(days / 7)}주`;
}

function renderBreath() {
  const change = breathChange(entries, today);
  $("breathCircle").hidden = !change;
  $("breathLegend").replaceChildren();
  $("breathNote").textContent = "";
  if (!change) {
    $("breathHeadline").replaceChildren("수련을 한 번 마치면", el("br"), "내 호흡이 나타납니다");
    $("breathNote").textContent = "로그인한 채로 타이머를 쓰면 도달한 호흡이 자동으로 기록됩니다.";
    return;
  }

  const { now, past, days, idleDays } = change;
  const nowName = idleDays <= 14 ? "지금 내 호흡" : "마지막 호흡";
  const diff = past ? now.seconds - past.seconds : 0;
  let lines = [`${nowName}은`, `${now.seconds}초입니다`];
  if (past && diff > 0) lines = [`${periodText(days)} 사이`, `숨이 ${diff}초 길어졌습니다`];
  if (past && diff === 0) lines = [`${periodText(days)} 동안`, `${now.seconds}초 호흡을 지켰습니다`];
  $("breathHeadline").replaceChildren(lines[0], el("br"), lines[1]);

  $("breathNow").textContent = `${now.seconds}초`;
  $("breathNowLabel").textContent = nowName;
  $("breathHalo").style.animationDuration = `${now.seconds}s`; // 원이 내 들숨 길이로 커지고 작아진다

  /* 지름이 호흡 초수에 비례한다. 예전 원이 가운데 글자에 가리면 그리지 않는다. */
  const pastPx = past && diff > 0 ? (CIRCLE_PX * past.seconds) / now.seconds : 0;
  const ring = $("breathPast");
  ring.hidden = pastPx <= CIRCLE_CORE_PX;
  ring.style.inset = `${(CIRCLE_PX - pastPx) / 2}px`;
  const shortDate = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
  $("breathCircle").setAttribute(
    "aria-label",
    `${nowName} ${now.seconds}초${diff > 0 ? `, ${shortDate(past.date)} ${past.seconds}초` : ""}`
  );
  if (diff > 0) {
    if (!ring.hidden) $("breathLegend").append(el("span", "legend-past", `${shortDate(past.date)} ${past.seconds}초`));
    else $("breathLegend").append(el("span", "", `${shortDate(past.date)} ${past.seconds}초`));
    $("breathLegend").append(el("span", "legend-now", `${shortDate(now.date)} ${now.seconds}초`));
  }
  if (!past) $("breathNote").textContent = "기록이 2주 넘게 쌓이면 예전 호흡과 비교해 드립니다.";
}

/* ---------- 호흡 성장 막대 ---------- */
function barText(bar) {
  if (bar.planned) return `목표 ${bar.seconds}초로 쓴 일지`;
  if (bar.seconds) return `${bar.seconds}초 도달, 가장 길게 ${formatDuration(bar.held)} 유지`;
  return range === "week" ? "쉬어 간 날" : "기록이 없습니다";
}

function renderGrowth() {
  const bars = growthBars(entries, range, today);
  const max = Math.max(1, ...bars.map((bar) => bar.seconds));
  const box = $("growthBars");
  const select = (bar, btn) => {
    press(box, btn);
    $("growthWhen").textContent = bar.when;
    $("growthText").textContent = barText(bar);
  };
  const buttons = bars.map((bar) => {
    const btn = el("button", "growth-bar");
    btn.type = "button";
    btn.setAttribute("aria-label", `${bar.when}, ${barText(bar)}`);
    const fill = el("span", bar.planned ? "growth-fill growth-fill-planned" : "growth-fill");
    fill.style.height = `${(bar.seconds / max) * BAR_MAX_PX}px`;
    btn.append(el("span", "growth-value", bar.seconds ? `${bar.seconds}초` : ""), fill);
    btn.addEventListener("click", () => select(bar, btn));
    return btn;
  });
  box.replaceChildren(...buttons);
  $("growthTicks").replaceChildren(...bars.map((bar) => el("span", "", bar.tick)));
  select(bars.at(-1), buttons.at(-1));
  $("growthPlannedNote").hidden = !bars.some((bar) => bar.planned);
}

$("growthRanges").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-range]");
  if (!btn) return;
  range = btn.dataset.range;
  syncRange();
  renderGrowth();
});
const syncRange = () => press($("growthRanges"), $("growthRanges").querySelector(`[data-range="${range}"]`));

/* ---------- 수련 달력 ---------- */
function dayLevel(seconds) {
  if (seconds >= 3600) return 4;
  if (seconds >= 2400) return 3;
  if (seconds >= 1200) return 2;
  return seconds > 0 ? 1 : 0;
}

function renderCalendar() {
  const byDate = secondsByDate(entries);
  const todayKey = dateKey(today);
  const monthKey = dateKey(month).slice(0, 7);
  const isThisMonth = monthKey === todayKey.slice(0, 7);
  const year = month.getFullYear() === today.getFullYear() ? "" : `${month.getFullYear()}년 `;
  $("calendarTitle").textContent = `${year}${month.getMonth() + 1}월 수련 달력`;
  const streak = streakDays(entries, today);
  $("calendarStreak").textContent = streak ? `${streak}일째 이어짐` : "";
  const earliest = entries.reduce((min, e) => (e.practice_date < min ? e.practice_date : min), todayKey);
  $("calendarPrev").disabled = monthKey <= earliest.slice(0, 7);
  $("calendarNext").disabled = isThisMonth;

  const grid = $("calendarDays");
  const select = (date, btn) => {
    press(grid, btn);
    const seconds = byDate.get(dateKey(date)) || 0;
    $("calendarText").textContent = `${dateLabel(date)}, ${seconds ? `${minutesText(seconds)} 수련` : "쉬어 간 날"}`;
  };
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const buttons = Array.from({ length: dayCount }, (_, i) => {
    const date = addDays(month, i);
    const seconds = byDate.get(dateKey(date)) || 0;
    const btn = el("button", `calendar-day level-${dayLevel(seconds)}`, i + 1);
    btn.type = "button";
    btn.disabled = dateKey(date) > todayKey;
    btn.setAttribute("aria-label", `${dateLabel(date)}, ${btn.disabled ? "아직 오지 않은 날" : seconds ? `${minutesText(seconds)} 수련` : "쉼"}`);
    btn.addEventListener("click", () => select(date, btn));
    return btn;
  });
  buttons[0].style.gridColumnStart = ((month.getDay() + 6) % 7) + 1;
  grid.replaceChildren(...buttons);
  if (isThisMonth) select(today, buttons[today.getDate() - 1]);
  else {
    const practiced = [...byDate].filter(([key]) => key.startsWith(monthKey));
    $("calendarText").textContent = `${practiced.length}일, ${minutesText(practiced.reduce((sum, [, s]) => sum + s, 0))} 수련`;
  }
}

function moveMonth(step) {
  month = new Date(month.getFullYear(), month.getMonth() + step, 1);
  renderCalendar();
}
$("calendarPrev").addEventListener("click", () => moveMonth(-1));
$("calendarNext").addEventListener("click", () => moveMonth(1));

/* ---------- 수련 시간 ---------- */
function renderTime() {
  const sum = summarizeTime(entries, today);
  $("sumWeek").textContent = minutesText(sum.week);
  $("sumMonth").textContent = minutesText(sum.month);
  $("sumTotal").textContent = minutesText(sum.total);
  $("sumMonthDetail").textContent = sum.monthRecords
    ? `자동 기록 ${sum.monthRecords}회 가운데 ${sum.monthCompleted}회 완주, 호흡 ${sum.monthBreaths.toLocaleString("ko-KR")}번`
    : "";
}

/* ---------- 일지 카드 ---------- */
function entrySummary(entry) {
  const spent = minutesText(practicedSeconds(entry));
  if (entry.actual_seconds == null) return `직접 쓴 일지, ${spent}, 목표 ${entry.breath_start}초에서 ${entry.breath_target}초까지`;
  const reached = entry.reached_seconds > entry.breath_start
    ? `${entry.breath_start}초에서 ${entry.reached_seconds}초까지`
    : `${entry.breath_start}초 호흡`;
  return `${spent}${entry.completed ? " 완주" : "에 멈춤"}, ${reached}`;
}

function entryCard(entry) {
  const card = el("article", "entry-card");
  const title = entryTitle(entry, today);
  card.append(el("h3", "", title), el("p", "entry-facts", entrySummary(entry)));
  if (entry.reached_seconds > 0) {
    card.append(el("p", "entry-facts", `${entry.reached_seconds}초 호흡 ${formatDuration(entry.held_seconds)} 유지, 모두 ${entry.breath_count}번`));
  }
  if (entry.memo) card.append(el("p", "entry-memo", entry.memo));
  const feelings = entryFeelings(entry);
  if (feelings) card.append(el("p", "entry-feelings", feelings));
  const edit = el("button", "link-btn entry-edit", entry.memo || feelings ? "고치기" : "소감 쓰기");
  edit.type = "button";
  edit.setAttribute("aria-label", `${title} ${edit.textContent}`);
  edit.addEventListener("click", () => openPracticeNotes(entry));
  card.append(edit);
  return card;
}

function renderRecent() {
  $("recentEntry").replaceChildren(
    entries.length ? entryCard(entries[0]) : el("p", "", "아직 일지가 없습니다. 오늘 수련이 첫 일지가 됩니다.")
  );
  $("showAllEntries").hidden = entries.length === 0;
}

/* ---------- 지난 일지: 검색과 마음으로 거르기 ---------- */
function renderMoods() {
  const used = MIND_OPTIONS.filter((option) => entries.some((entry) => entry.mind_after === option));
  if (!used.includes(mood)) mood = "";
  const box = $("journalMoods");
  box.hidden = used.length === 0;
  box.replaceChildren(
    ...["", ...used].map((option) => {
      const btn = el("button", "mood-btn", option || "전체");
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(option === mood));
      btn.addEventListener("click", () => {
        mood = option;
        shown = PAGE_SIZE;
        press(box, btn);
        renderList();
      });
      return btn;
    })
  );
}

function renderList() {
  const found = findEntries(entries, $("journalSearch").value, mood, today);
  $("journalCount").textContent = `일지 ${found.length}개`;
  const list = $("journalList");
  list.replaceChildren(...found.slice(0, shown).map(entryCard));
  if (!found.length) {
    list.append(el("p", "", entries.length
      ? "맞는 일지가 없습니다. 검색어를 줄이거나 마음을 전체로 바꿔 보세요."
      : "아직 일지가 없습니다. 오늘 수련이 첫 일지가 됩니다."));
  }
  $("journalMore").hidden = found.length <= shown;
}

$("journalSearch").addEventListener("input", () => {
  shown = PAGE_SIZE;
  renderList();
});
$("journalMore").addEventListener("click", () => {
  shown += PAGE_SIZE;
  renderList();
});
