/* 대시보드 계산 검증. 실행: node --test */
const test = require("node:test");
const assert = require("node:assert");

const today = new Date(2026, 11, 29, 9, 0); // 2026-12-29 화요일
const stats = import("../dashboard-stats.js");
const auto = (date, reached, held, extra = {}) => ({
  practice_date: date, practice_time: "06:10:00", breath_start: 3, breath_target: 9, total_minutes: 30,
  actual_seconds: 1800, reached_seconds: reached, held_seconds: held, breath_count: 100, completed: true, ...extra,
});
const manual = (date, target, minutes = 30) => ({
  practice_date: date, practice_time: "06:10:00", breath_start: 3, breath_target: target, total_minutes: minutes, actual_seconds: null, reached_seconds: null,
});

test("주는 월요일부터, 달은 1일부터 세고 실제 수련 시간을 쓴다", async () => {
  const { summarizeTime } = await stats;
  const sum = summarizeTime(
    [auto("2026-12-28", 5, 60, { actual_seconds: 90 }), auto("2026-12-27", 5, 60, { completed: false }), manual("2026-11-30", 6), manual("2027-01-02", 6)],
    today
  );
  assert.deepStrictEqual(sum, { week: 90, month: 1890, total: 3690, monthRecords: 2, monthCompleted: 1, monthBreaths: 200 });
});

test("오늘 아직 수련하지 않아도 어제까지 이어진 날을 센다", async () => {
  const { streakDays } = await stats;
  const days = ["2026-12-28", "2026-12-27", "2026-12-25"].map((d) => manual(d, 6));
  assert.strictEqual(streakDays(days, today), 2);
  assert.strictEqual(streakDays([...days, manual("2026-12-29", 6)], today), 3);
  assert.strictEqual(streakDays([manual("2026-12-26", 6)], today), 0);
});

test("막대는 도달한 호흡을 쓰고, 직접 쓴 일지만 있으면 목표로 구분한다", async () => {
  const { growthBars } = await stats;
  const entries = [auto("2026-12-28", 7, 100), auto("2026-12-28", 7, 300), manual("2026-12-28", 20), manual("2026-12-15", 6)];
  const week = growthBars(entries, "week", today);
  assert.strictEqual(week.length, 7);
  assert.deepStrictEqual(week[5], { when: "12월 28일 월요일", tick: "월", seconds: 7, held: 300, planned: false });
  assert.strictEqual(week[6].seconds, 0);
  const quarter = growthBars(entries, "quarter", today);
  assert.strictEqual(quarter.length, 13);
  assert.strictEqual(quarter[12].seconds, 7);
  assert.deepStrictEqual([quarter[10].seconds, quarter[10].planned], [6, true]);
  const year = growthBars(entries, "year", today);
  assert.deepStrictEqual([year[0].when, year[11].when], ["2026년 1월", "2026년 12월"]);
});

test("호흡 변화는 석 달 안의 처음 7일과 마지막 7일을 비교한다", async () => {
  const { breathChange } = await stats;
  assert.strictEqual(breathChange([manual("2026-12-28", 9)], today), null);
  assert.strictEqual(breathChange([auto("2026-12-28", 9, 60), auto("2026-12-20", 6, 60)], today).past, null);
  const change = breathChange([auto("2026-12-28", 8, 60), auto("2026-12-24", 9, 60), auto("2026-10-01", 6, 60), auto("2026-01-01", 3, 60)], today);
  assert.deepStrictEqual([change.now.seconds, change.past.seconds, change.days, change.idleDays], [9, 6, 88, 1]);
});

test("검색은 낱말이 모두 든 일지를, 마음은 수련 후 마음을 찾는다", async () => {
  const { findEntries } = await stats;
  const a = { ...auto("2026-12-28", 9, 60), memo: "어깨가 편했다", mind_after: "맑음" };
  const b = { ...auto("2026-12-27", 9, 60), memo: "어깨가 뭉쳤다", mind_after: "보통", body_feelings: ["졸림"] };
  assert.deepStrictEqual(findEntries([a, b], "어깨", "", today), [a, b]);
  assert.deepStrictEqual(findEntries([a, b], " 어깨  졸림 ", "", today), [b]);
  assert.deepStrictEqual(findEntries([a, b], "", "맑음", today), [a]);
  assert.deepStrictEqual(findEntries([a, b], "12월 27일", "", today), [b]);
});
