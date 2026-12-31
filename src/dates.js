// Date helpers. All calendar arithmetic is done in UTC on ISO strings
// (YYYY-MM-DD) so that the user's time zone never shifts a due date.

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTH_MAP = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

// Regex alternation for month names (matched case-insensitively).
export const MONTH_RE =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const EN_WEEKDAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const JP_WEEKDAY = { 日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6 };

export function monthFromName(name) {
  return MONTH_MAP[String(name).toLowerCase().replace(/\.$/, '')] || null;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidYMD(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function toIso(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  return isValidYMD(y, m, d);
}

export function addDays(iso, n) {
  const t = Date.parse(iso + 'T00:00:00Z') + n * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/** Days from isoA to isoB (positive when B is later). */
export function diffDays(isoA, isoB) {
  return Math.round((Date.parse(isoB + 'T00:00:00Z') - Date.parse(isoA + 'T00:00:00Z')) / DAY_MS);
}

/** 0 = Sunday ... 6 = Saturday. */
export function dowOf(iso) {
  return new Date(Date.parse(iso + 'T00:00:00Z')).getUTCDay();
}

/**
 * Resolve "Week N" (optionally with a weekday) against a term start date.
 * Without a weekday: same weekday as the term start, N-1 weeks later.
 * With a weekday: the day inside the Monday-to-Sunday week that contains
 * the term start, N-1 weeks later.
 */
export function resolveWeek(termStart, week, weekday = null) {
  if (!isIso(termStart) || !Number.isInteger(week) || week < 1) return null;
  if (weekday === null || weekday === undefined) {
    return addDays(termStart, (week - 1) * 7);
  }
  const startDow = dowOf(termStart);
  const mondayOffset = (startDow + 6) % 7; // days back to Monday
  const monday = addDays(termStart, -mondayOffset);
  const dayOffset = (weekday + 6) % 7; // Monday = 0
  return addDays(monday, (week - 1) * 7 + dayOffset);
}

/**
 * Choose the year for a month/day that has no year.
 * With a term start: the first occurrence on or after the term starts (a 30-day grace
 * covers a deadline written just before term). Without one: the fallback year.
 */
export function chooseYear(month, day, termStart, fallbackYear) {
  if (isIso(termStart)) {
    const floor = addDays(termStart, -30);
    const ty = Number(termStart.slice(0, 4));
    const candidates = [ty - 1, ty, ty + 1, ty + 2]
      .filter((y) => isValidYMD(y, month, day))
      .map((y) => toIso(y, month, day))
      .filter((iso) => iso >= floor)
      .sort();
    if (candidates.length) return { iso: candidates[0], assumed: true };
  }
  const y = fallbackYear || new Date().getFullYear();
  return isValidYMD(y, month, day) ? { iso: toIso(y, month, day), assumed: true } : { iso: null, assumed: true };
}

/** Format an ISO date for display, e.g. "Fri, Oct 3, 2027". Uses UTC so no shift. */
export function formatIsoDate(iso, options = {}) {
  if (!isIso(iso)) return '';
  const opts = Object.assign({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }, options);
  return new Intl.DateTimeFormat('en-US', opts).format(new Date(Date.parse(iso + 'T00:00:00Z')));
}

export function todayIsoLocal(now = new Date()) {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Find every date-like mention in one line of (already normalized) text.
 * Returns mentions sorted by position:
 *   { type: 'date', iso, index, end, raw, yearAssumed, ambiguous }
 *   { type: 'week', week, weekday, iso|null, index, end, raw }
 * ctx: { termStart?: ISO, fallbackYear?: number }
 */
export function findDateMentions(text, ctx = {}) {
  const termStart = isIso(ctx.termStart) ? ctx.termStart : null;
  const spans = [];
  const out = [];
  const add = (index, end, mention) => {
    if (spans.some(([a, b]) => index < b && end > a)) return;
    spans.push([index, end]);
    out.push(Object.assign({ index, end, raw: text.slice(index, end) }, mention));
  };

  // 2026-10-03
  for (const m of text.matchAll(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g)) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (isValidYMD(y, mo, d)) {
      add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(y, mo, d), yearAssumed: false, ambiguous: false });
    }
  }
  // 2026/10/03
  for (const m of text.matchAll(/(?<![\d/])(\d{4})\/(\d{1,2})\/(\d{1,2})(?![\d/])/g)) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (isValidYMD(y, mo, d)) {
      add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(y, mo, d), yearAssumed: false, ambiguous: false });
    }
  }
  // 2026年10月3日, 10月3日
  for (const m of text.matchAll(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)) {
    const mo = +m[2], d = +m[3];
    if (m[1]) {
      const y = +m[1];
      if (isValidYMD(y, mo, d)) add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(y, mo, d), yearAssumed: false, ambiguous: false });
    } else {
      const c = chooseYear(mo, d, termStart, ctx.fallbackYear);
      if (c.iso) add(m.index, m.index + m[0].length, { type: 'date', iso: c.iso, yearAssumed: true, ambiguous: false });
    }
  }
  // Oct 3, 2026 / October 3rd / Sept. 30
  const monthDay = new RegExp(`\\b(${MONTH_RE})\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'gi');
  for (const m of text.matchAll(monthDay)) {
    const mo = monthFromName(m[1]);
    const d = +m[2];
    if (!mo) continue;
    if (m[3]) {
      const y = +m[3];
      if (isValidYMD(y, mo, d)) add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(y, mo, d), yearAssumed: false, ambiguous: false });
    } else {
      const c = chooseYear(mo, d, termStart, ctx.fallbackYear);
      if (c.iso) add(m.index, m.index + m[0].length, { type: 'date', iso: c.iso, yearAssumed: true, ambiguous: false });
    }
  }
  // 3 October 2026 / 3rd Oct
  const dayMonth = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})\\.?\\b(?:,?\\s*(\\d{4}))?`, 'gi');
  for (const m of text.matchAll(dayMonth)) {
    const d = +m[1];
    const mo = monthFromName(m[2]);
    if (!mo) continue;
    if (m[3]) {
      const y = +m[3];
      if (isValidYMD(y, mo, d)) add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(y, mo, d), yearAssumed: false, ambiguous: false });
    } else {
      const c = chooseYear(mo, d, termStart, ctx.fallbackYear);
      if (c.iso) add(m.index, m.index + m[0].length, { type: 'date', iso: c.iso, yearAssumed: true, ambiguous: false });
    }
  }
  // 2026/10/03 already handled; 10/3/2026, 10/3, 3/10 (month/day, day/month when unambiguous)
  for (const m of text.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g)) {
    const a = +m[1], b = +m[2];
    let mo, d, ambiguous = false;
    if (a > 12 && b >= 1 && b <= 12) { d = a; mo = b; }
    else if (b > 12 && a >= 1 && a <= 12) { mo = a; d = b; }
    else if (a >= 1 && a <= 12 && b >= 1 && b <= 31) { mo = a; d = b; ambiguous = a !== b && b <= 12; }
    else continue;
    let year = null;
    if (m[3]) year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (year !== null) {
      if (isValidYMD(year, mo, d)) add(m.index, m.index + m[0].length, { type: 'date', iso: toIso(year, mo, d), yearAssumed: false, ambiguous });
    } else {
      const c = chooseYear(mo, d, termStart, ctx.fallbackYear);
      if (c.iso) add(m.index, m.index + m[0].length, { type: 'date', iso: c.iso, yearAssumed: true, ambiguous });
    }
  }
  // Week 5, Wk. 5, 第5週
  for (const m of text.matchAll(/\b(?:week|wk)\.?\s*(\d{1,2})\b|第\s*(\d{1,2})\s*週/gi)) {
    const week = Number(m[1] || m[2]);
    if (!(week >= 1 && week <= 30)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const weekday = findWeekday(after);
    const iso = termStart ? resolveWeek(termStart, week, weekday) : null;
    add(m.index, m.index + m[0].length, { type: 'week', week, weekday, iso });
  }
  return out.sort((x, y) => x.index - y.index);
}

/** Weekday in a short window: "Fri", "(金)", "金曜日". Returns 0-6 or null. */
export function findWeekday(windowText) {
  const en = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/i.exec(windowText);
  if (en) return EN_WEEKDAY[en[1].toLowerCase()];
  const jp = /[（(]\s*([日月火水木金土])\s*[)）]|([日月火水木金土])曜/.exec(windowText);
  if (jp) return JP_WEEKDAY[jp[1] || jp[2]];
  return null;
}
