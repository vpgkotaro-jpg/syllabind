// iCalendar (RFC 5545) and CSV output checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeIcsText, foldIcsLine, buildIcs, buildCsv, csvCell, datedRows } from '../src/export.js';
import { createCourse } from '../src/model.js';
import { SAMPLES } from '../samples/index.js';

const enc = new TextEncoder();
const bytes = (s) => enc.encode(s).length;

/** Undo RFC 5545 line folding: a CRLF followed by one space joins to the previous line. */
function unfold(text) {
  return text.replace(/\r\n /g, '').split('\r\n').filter((l) => l !== '');
}

function sampleCourses() {
  return SAMPLES.map((s, i) => createCourse({ rawText: s.text, termStart: s.termStart, colorIndex: i, fallbackYear: 2027 }));
}

test('escapeIcsText escapes backslash, semicolon, comma and newline', () => {
  assert.equal(escapeIcsText('a\\b;c,d\ne'), 'a\\\\b\\;c\\,d\\ne');
  assert.equal(escapeIcsText('line1\r\nline2'), 'line1\\nline2');
});

test('escapeIcsText turns null/undefined into empty text', () => {
  assert.equal(escapeIcsText(null), '');
  assert.equal(escapeIcsText(undefined), '');
});

test('foldIcsLine leaves short lines alone', () => {
  assert.equal(foldIcsLine('SUMMARY:short'), 'SUMMARY:short');
});

test('foldIcsLine: every physical line is at most 75 octets and unfolding restores the text', () => {
  const long = 'DESCRIPTION:' + 'abcdefghij'.repeat(30);
  const folded = foldIcsLine(long);
  const parts = folded.split('\r\n');
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(bytes(p) <= 75, `line too long: ${bytes(p)} octets`);
  for (const p of parts.slice(1)) assert.ok(p.startsWith(' '));
  assert.equal(parts[0] + parts.slice(1).map((p) => p.slice(1)).join(''), long);
});

test('foldIcsLine never splits a multi-byte character (Japanese text)', () => {
  const text = 'SUMMARY:' + '経済学入門の期末試験の成績評価について'.repeat(6);
  const folded = foldIcsLine(text);
  const parts = folded.split('\r\n');
  for (const p of parts) {
    assert.ok(bytes(p) <= 75, `octets ${bytes(p)} in "${p}"`);
    // A broken character would produce U+FFFD when decoded again.
    assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(enc.encode(p)), p);
  }
  assert.equal(parts[0] + parts.slice(1).map((p) => p.slice(1)).join(''), text);
});

test('buildIcs output is CRLF-only with a valid calendar envelope', () => {
  const { text } = buildIcs(sampleCourses(), { now: new Date('2026-12-18T09:30:00Z') });
  assert.ok(!/(^|[^\r])\n/.test(text), 'every line break must be CRLF');
  assert.ok(text.endsWith('\r\n'));
  const lines = unfold(text);
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines[lines.length - 1], 'END:VCALENDAR');
  assert.ok(lines.includes('VERSION:2.0'));
  assert.ok(lines.includes('PRODID:-//Syllabind//Syllabus deadlines//EN'));
});

test('buildIcs: every physical line is at most 75 octets', () => {
  const { text } = buildIcs(sampleCourses());
  for (const line of text.split('\r\n')) assert.ok(bytes(line) <= 75, `too long: ${line}`);
});

test('buildIcs: one VEVENT per dated item, all-day, with UID, DTSTAMP and the weight in DESCRIPTION', () => {
  const courses = sampleCourses();
  const expected = datedRows(courses).length;
  const { text, eventCount, undatedCount } = buildIcs(courses, { now: new Date('2026-12-18T09:30:00Z') });
  const lines = unfold(text);
  const events = lines.filter((l) => l === 'BEGIN:VEVENT').length;
  assert.equal(events, expected);
  assert.equal(eventCount, expected);
  assert.equal(lines.filter((l) => l === 'END:VEVENT').length, expected);
  assert.equal(undatedCount, courses.reduce((n, c) => n + c.items.length, 0) - expected);
  assert.equal(lines.filter((l) => l.startsWith('UID:')).length, expected);
  assert.equal(lines.filter((l) => l.startsWith('DTSTAMP:20261218T093000Z')).length, expected);
  assert.equal(lines.filter((l) => /^DTSTART;VALUE=DATE:\d{8}$/.test(l)).length, expected);
  assert.equal(lines.filter((l) => /^DTEND;VALUE=DATE:\d{8}$/.test(l)).length, expected);
  assert.ok(lines.some((l) => /^DESCRIPTION:.*Weight: 15% of the final grade/.test(l)));
});

test('buildIcs: DTEND is the day after DTSTART (all-day events)', () => {
  const c = createCourse({ rawText: 'Essay 1 (15%) due 2027-12-31', termStart: '', colorIndex: 0, fallbackYear: 2027 });
  const { text } = buildIcs([c]);
  const lines = unfold(text);
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20271231'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20280101'), 'DTEND must roll over the year');
});

test('buildIcs: UIDs are unique across events', () => {
  const { text } = buildIcs(sampleCourses());
  const uids = unfold(text).filter((l) => l.startsWith('UID:'));
  assert.equal(new Set(uids).size, uids.length);
});

test('buildIcs: special characters in titles are escaped in SUMMARY', () => {
  const c = createCourse({ rawText: 'Essay: draft, revisions; final (15%) due 2027-05-14', termStart: '', colorIndex: 0, fallbackYear: 2027, name: 'Writing, Rhetoric; Lab' });
  const { text } = buildIcs([c]);
  const summary = unfold(text).find((l) => l.startsWith('SUMMARY:'));
  assert.ok(summary.includes('Writing\\, Rhetoric\\; Lab'), summary);
});

test('buildIcs: a low-confidence item carries a note in DESCRIPTION', () => {
  const c = createCourse({ rawText: 'Quiz 1 (10%) due 10/3', termStart: '2027-04-05', colorIndex: 0, fallbackYear: 2027 });
  const { text } = buildIcs([c]);
  assert.ok(unfold(text).some((l) => l.includes('parsed with low confidence')));
});

test('buildIcs: no dated items gives an empty calendar', () => {
  const c = createCourse({ rawText: 'Participation 5%', termStart: '', colorIndex: 0, fallbackYear: 2027 });
  const { eventCount, undatedCount, text } = buildIcs([c]);
  assert.equal(eventCount, 0);
  assert.equal(undatedCount, 1);
  assert.ok(!text.includes('BEGIN:VEVENT'));
});

test('csvCell quotes commas, quotes and newlines (RFC 4180)', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('x\ny'), '"x\ny"');
  assert.equal(csvCell(null), '');
});

test('csvCell neutralises spreadsheet formulas', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('@cmd'), "'@cmd");
});

test('buildCsv: header plus one row per item, CRLF line endings', () => {
  const courses = sampleCourses();
  const csv = buildCsv(courses);
  const rows = csv.split('\r\n').filter(Boolean);
  const total = courses.reduce((n, c) => n + c.items.length, 0);
  assert.equal(rows.length, total + 1);
  assert.equal(rows[0], 'course,item,type,weight_percent,due_date,confidence,checked_by_you,source_line');
  assert.ok(!csv.includes('﻿'), 'BOM is added by the app, not the builder');
});
