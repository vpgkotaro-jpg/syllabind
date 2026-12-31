// Deterministic syllabus parser.
//
// No machine learning and no network: every rule is a regular expression or a
// small function that can be read and tested. The parser returns a course name,
// assessment items (with weights, dates and a confidence flag with reasons) and
// attendance / late-policy lines. Each item keeps the exact source line it came
// from so the user can check it.

import { findDateMentions, findWeekday, resolveWeek, isIso } from './dates.js';
import { prepareLines, UNDECIDED, SEVERAL_WEEKS, NOT_BEFORE, NO_CLASS } from './lines.js';

export const KIND = {
  EXAM: 'exam',
  QUIZ: 'quiz',
  ASSIGNMENT: 'assignment',
  PROJECT: 'project',
  PRESENTATION: 'presentation',
  PARTICIPATION: 'participation',
  ATTENDANCE: 'attendance',
  BONUS: 'bonus',
  OTHER: 'other',
};

export const KIND_LABELS = {
  exam: 'Exam',
  quiz: 'Quiz',
  assignment: 'Assignment',
  project: 'Project',
  presentation: 'Presentation',
  participation: 'Participation',
  attendance: 'Attendance',
  bonus: 'Bonus',
  other: 'Other',
};

/** Convert full-width ASCII (％ ：（） ３０ etc.) and typographic dashes to plain ASCII. */
export function normalizeText(input) {
  return String(input ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .replace(/[‐-―−〜〜∼]/g, '-')
    .replace(/[ ]/g, ' ');
}

const RE = {
  total: /^(?:total|overall|sum|合計|総計|総合)\b|final grade|grade breakdown|成績評価の方法/i,
  due: /\b(due|deadline|submit|submitted|submission date|by|until|closes?)\b|締切|期限|提出|〆切|まで/i,
  assess: /\b(exam|examination|midterm|mid-term|final|quiz|test|assignment|homework|essay|paper|report|project|presentation|participation|attendance|discussion|lab|problem set|reflection|response|bonus|extra credit)(?:s|es|zes)?\b|クイズ|討論|課題|レポート|論文|試験|テスト|期末|中間|小テスト|発表|プレゼン|平常点|出席|参加|演習|宿題|提出物|ボーナス/i,
  late: /\blate\b|late (?:work|submission|assignment)|遅刻|遅れ|遅延|締切後|期限後/i,
  latePenalty: /penalt|deduct|per day|each day|per late|lose|減点|減らし|ペナルティ|控除|1日ごと|一日ごと|1日につき|一日につき/i,
  attendance: /attendance|absen|tardy|出席|欠席|遅刻|無断/i,
  // A percentage or point value that is followed by penalty wording is a deduction, not a grade weight.
  penaltyAfter: /^\s*(?:減点|deduct|deduction|penalt|off\b|per\b|ごと|ずつ|の減点)/i,
  nameLabel: /^\s*(?:course\s*(?:name|title)|course|class|title|科目名|授業名|授業科目|科目)\s*[:：]\s*(.+)$/i,
  thresholdBefore: /(at least|minimum|min\.?|passing|pass|above|or higher|以上|合格|最低|ライン|threshold)[^\d]{0,12}$/i,
  thresholdAfter: /^\s*(?:or (?:above|higher|more|better)|以上|以下|to pass|to get|or better|を超|で合格)/i,
};

const KIND_RULES = [
  [KIND.ATTENDANCE, /attendance|出席|欠席/i],
  [KIND.BONUS, /bonus|extra credit|ボーナス|加点/i],
  [KIND.PARTICIPATION, /participation|discussion|engagement|平常点|参加|発言/i],
  [KIND.PRESENTATION, /presentation|presenting|pitch|発表|プレゼン/i],
  [KIND.QUIZ, /quiz|小テスト|クイズ/i],
  [KIND.PROJECT, /project|プロジェクト|制作/i],
  [KIND.ASSIGNMENT, /assignment|homework|problem set|essay|paper|report|\blab\b|reflection|課題|レポート|論文|宿題|演習|小論文|提出物/i],
  [KIND.EXAM, /exam|examination|midterm|mid-term|\bfinal\b|\btest\b|試験|テスト|期末|中間/i],
];

/** Classify a piece of text (usually an item title) into a kind. Returns null if unknown. */
export function classifyKind(text) {
  for (const [kind, re] of KIND_RULES) if (re.test(text)) return kind;
  return null;
}

/**
 * Extract weight tokens from one line.
 * Returns [{ value, index, end, unit, converted, note }] where value is a percent.
 */
export function extractWeights(line) {
  const found = [];
  const taken = [];
  const push = (index, end, value, unit, extra = {}) => {
    if (taken.some(([a, b]) => index < b && end > a)) return;
    if (isThreshold(line, index, end)) return;
    taken.push([index, end]);
    found.push(Object.assign({ value, index, end, unit, converted: false, note: null }, extra));
  };

  // "15 points out of 20" / "15/20 points"
  for (const m of line.matchAll(/(\d+(?:\.\d+)?)\s*(?:points?|pts?)\s*(?:out of|\/)\s*(\d+(?:\.\d+)?)/gi)) {
    const got = Number(m[1]), max = Number(m[2]);
    if (max > 0) push(m.index, m.index + m[0].length, (got / max) * 100, 'points', { converted: true, note: `${got} of ${max} points converted to a percentage` });
  }
  // "2 x 15%" is two items of 15%: 30% together
  for (const m of line.matchAll(/(?<![\d.])(\d{1,2})\s*[x×*]\s*(\d+(?:\.\d+)?)\s*%/gi)) {
    const total = Number(m[1]) * Number(m[2]);
    if (total <= 100) push(m.index, m.index + m[0].length, total, 'percent', { converted: true, note: `${m[1]} x ${m[2]}% read as ${total}% together` });
  }
  // 15%, 15 %, 15 percent, 15パーセント
  for (const m of line.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent\b|パーセント)/gi)) {
    push(m.index, m.index + m[0].length, Number(m[1]), 'percent');
  }
  // 3割 (Japanese tenths: 3割 = 30%), but not 割合 / 割り当て / 割引 / 割高
  for (const m of line.matchAll(/(\d+(?:\.\d+)?)\s*割(?![りひ引合増減程高])/g)) {
    push(m.index, m.index + m[0].length, Number(m[1]) * 10, '割', { converted: false, note: null });
  }
  // 40点（100点満点）, 40 points — read as a share of the stated maximum, or of 100
  for (const m of line.matchAll(/(\d+(?:\.\d+)?)\s*点(?!数|満)/g)) {
    const after = line.slice(m.index + m[0].length, m.index + m[0].length + 14);
    const max = /^[\s(（]*(\d+(?:\.\d+)?)\s*点満点/.exec(after);
    if (max && Number(max[1]) > 0) {
      const maxVal = Number(max[1]);
      push(m.index, m.index + m[0].length, (Number(m[1]) / maxVal) * 100, '点', { converted: maxVal !== 100, note: `${m[1]} of ${maxVal} points` });
    } else {
      push(m.index, m.index + m[0].length, Number(m[1]), '点', { converted: true, note: `${m[1]}点 read as ${m[1]}% (no maximum stated)` });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

function isThreshold(line, index, end) {
  const before = line.slice(Math.max(0, index - 24), index);
  const after = line.slice(end, end + 16);
  return RE.thresholdBefore.test(before) || RE.thresholdAfter.test(after);
}

function cleanTitle(raw) {
  let t = raw
    .trim()
    .replace(/^\s*(?:[-*•·●]|\d{1,2}[.)])\s+/, '')
    .replace(/^\s*(?:week|wk\.?)\s*\d+\s*[:：-]?\s*/i, '')
    .replace(/^\s*第\s*\d+\s*週\s*[:：-]?\s*/, '')
    .replace(/\s+(?:due|deadline|submit(?:ted)?|by|on|until)\s*$/i, '')
    .replace(/(?:提出|締切|期限|まで|実施|予定)\s*$/, '')
    .replace(/\s計$/, '')
    .replace(/[\s:：\-–—|(（\[【,、;+]+$/, '')
    .replace(/^[\s\-–—|:：]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return t.length > 100 ? t.slice(0, 97) + '...' : t;
}

function makeTitle(line, weights, mentions) {
  let cut = line.length;
  for (const w of weights) cut = Math.min(cut, w.index);
  for (const m of mentions) cut = Math.min(cut, m.index);
  let head = line.slice(0, cut);
  // A weight inside brackets, e.g. "Midterm 1 (worth 15%)", leaves an open bracket: cut before it.
  const open = Math.max(head.lastIndexOf('('), head.lastIndexOf('（'));
  if (open >= 0 && (head.match(/\(/g) || []).length > (head.match(/\)/g) || []).length) head = head.slice(0, open);
  let title = cleanTitle(head);
  if (title.replace(/[^\p{L}\p{N}]/gu, '').length < 2) {
    // The number or date came first (e.g. "15% Essay 1 due Oct 3"): drop those spans instead.
    const spans = [...weights.map((w) => [w.index, w.end]), ...mentions.map((m) => [m.index, m.end])].sort((a, b) => a[0] - b[0]);
    let rest = '';
    let pos = 0;
    for (const [a, b] of spans) {
      rest += line.slice(pos, a) + ' ';
      pos = b;
    }
    rest += line.slice(pos);
    title = cleanTitle(rest.replace(/\(\s*\)/g, ' '));
  }
  return title;
}

function detectName(lines) {
  for (const l of lines.slice(0, 20)) {
    const m = RE.nameLabel.exec(l);
    if (m) return { name: m[1].trim().slice(0, 120), confidence: 'high', line: l };
  }
  for (const l of lines.slice(0, 5)) {
    if (l.length > 90) continue;
    if (/^(grading|assessment|schedule|policies|policy|week\b|office|instructor|textbook|description)/i.test(l)) continue;
    if (/\d+\s*%|\d+\s*割|\d+\s*点/.test(l)) continue;
    if (findDateMentions(l).length) continue;
    // A line that is itself an item or a policy is not a course title.
    if (RE.due.test(l) || RE.late.test(l) || RE.attendance.test(l) || extractWeights(l).length) continue;
    const name = l.replace(/\b(syllabus|course outline)\b/gi, '').replace(/シラバス/g, '').replace(/^\s*[-–—:：]\s*|\s*[-–—:：]\s*$/g, '').trim();
    if (name) return { name: name.slice(0, 120), confidence: 'low', line: l };
  }
  return { name: '', confidence: 'low', line: null };
}

/**
 * Parse syllabus text.
 * opts.termStart: ISO date of the first day of term (used for "Week N" dates).
 * opts.fallbackYear: year for dates written without a year when no term start is set.
 */
export function parseSyllabus(rawText, opts = {}) {
  const termStart = isIso(opts.termStart) ? opts.termStart : null;
  const fallbackYear = opts.fallbackYear || new Date().getFullYear();
  const text = normalizeText(rawText);
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);

  const nameInfo = detectName(lines);
  const items = [];
  const policies = [];
  let counter = 0;

  const rows = prepareLines(lines.filter((l) => l !== nameInfo.line), {
    isAssessment: (t) => RE.assess.test(t),
    hasDate: (t) => findDateMentions(t, { termStart, fallbackYear }).length > 0,
    countWeights: (t) => extractWeights(t).length,
  });

  rows.forEach((row) => {
    const line = row.text;
    if (RE.total.test(line)) return;

    const allWeights = extractWeights(line);
    const weights = allWeights.filter((w) => !RE.penaltyAfter.test(line.slice(w.end, w.end + 14)));
    const penalties = allWeights.length - weights.length;
    const mentions = findDateMentions(line, { termStart, fallbackYear });
    const hasDueCue = RE.due.test(line);
    const assess = RE.assess.test(line);
    const hasLate = RE.late.test(line);

    // 1. Late-work penalties are policies, even when they contain a percentage.
    if (hasLate && (RE.latePenalty.test(line) || (penalties && !weights.length))) {
      policies.push({ type: 'late', text: line });
      return;
    }
    // 2. Attendance wording without a grade weight, or a deduction only, is a policy.
    if (RE.attendance.test(line) && weights.length === 0) {
      if (line.length >= 30 || /[.。:：;!?0-9]/.test(line)) policies.push({ type: 'attendance', text: line });
      return;
    }
    if (penalties && !weights.length) {
      policies.push({ type: 'penalty', text: line });
      return;
    }
    const headingLike = line.length < 30 && !/[.。:：;!?0-9]/.test(line);
    // A row worth 0% is not graded.
    if (weights.length === 1 && weights[0].value === 0) return;
    // 3. A weighted line that names an assessment (or says when it is due) is an item.
    if (weights.length > 0 && (assess || hasDueCue)) {
      items.push(buildItem(++counter, row, weights, mentions, termStart));
      return;
    }
    // 4. An assessment with a date but no stated weight is kept, flagged low.
    if (weights.length === 0 && assess && mentions.length > 0 && !NO_CLASS.test(line)) {
      items.push(buildItem(++counter, row, weights, mentions, termStart));
      return;
    }
    // 5. Plain late-work sentences are policies too.
    if (hasLate && !headingLike) {
      policies.push({ type: 'late', text: line });
    }
  });

  mergeRepeats(items);

  return {
    courseName: nameInfo.name,
    courseNameConfidence: nameInfo.confidence,
    items,
    policies,
    lineCount: lines.length,
  };
}

/**
 * A weight list and a date list often name the same item twice ("Exam 1  20%" ... "Exam 1: Week 5").
 * When exactly one row has only the weight and one has only the date, they become one row to check.
 */
function mergeRepeats(items) {
  const key = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (let j = items.length - 1; j >= 0; j--) {
    const b = items[j];
    if (b.weight !== null) continue;
    const same = items.filter((a) => a !== b && key(a.title) === key(b.title));
    if (same.length !== 1 || same[0].weight === null || same[0].due || same[0].rel) continue;
    const a = same[0];
    a.due = b.due;
    a.rel = b.rel;
    a.source += ` / ${b.source}`;
    a.reasons = [...a.reasons, 'weight and date come from two places in the text'];
    a.confidence = 'low';
    items.splice(j, 1);
  }
}

function buildItem(n, row, weights, mentions, termStart) {
  const line = row.text;
  const reasons = [];
  const weight = (row.weightLast ? weights[weights.length - 1] : weights[0]) || null;
  if (row.weightLast) reasons.push('no % sign in the source: the column adds up to about 100');
  if (row.prose) reasons.push('taken from a sentence: check the name and the date');
  if (weights.length > 1) reasons.push('several percentages on this line: check the weight');
  if (weight) {
    if (weight.converted) reasons.push(weight.note || 'weight converted: check it');
    if (weight.index > 0 && /(?:-|to|~)\s*$/i.test(line.slice(Math.max(0, weight.index - 8), weight.index))) {
      reasons.push('weight looks like a range: check it');
    }
    if (/\beach\b|各|それぞれ/.test(line)) reasons.push('"each" appears: the weight may apply per item');
  } else {
    reasons.push('no weight found');
  }

  // "to be announced" or "weeks 4, 8 and 12" is not one deadline, so no date is filled in.
  let cueDate = pickPrimaryMention(mentions, line);
  if (UNDECIDED.test(line)) {
    reasons.push('the syllabus says the date is not fixed');
    if (NOT_BEFORE.test(line)) cueDate = null;
  } else if (cueDate && cueDate.type === 'week' && SEVERAL_WEEKS.test(line)
    && !RE.due.test(line.slice(Math.max(0, cueDate.index - 30), cueDate.index))) {
    reasons.push('several weeks are listed: no single date');
    cueDate = null;
  }
  let due = null;
  let rel = null;
  if (cueDate) {
    if (mentions.length > 1) reasons.push('several dates on this line: check the due date');
    if (cueDate.type === 'week') {
      rel = { week: cueDate.week, weekday: cueDate.weekday };
      due = termStart ? resolveWeek(termStart, cueDate.week, cueDate.weekday) : null;
      if (!termStart) reasons.push('relative week date: set the term start');
    } else {
      due = cueDate.iso;
      if (cueDate.ambiguous) reasons.push('day and month order unclear (10/3 could be 3 Oct): check');
      if (cueDate.yearAssumed && !termStart) reasons.push('year assumed: set the term start');
    }
  }

  let title = makeTitle(line, weights, mentions) || '(untitled)';
  if (row.prose) {
    title = title
      .replace(/^.*:\s*(?=\S)/, (m) => (RE.assess.test(m) ? m : ''))
      .replace(/^(?:there (?:is|are)|the|your|an?)\s+/i, '')
      .replace(/[,\s]+(?:which\s+)?(?:(?:together|combined)\s+)?(?:(?:is|are|counts?|makes? up|contributes?)(?:\s+(?:worth|for|weighted|together))*|worth|for)$/i, '') || title;
    title = title[0].toUpperCase() + title.slice(1);
  }
  if (row.prose && weight && !RE.assess.test(title)) {
    // "The remaining 20 percent comes from reading responses, due every Sunday"
    const tail = line.slice(weight.end).replace(/^[^\p{L}]*(?:of (?:the|your) (?:\w+ )?(?:grade|mark|total)\s*)?(?:(?:is|comes?) (?:from|for|based on)|goes to|for|on|from)?\s*(?:the\s+)?/iu, '').split(/[,.;(]/)[0];
    if (RE.assess.test(tail)) title = cleanTitle(tail[0].toUpperCase() + tail.slice(1));
  }
  const kind = classifyKind(title) || classifyKind(line) || KIND.OTHER;
  const finalKind = /\bbonus\b|extra credit|ボーナス|加点/i.test(line) ? KIND.BONUS : kind;

  return {
    id: 'p' + n,
    title,
    kind: finalKind,
    weight: weight ? round2(weight.value) : null,
    due,
    rel,
    source: row.source,
    confidence: reasons.length ? 'low' : 'high',
    reasons,
    reviewed: false,
    dueManual: false,
  };
}

function pickPrimaryMention(mentions, line) {
  if (!mentions.length) return null;
  for (const m of mentions) {
    const before = line.slice(Math.max(0, m.index - 30), m.index);
    if (RE.due.test(before)) return m;
  }
  return mentions[0];
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
