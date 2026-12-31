import test from 'node:test';
import assert from 'node:assert/strict';
import { askMessage, messageLang, openQuestions } from '../src/ask.js';
import { createCourse } from '../src/model.js';
import { SAMPLES } from '../samples/index.js';

const item = (o) => ({ id: o.title, kind: 'assignment', weight: 50, due: '2026-10-05', rel: null, confidence: 'high', reviewed: false, ...o });
const course = (items, o = {}) => ({ name: 'Bio 101', rawText: 'Grading', termStart: '2026-09-07', policies: [{ type: 'late', text: 'x' }], items, ...o });
const types = (c) => openQuestions(c).questions.map((q) => q.type);

test('a complete course produces no message', () => {
  const c = course([item({ title: 'Essay' }), item({ title: 'Final', kind: 'exam' })]);
  assert.deepEqual(types(c), []);
  assert.equal(askMessage(c), '');
});

test('an empty course produces no message', () => {
  assert.equal(askMessage(course([], { policies: [] })), '');
});

test('missing weight is asked once and not repeated as a wrong total', () => {
  assert.deepEqual(types(course([item({ title: 'Essay' }), item({ title: 'Final', weight: null })])), ['weight']);
});

test('missing date is asked, but not for attendance or participation', () => {
  const c = course([item({ title: 'Essay', due: null }), item({ title: 'Attendance', kind: 'attendance', due: null })]);
  assert.deepEqual(openQuestions(c).questions, [{ type: 'date', title: 'Essay' }]);
});

test('a week date without a term start is the student\'s to fill in, not a question', () => {
  const c = course([item({ title: 'Essay', due: null, rel: { week: 5, weekday: null } }), item({ title: 'Final' })], { termStart: '' });
  assert.deepEqual(types(c), []);
});

test('a wrong total lists every part, and a bonus is left out', () => {
  const c = course([item({ title: 'Essay', weight: 40 }), item({ title: 'Final' }), item({ title: 'Extra', kind: 'bonus', weight: 10 })]);
  const msg = askMessage(c);
  assert.match(msg, /add up to 90%, not 100% \(Essay 40%, Final 50%\)/);
  assert.doesNotMatch(msg, /Extra/);
});

test('no late rule is asked about', () => {
  assert.deepEqual(types(course([item({ title: 'A' }), item({ title: 'B' })], { policies: [] })), ['late']);
});

test('a correction by the student removes the question', () => {
  const c = course([item({ title: 'Essay', weight: null }), item({ title: 'Final' })]);
  assert.match(askMessage(c), /"Essay" worth/);
  c.items[0].weight = 50;
  assert.equal(askMessage(c), '');
});

test('Japanese syllabi get a Japanese message; Chinese characters alone do not', () => {
  const c = course([item({ title: '期末レポート', weight: null }), item({ title: '試験' })], { name: '経済学入門', rawText: '成績評価の方法' });
  assert.equal(messageLang(c), 'ja');
  assert.match(askMessage(c), /「期末レポート」は成績の何％/);
  assert.equal(messageLang(course([], { name: '線形代数', rawText: '100' })), 'en');
});

test('unconfirmed rows are counted', () => {
  assert.equal(openQuestions(course([item({ title: 'A', confidence: 'low' }), item({ title: 'B' })])).toCheck, 1);
});

test('samples: every quoted title is a real row in the course', () => {
  for (const s of SAMPLES) {
    const c = createCourse({ rawText: s.text, termStart: s.termStart });
    for (const q of openQuestions(c).questions) if (q.title) assert.ok(c.items.some((i) => i.title === q.title), s.id);
  }
});
