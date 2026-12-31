// Edge-case tests for the deterministic parser: one tricky line per case.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSyllabus, KIND } from '../src/parser.js';

const OPTS = { termStart: '2027-04-05', fallbackYear: 2027 };
const NO_TERM = { fallbackYear: 2027 };

function items(line, opts = OPTS) {
  return parseSyllabus(line, opts).items;
}

function one(line, opts = OPTS) {
  const got = items(line, opts);
  assert.equal(got.length, 1, `expected one item from: ${line}\ngot ${JSON.stringify(got.map((i) => i.title))}`);
  return got[0];
}

function none(line, opts = OPTS) {
  const got = items(line, opts);
  assert.equal(got.length, 0, `expected no items from: ${line}\ngot ${JSON.stringify(got.map((i) => [i.title, i.weight]))}`);
}

test('English % weight with a parenthesised date', () => {
  const it = one('Midterm exam (Oct 14): 25%');
  assert.equal(it.weight, 25);
  assert.equal(it.due, '2027-10-14');
  assert.equal(it.kind, KIND.EXAM);
  assert.equal(it.title, 'Midterm exam');
  assert.equal(it.confidence, 'high');
});

test('em dash separators and a full date with year', () => {
  const it = one('Final exam — 40% — Dec 20, 2026');
  assert.equal(it.weight, 40);
  assert.equal(it.due, '2026-12-20');
  assert.equal(it.title, 'Final exam');
});

test('10/3 is read as month/day but flagged as ambiguous (low)', () => {
  const it = one('Quiz 1 (10%) due 10/3');
  assert.equal(it.weight, 10);
  assert.equal(it.due, '2027-10-03');
  assert.equal(it.confidence, 'low');
  assert.ok(it.reasons.some((r) => /day and month/.test(r)));
});

test('explicit ISO date with a non-spring year keeps that year', () => {
  const it = one('Essay 2 15% due 2026-10-03');
  assert.equal(it.due, '2026-10-03');
  assert.equal(it.weight, 15);
  assert.equal(it.confidence, 'high');
});

test('participation line with a word like attendance still counts as an item', () => {
  const it = one('Participation 5% (see attendance policy)');
  assert.equal(it.weight, 5);
  assert.equal(it.kind, KIND.PARTICIPATION);
});

test('Japanese: full-width digits, 全角％ and a Japanese date with 提出', () => {
  const it = one('最終レポート ３０％（１２月２０日提出）');
  assert.equal(it.weight, 30);
  assert.equal(it.due, '2027-12-20');
  assert.equal(it.kind, KIND.ASSIGNMENT);
  assert.equal(it.title, '最終レポート');
});

test('Japanese 点 with a stated maximum is read as a share of that maximum', () => {
  const it = one('期末試験：40点（100点満点）');
  assert.equal(it.weight, 40);
  assert.equal(it.kind, KIND.EXAM);
  assert.equal(it.confidence, 'high');
});

test('Japanese 点 with no maximum is read as a percentage, flagged low', () => {
  const it = one('期末試験 40点');
  assert.equal(it.weight, 40);
  assert.equal(it.confidence, 'low');
});

test('Japanese 割 (tenths) converts exactly: 3割 is 30%', () => {
  const it = one('レポート 3割');
  assert.equal(it.weight, 30);
  assert.equal(it.confidence, 'high');
});

test('割合 (ratio) is not read as a weight', () => {
  none('成績の割合は次の通り');
});

test('relative week with a weekday resolves against term start (Monday-based week)', () => {
  const it = one('Week 5: Essay 1 due (Fri)');
  assert.equal(it.weight, null);
  assert.deepEqual(it.rel, { week: 5, weekday: 5 });
  assert.equal(it.due, '2027-05-07');
  assert.equal(it.confidence, 'low');
});

test('relative week without a term start leaves the date empty and says so', () => {
  const it = one('Week 5: Essay 1 due (Fri)', NO_TERM);
  assert.equal(it.due, null);
  assert.ok(it.reasons.some((r) => /term start/.test(r)));
});

test('Japanese weekday 金 after 週 gives Friday of that week', () => {
  const it = one('Essay 3: 15% - due Week 12 (金)');
  assert.equal(it.weight, 15);
  assert.equal(it.due, '2027-06-25');
});

test('ISO-like date plus a clock time: the time is ignored', () => {
  const it = one('Final exam (cumulative): 30% - Jun 16, 2027, 9:00 AM');
  assert.equal(it.due, '2027-06-16');
  assert.equal(it.weight, 30);
});

test('two weights and two dates on one line: first weight, low confidence', () => {
  const it = one('Essay 1 15% (due Apr 23) and Essay 2 15% (due May 14)');
  assert.equal(it.weight, 15);
  assert.equal(it.due, '2027-04-23');
  assert.equal(it.confidence, 'low');
});

test('pass mark is not an assessment item', () => {
  none('Pass mark: 50%');
});

test('a threshold written after an item is not taken as its weight', () => {
  const it = one('Final exam 40% (you must score at least 50% to pass)');
  assert.equal(it.weight, 40);
  assert.equal(it.confidence, 'high');
});

test('late penalty is a policy, not an item', () => {
  const r = parseSyllabus('Late submissions lose 10% per day, up to 3 days', OPTS);
  assert.equal(r.items.length, 0);
  assert.equal(r.policies.length, 1);
  assert.equal(r.policies[0].type, 'late');
});

test('attendance requirement is an attendance policy', () => {
  const r = parseSyllabus('Attendance is mandatory.', OPTS);
  assert.equal(r.items.length, 0);
  assert.equal(r.policies[0].type, 'attendance');
});

test('an attendance grade with a weight is an attendance item', () => {
  const it = one('Attendance 5%');
  assert.equal(it.weight, 5);
  assert.equal(it.kind, KIND.ATTENDANCE);
});

test('"2% deduction per absence" is a penalty policy, not a grade weight', () => {
  const r = parseSyllabus('Attendance: 2% deduction per absence beyond 3', OPTS);
  assert.equal(r.items.length, 0);
  assert.equal(r.policies.length, 1);
});

test('"5% each" across several quizzes is kept with a low-confidence note', () => {
  const it = one('Quiz 1, 2, 3: 5% each');
  assert.equal(it.weight, 5);
  assert.equal(it.confidence, 'low');
  assert.ok(it.reasons.some((r) => /each/.test(r)));
});

test('a total line is not an item', () => {
  none('Total: 100%');
});

test('bonus lines are kept as bonus kind', () => {
  const it = one('Bonus: +2% for class presentations');
  assert.equal(it.kind, KIND.BONUS);
  assert.equal(it.weight, 2);
  assert.equal(it.title, 'Bonus');
});

test('"150 points out of 500" converts to 30% and is flagged', () => {
  const it = one('Exam 1: 150 points out of 500');
  assert.equal(it.weight, 30);
  assert.equal(it.confidence, 'low');
});

test('"20 percent" words and a month name date', () => {
  const it = one('Group presentation (teams of 3) 20 percent - Nov 20');
  assert.equal(it.weight, 20);
  assert.equal(it.kind, KIND.PRESENTATION);
  assert.equal(it.due, '2027-11-20');
});

test('a weight range is taken once and flagged', () => {
  const it = one('10-20% Final project');
  assert.equal(it.weight, 20);
  assert.equal(it.confidence, 'low');
});

test('Japanese day-month date with a middle dot before the weight', () => {
  const it = one('期末レポート（7月5日・40%）');
  assert.equal(it.weight, 40);
  assert.equal(it.due, '2027-07-05');
  assert.equal(it.kind, KIND.ASSIGNMENT);
});

test('Japanese 第N週 relative date', () => {
  const it = one('第9週 課題レポート（需要曲線） 10%');
  assert.equal(it.weight, 10);
  assert.deepEqual(it.rel, { week: 9, weekday: null });
  assert.equal(it.due, '2027-05-31');
});

test('schedule-only lines and office hours are ignored', () => {
  none('Office hours: Tue 2-4 pm');
  none('Week 6: Lecture on memory and forgetting');
});

test('numbered list item keeps the title clean', () => {
  const it = one('1. Quiz 1 (5%) - Week 4');
  assert.equal(it.title, 'Quiz 1');
  assert.equal(it.kind, KIND.QUIZ);
  assert.equal(it.due, '2027-04-26', 'Week 4 with no weekday is the Monday of week 4');
});

test('markdown table row', () => {
  const it = one('| Midterm | 25% | Oct 14 |');
  assert.equal(it.title, 'Midterm');
  assert.equal(it.weight, 25);
  assert.equal(it.due, '2027-10-14');
});

test('space before percent sign and full-width digits', () => {
  assert.equal(one('Final exam 40 %').weight, 40);
  assert.equal(one('Final exam ４０％').weight, 40);
});

test('m/d with a day-month collision is ambiguous; d/m with 25 is not', () => {
  const amb = one('Essay (15%) due 3/10');
  assert.equal(amb.due, '2027-03-10');
  assert.equal(amb.confidence, 'low');
  const unamb = one('Essay 25/10 due 15%');
  assert.equal(unamb.due, '2027-10-25');
  assert.equal(unamb.confidence, 'high');
});

test('ordinal day with a month name, and abbreviated "Sept."', () => {
  assert.equal(one('Presentation (Oct 3rd) 10%').due, '2027-10-03');
  const sept = one('Sept. 30: Essay due, 15%');
  assert.equal(sept.due, '2027-09-30');
  assert.equal(sept.kind, KIND.ASSIGNMENT);
});

test('discussion grading is participation with no date', () => {
  const it = one('Discussion board posts: 10% – weekly');
  assert.equal(it.kind, KIND.PARTICIPATION);
  assert.equal(it.weight, 10);
  assert.equal(it.due, null);
});

test('"Late attendance penalty" is a late policy', () => {
  const r = parseSyllabus('Late attendance penalty', OPTS);
  assert.equal(r.items.length, 0);
  assert.equal(r.policies[0].type, 'late');
});

test('hyphenated "Mid-term" is an exam with ISO date', () => {
  const it = one('Mid-term exam 40% on 2027-06-14 at 09:00');
  assert.equal(it.kind, KIND.EXAM);
  assert.equal(it.due, '2027-06-14');
});

test('Japanese year-first date with 年 and 提出期限', () => {
  const it = one('期末レポート 40%　提出期限：2027年1月15日');
  assert.equal(it.due, '2027-01-15');
  assert.equal(it.weight, 40);
});

test('course name from a label line, Japanese and English', () => {
  assert.equal(parseSyllabus('Course: Intro to Logic\nFinal exam 50%', OPTS).courseName, 'Intro to Logic');
  assert.equal(parseSyllabus('科目名：論理学入門\n期末試験 50%', OPTS).courseName, '論理学入門');
});

test('every item keeps its exact source line', () => {
  const line = 'Essay 2: Study critique (1,500 words): 15% - due 5/14/2027';
  const it = one(line);
  assert.equal(it.source, line);
  assert.equal(it.due, '2027-05-14');
});
