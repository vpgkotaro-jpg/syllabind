// Export: RFC 5545 iCalendar (.ics) and RFC 4180 CSV. Pure functions, no DOM.

import { resolveDue, weightSum } from './model.js';
import { KIND_LABELS } from './parser.js';

const CRLF = '\r\n';
const enc = new TextEncoder();

/** Escape a TEXT value per RFC 5545 section 3.3.11. */
export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/**
 * Fold a content line so that no physical line exceeds 75 octets (UTF-8).
 * Continuation lines start with one space. Never splits a character.
 */
export function foldIcsLine(line) {
  if (enc.encode(line).length <= 75) return line;
  const chunks = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (currentBytes + b > limit) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
      limit = 74; // the leading space counts toward the 75 octets
    }
    current += ch;
    currentBytes += b;
  }
  if (current) chunks.push(current);
  return chunks.join(CRLF + ' ');
}

function dtstamp(now) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}T${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}Z`;
}

function nextDayCompact(iso) {
  const t = Date.parse(iso + 'T00:00:00Z') + 86400000;
  return new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'course';
}

/** Dated items across all courses, in calendar order. */
export function datedRows(courses) {
  const rows = [];
  for (const c of courses) {
    for (const it of c.items) {
      const due = resolveDue(it, c.termStart);
      if (due) rows.push({ course: c, item: it, due });
    }
  }
  rows.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return rows;
}

/** Build the .ics text. Items without a due date are skipped (counted in the result). */
export function buildIcs(courses, { now = new Date(), calName = 'Syllabind deadlines' } = {}) {
  const rows = datedRows(courses);
  const undatedCount = courses.reduce((n, c) => n + c.items.length, 0) - rows.length;
  const stamp = dtstamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Syllabind//Syllabus deadlines//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];
  for (const { course, item, due } of rows) {
    const weightText = isNum(item.weight) ? `${round(item.weight)}% of the final grade` : 'not set';
    const desc = [
      `Course: ${course.name}`,
      `Item: ${item.title}`,
      `Type: ${KIND_LABELS[item.kind] || 'Other'}`,
      `Weight: ${weightText}`,
      `Source line: ${item.source}`,
      item.confidence === 'low' && !item.reviewed ? 'Note: parsed with low confidence, check the due date.' : '',
      'Made with Syllabind (nothing leaves the browser).',
    ].filter(Boolean).join('\n');
    const summary = isNum(item.weight)
      ? `[${course.name}] ${item.title} (${round(item.weight)}%)`
      : `[${course.name}] ${item.title}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:syllabind-${slug(course.id)}-${slug(item.id)}@syllabind.invalid`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${due.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${nextDayCompact(due)}`,
      'TRANSP:TRANSPARENT',
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      `CATEGORIES:${escapeIcsText(KIND_LABELS[item.kind] || 'Other')}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  const text = lines.map(foldIcsLine).join(CRLF) + CRLF;
  return { text, eventCount: rows.length, undatedCount };
}

const CSV_HEADER = ['course', 'item', 'type', 'weight_percent', 'due_date', 'confidence', 'checked_by_you', 'source_line'];

/** Escape one CSV cell (RFC 4180). Text starting with = + - @ is neutralised against spreadsheet formulas. */
export function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** CSV for every item of every course (undated items included with an empty due_date). */
export function buildCsv(courses) {
  const out = [CSV_HEADER.join(',')];
  for (const c of courses) {
    for (const it of c.items) {
      const due = resolveDue(it, c.termStart) || '';
      out.push([
        c.name,
        it.title,
        KIND_LABELS[it.kind] || 'Other',
        isNum(it.weight) ? round(it.weight) : '',
        due,
        it.confidence,
        it.reviewed ? 'yes' : 'no',
        it.source,
      ].map(csvCell).join(','));
    }
  }
  return out.join(CRLF) + CRLF;
}

export function courseWeightTotal(course) {
  return weightSum(course);
}

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function round(n) {
  return Math.round(n * 100) / 100;
}
