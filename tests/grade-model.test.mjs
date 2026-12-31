// What-if grade math, warnings, heavy-deadline clashes, timeline and date resolution.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whatIf } from '../src/grade.js';
import {
  createCourse, courseWarnings, weightSum, heavyClashes, buildTimeline, resolveDue, refreshCourseDates,
} from '../src/model.js';
import { resolveWeek, chooseYear, isValidYMD, addDays, findDateMentions, dowOf } from '../src/dates.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);

// ---------- what-if ----------

test('what-if: current average and the average needed on open items', () => {
  const r = whatIf([
    { weight: 20, score: 80 },
    { weight: 30, score: null },
    { weight: 50, score: null },
  ], 70);
  close(r.earned, 16);
  close(r.gradedWeight, 20);
  close(r.remainingWeight, 80);
  close(r.currentAverage, 80);
  assert.equal(r.status, 'possible');
  close(r.neededAverage, 67.5);
  close(r.floor, 16);
  close(r.ceiling, 96);
});

test('what-if: already secured when banked points meet the target', () => {
  const r = whatIf([{ weight: 40, score: 90 }, { weight: 60, score: null }], 30);
  assert.equal(r.status, 'secured');
  close(r.neededAverage, 0);
  assert.match(r.message, /Already secured/);
});

test('what-if: secured exactly on the boundary', () => {
  const r = whatIf([{ weight: 50, score: 80 }, { weight: 50, score: null }], 40);
  assert.equal(r.status, 'secured');
});

test('what-if: impossible when even a perfect finish is not enough', () => {
  const r = whatIf([{ weight: 50, score: 40 }, { weight: 50, score: null }], 80);
  assert.equal(r.status, 'impossible');
  assert.match(r.message, /at most 70/);
  assert.equal(r.neededAverage, null);
});

test('what-if: exactly reachable only with a perfect score (needed = 100)', () => {
  const r = whatIf([{ weight: 50, score: 40 }, { weight: 50, score: null }], 70);
  assert.equal(r.status, 'possible');
  close(r.neededAverage, 100);
});

test('what-if: nothing left open and below target is impossible', () => {
  const r = whatIf([{ weight: 100, score: 60 }], 70);
  assert.equal(r.status, 'impossible');
  close(r.remainingWeight, 0);
});

test('what-if: no target asks for one', () => {
  const r = whatIf([{ weight: 100, score: null }], null);
  assert.equal(r.status, 'no-target');
  assert.equal(r.target, null);
});

test('what-if: with no scores, needed average equals the target when weights total 100', () => {
  const r = whatIf([{ weight: 60, score: null }, { weight: 40, score: null }], 65);
  assert.equal(r.status, 'possible');
  close(r.neededAverage, 65);
  assert.equal(r.currentAverage, null);
});

test('what-if: items without a weight and zero-weight items are not counted', () => {
  const r = whatIf([{ weight: null, score: 50 }, { weight: 0, score: 0 }, { weight: 100, score: null }], 50);
  assert.equal(r.unweighted, 2);
  close(r.remainingWeight, 100);
  assert.equal(r.status, 'possible');
});

test('what-if: three-way split with fractional weights', () => {
  const r = whatIf([
    { weight: 33.33, score: 90 },
    { weight: 33.33, score: 60 },
    { weight: 33.34, score: null },
  ], 75);
  close(r.earned, 33.33 * 0.9 + 33.33 * 0.6, 1e-6);
  assert.equal(r.status, 'possible');
  close(r.neededAverage, ((75 - r.earned) / 33.34) * 100, 1e-6);
});

// ---------- weights, warnings ----------

function courseFrom(text, termStart = '2027-04-05') {
  return createCourse({ rawText: text, termStart, colorIndex: 0, fallbackYear: 2027 });
}

test('weightSum ignores bonus items and items without a weight', () => {
  const c = courseFrom('Essay 1 (60%) due 2027-05-01\nFinal exam 40% 2027-06-01\nBonus: +5% for talks\nQuiz (no weight) due 2027-04-20');
  assert.equal(weightSum(c), 100);
});

test('warning when weights do not add up to 100', () => {
  const c = courseFrom('Essay 1 (60%) due 2027-05-01\nFinal exam 35% 2027-06-01');
  const w = courseWarnings(c);
  const sum = w.find((x) => x.type === 'weights');
  assert.ok(sum, 'expected a weights warning');
  assert.match(sum.message, /95%/);
});

test('warnings name each undated item and each item without a weight', () => {
  const c = courseFrom('Essay 1 (60%) due 2027-05-01\nParticipation 40% weekly\nWeek 6: Essay workshop due');
  const w = courseWarnings(c);
  assert.ok(w.some((x) => x.type === 'nodate' && /Participation/.test(x.message)));
  assert.ok(w.some((x) => x.type === 'noweight'));
});

test('no items gives a single empty warning', () => {
  const c = courseFrom('Welcome to the course. Enjoy the readings.');
  const w = courseWarnings(c);
  assert.equal(w.length, 1);
  assert.equal(w[0].type, 'empty');
});

test('relative week without term start: warning says to set the term start', () => {
  const c = courseFrom('Essay 1 (60%) due Week 5 (Fri)\nFinal exam 40% 2027-06-01', '');
  const w = courseWarnings(c);
  assert.ok(w.some((x) => x.type === 'nodate' && /set the term start/.test(x.message)));
});

// ---------- clashes ----------

test('two heavy deadlines two days apart are a clash; three days apart are not', () => {
  const a = courseFrom('Essay 1 (20%) due 2027-05-01', '2027-04-05');
  const b = courseFrom('Exam (25%) due 2027-05-03', '2027-04-05');
  const far = courseFrom('Exam (25%) due 2027-05-04', '2027-04-05');
  assert.equal(heavyClashes([a, b]).length, 1);
  assert.equal(heavyClashes([a, far]).length, 0);
});

test('light items (under 15%) never clash', () => {
  const a = courseFrom('Quiz (10%) due 2027-05-01');
  const b = courseFrom('Quiz (10%) due 2027-05-01');
  assert.equal(heavyClashes([a, b]).length, 0);
});

test('an item is not paired with itself', () => {
  const a = courseFrom('Essay (30%) due 2027-05-01');
  assert.equal(heavyClashes([a]).length, 0);
});

test('clash pairs cross course boundaries and report the gap', () => {
  const a = courseFrom('Essay (15%) due 2027-04-23');
  const b = courseFrom('Report (20%) due 2027-04-23');
  const pairs = heavyClashes([a, b]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].gapDays, 0);
  assert.notEqual(pairs[0].a.courseId, pairs[0].b.courseId);
});

// ---------- timeline ----------

test('timeline is sorted by date and puts undated items last', () => {
  const a = courseFrom('Late essay (10%) due 2027-06-10\nEarly quiz (5%) due 2027-04-20\nNo date assignment (10%)');
  const { dated, undated } = buildTimeline([a]);
  assert.deepEqual(dated.map((d) => d.due), ['2027-04-20', '2027-06-10']);
  assert.equal(undated.length, 1);
});

test('timeline: same date sorts heavier item first', () => {
  const a = courseFrom('Small (5%) due 2027-05-01\nBig (30%) due 2027-05-01');
  const { dated } = buildTimeline([a]);
  assert.equal(dated[0].title, 'Big');
});

test('changing the term start moves relative (Week N) dates but not manual dates', () => {
  const c = courseFrom('Essay 1 (15%) due Week 5 (Fri)\nQuiz (5%) due Week 2', '2027-04-05');
  const essay = c.items.find((i) => /Essay/.test(i.title));
  assert.equal(essay.due, '2027-05-07');
  c.termStart = '2027-09-20';
  refreshCourseDates(c);
  assert.equal(essay.due, '2027-10-22');
  essay.dueManual = true;
  essay.due = '2027-12-01';
  c.termStart = '2027-01-11';
  refreshCourseDates(c);
  assert.equal(essay.due, '2027-12-01', 'a manual date must survive a term start change');
  assert.equal(resolveDue(essay, c.termStart), '2027-12-01');
});

// ---------- dates ----------

test('resolveWeek: no weekday keeps the term-start weekday; with weekday uses Monday-based week', () => {
  assert.equal(resolveWeek('2027-04-05', 1), '2027-04-05');
  assert.equal(resolveWeek('2027-04-05', 5), '2027-05-03');
  // Wednesday term start: Monday of that week is 5 April; "Week 1 Monday" is 5 April, not 12 April.
  assert.equal(resolveWeek('2027-04-07', 1, 1), '2027-04-05');
  assert.equal(resolveWeek('2027-04-05', 1, 0), '2027-04-11', 'Sunday of the first week');
  assert.equal(resolveWeek('', 1), null);
});

test('chooseYear picks the first occurrence on or after term start (with a 30-day grace)', () => {
  assert.equal(chooseYear(12, 20, '2027-04-05', 2027).iso, '2027-12-20');
  assert.equal(chooseYear(1, 15, '2026-09-21', 2027).iso, '2027-01-15');
  assert.equal(chooseYear(3, 10, null, 2027).iso, '2027-03-10');
  assert.equal(chooseYear(2, 29, null, 2027).iso, null, '2027 is not a leap year');
});

test('date validation and arithmetic', () => {
  assert.equal(isValidYMD(2028, 2, 29), true);
  assert.equal(isValidYMD(2027, 2, 29), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dowOf('2027-04-05'), 1, 'Monday');
});

test('findDateMentions reads several formats in one line', () => {
  const m = findDateMentions('Due 10/3, then 2026-10-05 and 10月7日', { termStart: '2027-04-05', fallbackYear: 2027 });
  assert.deepEqual(m.map((x) => x.iso), ['2027-10-03', '2026-10-05', '2027-10-07']);
});
