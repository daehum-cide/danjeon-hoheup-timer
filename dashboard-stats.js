/* 9-3장: 일지를 대시보드 숫자로 바꾸는 순수 계산. 화면은 dashboard.js가 그린다.
 * 날짜는 모두 회원이 수련한 달력일(practice_date, "YYYY-MM-DD") 기준이다. */

const pad = (n) => String(n).padStart(2, "0");
export const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function parseDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const daysBetween = (a, b) => Math.round((b - a) / 86400000);
export const startOfWeek = (date) => addDays(date, -((date.getDay() + 6) % 7)); // 월요일

/* 자동 기록은 실제로 수련한 시간, 직접 쓴 일지는 적어 둔 계획 시간으로 센다 */
export const practicedSeconds = (entry) => entry.actual_seconds ?? entry.total_minutes * 60;
/* 도달한 호흡은 자동 기록에만 있다 */
const isMeasured = (entry) => entry.reached_seconds > 0;

/* ---------- 수련 시간 ---------- */
export function summarizeTime(entries, today) {
  const todayKey = dateKey(today);
  const weekKey = dateKey(startOfWeek(today));
  const monthKey = todayKey.slice(0, 7);
  const sum = { week: 0, month: 0, total: 0, monthRecords: 0, monthCompleted: 0, monthBreaths: 0 };
  entries.forEach((entry) => {
    if (entry.practice_date > todayKey) return;
    const seconds = practicedSeconds(entry);
    sum.total += seconds;
    if (entry.practice_date >= weekKey) sum.week += seconds;
    if (!entry.practice_date.startsWith(monthKey)) return;
    sum.month += seconds;
    if (entry.actual_seconds == null) return;
    sum.monthRecords += 1;
    if (entry.completed) sum.monthCompleted += 1;
    sum.monthBreaths += entry.breath_count || 0;
  });
  return sum;
}

export function secondsByDate(entries) {
  const byDate = new Map();
  entries.forEach((entry) => {
    byDate.set(entry.practice_date, (byDate.get(entry.practice_date) || 0) + practicedSeconds(entry));
  });
  return byDate;
}

/* 오늘까지 이어진 날 수. 오늘 아직 수련하지 않았으면 어제까지로 센다. */
export function streakDays(entries, today) {
  const dates = new Set(entries.map((entry) => entry.practice_date));
  let day = dates.has(dateKey(today)) ? today : addDays(today, -1);
  let count = 0;
  while (dates.has(dateKey(day))) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/* ---------- 호흡 성장 ---------- */
/* 가장 긴 호흡. 같은 초수면 더 오래 유지한 기록을 고른다. */
function bestMeasured(entries) {
  return entries
    .filter(isMeasured)
    .reduce(
      (best, e) =>
        !best || e.reached_seconds > best.reached_seconds ||
        (e.reached_seconds === best.reached_seconds && e.held_seconds > best.held_seconds)
          ? e
          : best,
      null
    );
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export function dateLabel(date) {
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS[date.getDay()]}요일`;
}

/* range: week(최근 7일) | quarter(최근 13주) | year(최근 12개월) */
function periods(range, today) {
  if (range === "week") {
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { from: day, to: day, when: dateLabel(day), tick: WEEKDAYS[day.getDay()] };
    });
  }
  if (range === "quarter") {
    let month = -1;
    return Array.from({ length: 13 }, (_, i) => {
      const from = addDays(startOfWeek(today), (i - 12) * 7);
      const tick = from.getMonth() === month ? "" : `${from.getMonth() + 1}월`;
      month = from.getMonth();
      const when = i === 12 ? "이번 주" : `${from.getMonth() + 1}월 ${from.getDate()}일 시작한 주`;
      return { from, to: addDays(from, 6), when, tick };
    });
  }
  return Array.from({ length: 12 }, (_, i) => {
    const from = new Date(today.getFullYear(), today.getMonth() - 11 + i, 1);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 0);
    return { from, to, when: `${from.getFullYear()}년 ${from.getMonth() + 1}월`, tick: `${from.getMonth() + 1}월` };
  });
}

/* 기간마다 막대 하나. 도달 기록이 없고 직접 쓴 일지만 있으면 목표 초수를 planned로 구분해 돌려준다. */
export function growthBars(entries, range, today) {
  return periods(range, today).map(({ from, to, when, tick }) => {
    const inside = entries.filter((e) => e.practice_date >= dateKey(from) && e.practice_date <= dateKey(to));
    const best = bestMeasured(inside);
    if (best) return { when, tick, seconds: best.reached_seconds, held: best.held_seconds, planned: false };
    const targets = inside.filter((e) => e.actual_seconds == null).map((e) => e.breath_target);
    return { when, tick, seconds: Math.max(0, ...targets), held: 0, planned: targets.length > 0 };
  });
}

const COMPARE_DAYS = 90;
const MIN_COMPARE_DAYS = 13; // 처음 7일과 마지막 7일이 겹치지 않는 최소 간격

/* 마지막 기록까지 7일의 호흡을, 석 달 안에서 가장 이른 7일의 호흡과 비교한다 */
export function breathChange(entries, today) {
  const measured = entries.filter((e) => isMeasured(e) && e.practice_date <= dateKey(today));
  if (measured.length === 0) return null;
  const last = parseDate(measured.map((e) => e.practice_date).sort().at(-1));
  const recent = measured.filter((e) => e.practice_date >= dateKey(addDays(last, -COMPARE_DAYS)));
  const first = parseDate(recent.map((e) => e.practice_date).sort()[0]);
  const pick = (from, to) => {
    const best = bestMeasured(recent.filter((e) => e.practice_date >= dateKey(from) && e.practice_date <= dateKey(to)));
    return { seconds: best.reached_seconds, date: parseDate(best.practice_date) };
  };
  const days = daysBetween(first, last);
  return {
    now: pick(addDays(last, -6), last),
    past: days >= MIN_COMPARE_DAYS ? pick(first, addDays(first, 6)) : null,
    days,
    idleDays: daysBetween(last, addDays(today, 0)),
  };
}

/* ---------- 지난 일지 찾기 ---------- */
export function entryTitle(entry, today) {
  const date = parseDate(entry.practice_date);
  const year = date.getFullYear() === today.getFullYear() ? "" : `${date.getFullYear()}년 `;
  return `${year}${dateLabel(date)}${entry.practice_time ? ` ${entry.practice_time.slice(0, 5)}` : ""}`;
}

export function entryFeelings(entry) {
  return [
    entry.mind_before && `수련 전 ${entry.mind_before}`,
    entry.mind_after && `수련 후 ${entry.mind_after}`,
    entry.focus && `집중도 ${entry.focus}`,
    ...(entry.body_feelings || []),
  ]
    .filter(Boolean)
    .join(", ");
}

/* 띄어쓰기로 나눈 낱말이 모두 들어 있는 일지만 남긴다. mood는 수련 후 마음이며 비우면 전체다. */
export function findEntries(entries, query, mood, today) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (mood && entry.mind_after !== mood) return false;
    const text = [entryTitle(entry, today), entryFeelings(entry), entry.memo || ""].join(" ");
    return words.every((word) => text.includes(word));
  });
}
