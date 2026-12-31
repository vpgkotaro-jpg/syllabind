// The four bundled samples: the JS module must match the .txt files, and parsing must find
// the assessments a reader would expect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseSyllabus } from '../src/parser.js';
import { SAMPLES, getSample } from '../samples/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const samplesDir = join(here, '..', 'samples');

function readTxt(id) {
  return readFileSync(join(samplesDir, `${id}.txt`), 'utf8').replace(/\r\n/g, '\n');
}

function parseSample(id) {
  const s = getSample(id);
  return parseSyllabus(s.text, { termStart: s.termStart, fallbackYear: 2027 });
}

test('there are four samples: two English, two Japanese', () => {
  assert.equal(SAMPLES.length, 4);
  assert.equal(SAMPLES.filter((s) => s.lang === 'en').length, 2);
  assert.equal(SAMPLES.filter((s) => s.lang === 'ja').length, 2);
});

test('samples/index.js embeds exactly the text of each .txt file', () => {
  for (const s of SAMPLES) {
    assert.equal(s.text.replace(/\r\n/g, '\n'), readTxt(s.id), `${s.id} is out of sync with samples/${s.id}.txt`);
  }
});

test('every sample has a valid term start', () => {
  for (const s of SAMPLES) assert.match(s.termStart, /^\d{4}-\d{2}-\d{2}$/);
});

test('PSYC 110 (English): seven items, weights total 100, dated items, attendance and late policies', () => {
  const r = parseSample('en-intro-psychology');
  assert.equal(r.items.length, 7);
  assert.equal(r.items.reduce((s, i) => s + i.weight, 0), 100);
  assert.equal(r.items.filter((i) => i.due).length, 6);
  const finalExam = r.items.find((i) => /Final exam/.test(i.title));
  assert.equal(finalExam.due, '2027-06-16');
  assert.equal(finalExam.weight, 30);
  const quiz = r.items.find((i) => /Quiz 1/.test(i.title));
  assert.equal(quiz.due, '2027-04-30', 'Week 4 (Friday) from a 5 Apr 2027 term start');
  assert.deepEqual(r.policies.map((p) => p.type).sort(), ['attendance', 'late']);
});

test('CS 240 (English): six items, one with no date, late-work policy kept', () => {
  const r = parseSample('en-data-structures');
  assert.equal(r.items.length, 6);
  assert.equal(r.items.reduce((s, i) => s + i.weight, 0), 100);
  const ps = r.items.find((i) => /Problem sets/.test(i.title));
  assert.equal(ps.due, null);
  assert.equal(ps.weight, 20);
  assert.equal(r.items.find((i) => /Midterm 2/.test(i.title)).due, '2027-06-09');
  assert.ok(r.policies.some((p) => p.type === 'late'));
});

test('経済学入門 (Japanese): 割 weights convert, 月日 dates resolve, weights total 100', () => {
  const r = parseSample('ja-economics-intro');
  assert.equal(r.items.length, 4);
  assert.equal(r.items.reduce((s, i) => s + i.weight, 0), 100);
  const quiz = r.items.find((i) => i.title === '小テスト');
  assert.equal(quiz.weight, 30);
  assert.equal(quiz.confidence, 'low', 'several dates on the 小テスト line should be flagged');
  assert.equal(r.items.find((i) => i.title === '中間レポート').due, '2027-04-23');
  assert.equal(r.items.find((i) => i.title === '期末試験').due, '2027-07-26');
  assert.equal(r.courseName, '経済学入門(Introduction to Economics)');
  assert.ok(r.policies.length >= 2);
});

test('統計学演習Ⅰ (Japanese): 点 with 100点満点, threshold wording ignored, total 100', () => {
  const r = parseSample('ja-statistics-seminar');
  assert.equal(r.items.length, 4);
  assert.equal(r.items.reduce((s, i) => s + i.weight, 0), 100);
  assert.equal(r.items.find((i) => i.title === '中間試験').weight, 20);
  assert.equal(r.items.find((i) => i.title === '中間試験').due, '2027-06-09');
  assert.equal(r.courseName, '統計学演習Ⅰ');
  assert.ok(r.policies.some((p) => p.type === 'attendance'));
});
