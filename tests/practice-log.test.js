/* 실행: node --test */
const test = require("node:test");
const assert = require("node:assert");
const { breathSecondsAt, summarizePractice } = require("../practice-log.js");

const example = { breathStart: 3, breathTarget: 6, riseMinutes: 10, totalMinutes: 30 };
const min = (m, s = 0) => (m * 60 + s) * 1000;

test("CLAUDE.md 5-3 예시 표의 초수와 같다", () => {
  assert.equal(breathSecondsAt(example, 0), 3);
  assert.equal(breathSecondsAt(example, min(3, 19)), 3);
  assert.equal(breathSecondsAt(example, min(3, 20)), 4);
  assert.equal(breathSecondsAt(example, min(6, 40)), 5);
  assert.equal(breathSecondsAt(example, min(10)), 6);
  assert.equal(breathSecondsAt(example, min(30)), 6);
});

test("30분을 마치면 목표 초수에 도달하고 약 20분을 유지한다", () => {
  const s = summarizePractice(example, [[0, min(30)]]);
  assert.equal(s.actual_seconds, 1800);
  assert.equal(s.reached_seconds, 6);
  assert.ok(s.held_seconds > 1185 && s.held_seconds <= 1200, String(s.held_seconds));
  // 3초 34번(204초), 4초 25번(~404초), 5초 20번(~604초), 6초 99번
  assert.equal(s.breath_count, 34 + 25 + 20 + 99);
});

test("10분에 멈추면 30분이 아니라 10분으로 남는다", () => {
  const s = summarizePractice(example, [[0, min(10)]]);
  assert.equal(s.actual_seconds, 600);
  assert.equal(s.reached_seconds, 5);
});

test("일시정지 뒤에는 새 들숨부터 세고, 끊긴 호흡은 횟수에 넣지 않는다", () => {
  const flat = { ...example, breathTarget: 3 };
  // 6초 호흡 1번 + 끊긴 3초, 이어서 6초 호흡 1번
  const s = summarizePractice(flat, [[0, 9000], [9000, 15000]]);
  assert.deepEqual(s, { actual_seconds: 15, reached_seconds: 3, held_seconds: 15, breath_count: 2 });
});

test("끝까지 마치지 못한 호흡은 도달 초수로 치지 않는다", () => {
  const s = summarizePractice(example, [[0, 204000 + 5000]]); // 4초 호흡을 5초만 하고 멈춤
  assert.equal(s.reached_seconds, 3);
});
