// Course model: creating courses from parsed text, resolving dates, warnings and the merged timeline.

import { parseSyllabus, KIND } from './parser.js';
import { resolveWeek, isIso, diffDays } from './dates.js';

export const PALETTE = [
  { name: 'Teal', strong: '#0f766e', tint: '#ccfbf1' },
  { name: 'Indigo', strong: '#4338ca', tint: '#e0e7ff' },
  { name: 'Amber', strong: '#b45309', tint: '#fef3c7' },
  { name: 'Rose', strong: '#be123c', tint: '#ffe4e6' },
  { name: 'Green', strong: '#15803d', tint: '#dcfce7' },
  { name: 'Sky', strong: '#0369a1', tint: '#e0f2fe' },
  { name: 'Purple', strong: '#7e22ce', tint: '#f3e8ff' },
  { name: 'Slate', strong: '#334155', tint: '#e2e8f0' },
];

export const HEAVY_WEIGHT = 15;
export const CLASH_WINDOW_DAYS = 2;
const WEIGHT_EPS = 0.01;

let idCounter = 0;
export function newId(prefix = 'c') {
  idCounter += 1;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function colorFor(index) {
  return PALETTE[index % PALETTE.length];
}

/** Build a course object from raw syllabus text. */
export function createCourse({ rawText, termStart = '', colorIndex = 0, name = '', fallbackYear } = {}) {
  const parsed = parseSyllabus(rawText || '', {
    termStart: isIso(termStart) ? termStart : null,
    fallbackYear,
  });
  const items = parsed.items.map((it) => Object.assign({}, it, { id: newId('i') }));
  const course = {
    id: newId('c'),
    name: (name || parsed.courseName || 'Untitled course').trim(),
    nameConfidence: parsed.courseNameConfidence,
    color: colorFor(colorIndex),
    colorIndex,
    termStart: isIso(termStart) ? termStart : '',
    rawText: rawText || '',
    items,
    policies: parsed.policies,
    scores: {},
    createdAt: new Date().toISOString(),
  };
  refreshCourseDates(course);
  return course;
}

/** Due date for an item: a manual date wins; relative weeks resolve against the course term start. */
export function resolveDue(item, termStart) {
  if (item.dueManual) return item.due || null;
  if (item.rel) return isIso(termStart) ? resolveWeek(termStart, item.rel.week, item.rel.weekday) : null;
  return item.due || null;
}

/** Recompute automatic due dates after the term start changes. */
export function refreshCourseDates(course) {
  for (const it of course.items) {
    if (!it.dueManual && it.rel) it.due = resolveDue(it, course.termStart);
  }
  return course;
}

export function weightSum(course) {
  return round2(course.items.filter((i) => i.kind !== KIND.BONUS && isNum(i.weight)).reduce((s, i) => s + i.weight, 0));
}

export function courseWarnings(course) {
  const out = [];
  if (course.items.length === 0) {
    out.push({ type: 'empty', message: 'No assessment items were found. Add rows by hand or check the pasted text.' });
    return out;
  }
  const sum = weightSum(course);
  const unweighted = course.items.filter((i) => !isNum(i.weight)).length;
  if (Math.abs(sum - 100) > WEIGHT_EPS) {
    const extra = unweighted ? ` (${unweighted} item${unweighted > 1 ? 's have' : ' has'} no weight yet)` : '';
    out.push({ type: 'weights', message: `Weights add up to ${sum}%, not 100%${extra}.` });
  }
  for (const it of course.items) {
    if (!isNum(it.weight)) out.push({ type: 'noweight', itemId: it.id, message: `"${it.title}" has no weight.` });
    if (!resolveDue(it, course.termStart)) {
      const why = it.rel && !course.termStart ? 'set the term start to date it' : 'no due date found';
      out.push({ type: 'nodate', itemId: it.id, message: `"${it.title}": ${why}.` });
    }
  }
  return out;
}

/** Heavy deadlines (>= HEAVY_WEIGHT) that fall within CLASH_WINDOW_DAYS of each other, across courses. */
export function heavyClashes(courses, threshold = HEAVY_WEIGHT, windowDays = CLASH_WINDOW_DAYS) {
  const heavy = [];
  for (const c of courses) {
    for (const it of c.items) {
      const due = resolveDue(it, c.termStart);
      if (due && isNum(it.weight) && it.weight >= threshold && it.kind !== KIND.BONUS) {
        heavy.push({ courseId: c.id, courseName: c.name, color: c.color, itemId: it.id, title: it.title, weight: it.weight, due });
      }
    }
  }
  heavy.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const pairs = [];
  for (let i = 0; i < heavy.length; i++) {
    for (let j = i + 1; j < heavy.length; j++) {
      const a = heavy[i], b = heavy[j];
      const gap = Math.abs(diffDays(a.due, b.due));
      if (gap > windowDays) break;
      if (a.courseId === b.courseId && a.itemId === b.itemId) continue;
      pairs.push({ a, b, gapDays: gap });
    }
  }
  return pairs;
}

/** All dated items across courses, sorted by date then weight. Undated items are returned separately. */
export function buildTimeline(courses) {
  const dated = [];
  const undated = [];
  for (const c of courses) {
    for (const it of c.items) {
      const due = resolveDue(it, c.termStart);
      const row = {
        courseId: c.id,
        courseName: c.name,
        color: c.color,
        itemId: it.id,
        title: it.title,
        kind: it.kind,
        weight: it.weight,
        due,
        confidence: it.confidence,
        reviewed: !!it.reviewed,
      };
      (due ? dated : undated).push(row);
    }
  }
  dated.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : (b.weight || 0) - (a.weight || 0)));
  return { dated, undated };
}

export function needsCheck(item) {
  return item.confidence === 'low' && !item.reviewed;
}

export function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
