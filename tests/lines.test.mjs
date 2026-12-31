import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSyllabus } from '../src/parser.js';

const parse = (text) => parseSyllabus(`Course: Test\n${text}`, { termStart: '2026-04-06' }).items;
const brief = (text) => parse(text).map((i) => [i.title, i.weight, i.due]);

test('a table copied one cell per line becomes rows', () => {
  assert.deepEqual(brief('Midterm exam\n30\nWeek 7\nTerm paper\n25\nWeek 12, Friday\nFinal exam\n45\nTo be announced'),
    [['Midterm exam', 30, '2026-05-18'], ['Term paper', 25, '2026-06-26'], ['Final exam', 45, null]]);
});

test('a column of plain numbers is read as percent only when it adds up to about 100', () => {
  assert.deepEqual(brief('Homework 20\nQuizzes 30\nFinal exam 50').map((r) => r[1]), [20, 30, 50]);
  assert.deepEqual(brief('Quiz room 12\nExam hall 14\nLab room 30'), []);
});

test('rows read from a plain column are marked for checking', () => {
  assert.ok(parse('Homework 20\nQuizzes 30\nFinal exam 50').every((i) => i.confidence === 'low'));
});

test('several weights in one sentence become separate rows', () => {
  assert.deepEqual(brief('Your grade is worked out as follows: problem sets count for 40 percent, the midterm is 20 percent, and the final exam is 40 percent.').map((r) => r.slice(0, 2)),
    [['Problem sets', 40], ['Midterm', 20], ['Final exam', 40]]);
});

test('weights and dates in two lists are joined', () => {
  const [exam] = parse('Exam 1 40%\nExam 2 60%\nExam 1: Week 5, Wednesday');
  assert.deepEqual([exam.weight, exam.due, exam.confidence], [40, '2026-05-06', 'low']);
});

test('two dated rows with the same name are left alone', () => {
  assert.equal(parse('Essay 50% due Week 4\nEssay 50% due Week 8').length, 2);
});

test('a list of weeks is not one deadline, unless a due date is stated', () => {
  assert.equal(parse('Quizzes 10% weeks 4, 8 and 12')[0].due, null);
  assert.equal(parse('Quiz 1 (Weeks 1-4) 5% due Week 4 (Friday)')[0].due, '2026-05-01');
});

test('2 x 15% is 30% together; days without class and 0% rows are not items', () => {
  assert.equal(parse('Projects (2 x 15%)')[0].weight, 30);
  assert.deepEqual(parse('No class May 4, homework help cancelled\n出席 0%'), []);
});
