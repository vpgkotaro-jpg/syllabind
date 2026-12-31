// UI controller. Builds the DOM with createElement (no innerHTML with user text),
// keeps state in localStorage, and re-renders only the parts that changed so
// keyboard focus is not lost while a user is typing.

import { loadState, saveState, clearState, emptyState } from './storage.js';
import {
  createCourse, courseWarnings, weightSum, heavyClashes, buildTimeline,
  refreshCourseDates, resolveDue, needsCheck, newId, PALETTE, isNum, HEAVY_WEIGHT,
} from './model.js';
import { whatIf, round1 } from './grade.js';
import { buildIcs, buildCsv } from './export.js';
import { askMessage, messageLang, openQuestions } from './ask.js';
import { KIND_LABELS } from './parser.js';
import { formatIsoDate, todayIsoLocal, diffDays, isIso } from './dates.js';
import { SAMPLES } from '../samples/index.js';

const state = loadState();
const ui = {
  calcCourseId: null,
  target: 70,
};
const rowRefs = new Map();

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') {
      // Custom properties (--accent) are ignored by plain assignment, so set them explicitly.
      for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val);
    }
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const $ = (sel) => document.querySelector(sel);

function persist() {
  if (!saveState(state)) toast('Could not save to this browser. Your changes are kept only until you reload the page.');
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

function nextColorIndex() {
  const used = new Set(state.courses.map((c) => c.colorIndex));
  for (let i = 0; i < PALETTE.length; i++) if (!used.has(i)) return i;
  return state.courses.length % PALETTE.length;
}

function describeDue(iso) {
  const n = diffDays(todayIsoLocal(), iso);
  if (n === 0) return 'today';
  if (n > 0) return `in ${n} day${n === 1 ? '' : 's'}`;
  return `${-n} day${n === -1 ? '' : 's'} ago`;
}

// ---------- samples ----------
function renderSampleButtons() {
  const list = $('#sample-list');
  list.replaceChildren(...SAMPLES.map((s) => h('div', { class: 'sample' },
    h('button', {
      type: 'button',
      class: 'sample-btn',
      lang: s.lang === 'ja' ? 'ja' : 'en',
      onclick: () => addSample(s.id),
      'aria-describedby': `desc-${s.id}`,
    },
    h('span', { class: 'sample-lang', text: s.lang === 'ja' ? 'JA' : 'EN' }),
    h('span', { class: 'sample-title', text: s.title })),
    h('p', { class: 'sample-desc', id: `desc-${s.id}`, text: s.blurb }),
  )));
}

function addSample(id) {
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) return;
  const existing = state.courses.find((c) => c.sourceId === id);
  if (existing) {
    toast(`“${existing.name}” is already in your list.`);
    document.getElementById(`course-${existing.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const course = createCourse({
    rawText: sample.text,
    termStart: sample.termStart,
    colorIndex: nextColorIndex(),

  });
  course.sourceId = id;
  state.courses.push(course);
  persist();
  renderAll();
  toast(`Added “${course.name}”: ${course.items.length} items found.`);
  document.getElementById(`course-${course.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- import form ----------
function setImportStatus(message) {
  const el = $('#import-status');
  el.textContent = message;
  el.hidden = !message;
}

function onImportSubmit(event) {
  event.preventDefault();
  const textEl = $('#syllabus-text');
  const text = textEl.value;
  if (!text.trim()) {
    setImportStatus('Paste some syllabus text first, or try a sample.');
    textEl.focus();
    return;
  }
  const termStart = $('#term-start').value;
  const course = createCourse({ rawText: text, termStart, colorIndex: nextColorIndex() });
  state.courses.push(course);
  persist();
  textEl.value = '';
  setImportStatus('');
  renderAll();
  toast(`Added “${course.name}”: ${course.items.length} item${course.items.length === 1 ? '' : 's'} found.`);
  document.getElementById(`course-${course.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById(`course-${course.id}`)?.querySelector('input.course-name')?.focus({ preventScroll: true });
}

// ---------- courses ----------
function checkBadge(item) {
  if (needsCheck(item)) {
    return h('span', { class: 'badge warn', title: (item.reasons || []).join('; ') || 'Check this row', text: 'Check' });
  }
  return h('span', { class: 'badge ok', text: item.reviewed ? 'Checked' : 'OK' });
}

function courseMetaNodes(course) {
  const sum = weightSum(course);
  const ok = Math.abs(sum - 100) < 0.01;
  const warnings = courseWarnings(course);
  const dated = course.items.filter((i) => resolveDue(i, course.termStart)).length;
  const low = course.items.filter(needsCheck).length;
  return [
    h('p', { class: 'meta-line' },
      h('span', { class: `chip ${ok ? 'good' : 'warn'}`, text: `Weights total ${sum}%` }),
      h('span', { class: 'chip', text: `${course.items.length} items` }),
      h('span', { class: 'chip', text: `${dated} dated` }),
      low ? h('span', { class: 'chip warn', text: `${low} to check` }) : null,
      course.termStart ? h('span', { class: 'chip', text: `Term starts ${formatIsoDate(course.termStart, { weekday: undefined })}` }) : h('span', { class: 'chip warn', text: 'No term start set' }),
    ),
    warnings.length
      ? h('ul', { class: 'warn-list', 'aria-label': `Warnings for ${course.name}` },
        warnings.map((w) => h('li', { text: w.message })))
      : h('p', { class: 'muted small', text: 'No warnings for this course.' }),
  ];
}

// The next step after a warning: a message to the instructor listing only the gaps.
function askNodes(course) {
  const message = askMessage(course);
  if (!message) return [];
  const { questions, toCheck } = openQuestions(course);
  const id = `ask-text-${course.id}`;
  const box = h('textarea', { id, class: 'ask-text', readonly: true, lang: messageLang(course), rows: message.split('\n').length + 1, value: message });
  return [h('details', { class: 'ask' },
    h('summary', { text: `Ask the instructor (${questions.length} open question${questions.length === 1 ? '' : 's'})` }),
    toCheck ? h('p', { class: 'ask-check', text: `First confirm the ${toCheck} row${toCheck === 1 ? '' : 's'} marked “Check”. A gap may be a reading mistake by Syllabind, not by the syllabus.` }) : null,
    h('label', { for: id, class: 'muted small', text: 'Message made only from the gaps above. Syllabind does not send it.' }),
    box,
    h('button', {
      type: 'button',
      class: 'btn',
      text: 'Copy message',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(message);
          toast('Message copied. Add your name before you send it.');
        } catch {
          box.focus();
          box.select();
          toast('Could not copy automatically. The text is selected: press Ctrl+C or ⌘C.');
        }
      },
    }),
  )];
}

function refreshAsk(course) {
  const el = document.querySelector(`[data-ask="${course.id}"]`);
  if (!el) return;
  const open = !!el.querySelector('details[open]');
  el.replaceChildren(...askNodes(course));
  if (open && el.firstElementChild) el.firstElementChild.open = true;
}

function renderCourse(course) {
  const headingId = `course-heading-${course.id}`;
  const rows = course.items.map((item, idx) => renderItemRow(course, item, idx));
  const policyItems = course.policies.map((p) => h('li', { text: `${p.type === 'late' ? 'Late work' : p.type === 'attendance' ? 'Attendance' : 'Penalty'}: ${p.text}` }));

  return h('article', {
    class: 'course',
    id: `course-${course.id}`,
    style: { '--accent': course.color.strong, '--tint': course.color.tint },
    'aria-labelledby': headingId,
  },
  h('header', { class: 'course-head' },
    h('span', { class: 'swatch', 'aria-hidden': 'true' }),
    h('h3', { id: headingId, class: 'course-title' },
      h('label', { class: 'sr-only', for: `name-${course.id}`, text: 'Course name' }),
      h('input', {
        type: 'text',
        id: `name-${course.id}`,
        class: 'course-name',
        value: course.name,
        onchange: (e) => {
          course.name = e.target.value.trim() || 'Untitled course';
          e.target.value = course.name;
          persist();
          refreshDerived();
        },
      }),
    ),
    h('div', { class: 'course-actions' },
      h('label', { class: 'inline-field' },
        h('span', { text: 'Term start' }),
        h('input', {
          type: 'date',
          value: course.termStart || '',
          onchange: (e) => {
            course.termStart = isIso(e.target.value) ? e.target.value : '';
            refreshCourseDates(course);
            persist();
            refreshDerived();
          },
        }),
      ),
      h('button', {
        type: 'button',
        class: 'btn ghost danger',
        onclick: () => deleteCourse(course),
        text: 'Delete course',
        'aria-label': `Delete course ${course.name}`,
      }),
    ),
  ),
  h('div', { class: 'meta', 'data-meta': course.id }, courseMetaNodes(course)),
  h('div', { class: 'ask-wrap', 'data-ask': course.id }, askNodes(course)),
  h('div', { class: 'table-wrap' },
    h('table', { class: 'items' },
      h('caption', { class: 'sr-only', text: `Assessment items for ${course.name}` }),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', text: 'Item' }),
        h('th', { scope: 'col', text: 'Type' }),
        h('th', { scope: 'col', text: 'Weight %' }),
        h('th', { scope: 'col', text: 'Due' }),
        h('th', { scope: 'col', text: 'Status' }),
        h('th', { scope: 'col', text: 'Remove' }),
      )),
      h('tbody', { id: `rows-${course.id}` }, rows.length ? rows : [h('tr', {}, h('td', { colspan: 6, class: 'muted', text: 'No items yet. Add one below.' }))]),
    ),
  ),
  h('div', { class: 'course-footer' },
    h('button', { type: 'button', class: 'btn', onclick: () => addItem(course), text: 'Add item' }),
    h('details', { class: 'policies' },
      h('summary', { text: `Policies (${course.policies.length}) and source text` }),
      course.policies.length ? h('ul', {}, policyItems) : h('p', { class: 'muted small', text: 'No attendance or late-work lines were found.' }),
      h('details', { class: 'raw' },
        h('summary', { text: 'Show the pasted text' }),
        h('pre', { class: 'raw-text', tabindex: '0', text: course.rawText || '(no text)' }),
      ),
    ),
  ));
}

function renderItemRow(course, item, idx) {
  const n = idx + 1;
  const dueInput = h('input', {
    type: 'date',
    value: resolveDue(item, course.termStart) || '',
    'aria-label': `Due date, row ${n}`,
    onchange: (e) => {
      item.dueManual = true;
      item.due = isIso(e.target.value) ? e.target.value : null;
      item.reviewed = true;
      persist();
      refreshDerived();
    },
  });
  const checkCell = h('td', { class: 'check-cell' }, checkBadge(item));
  rowRefs.set(item.id, { dueInput, checkCell, course });

  const kindSelect = h('select', {
    'aria-label': `Type, row ${n}`,
    onchange: (e) => {
      item.kind = e.target.value;
      item.reviewed = true;
      persist();
      refreshDerived();
    },
  }, Object.entries(KIND_LABELS).map(([v, label]) => h('option', { value: v, text: label })));
  kindSelect.value = item.kind;

  return h('tr', { 'data-item': item.id, class: needsCheck(item) ? 'row-check' : '' },
    h('td', { class: 'cell-title' },
      h('input', {
        type: 'text',
        value: item.title,
        class: 'title-input',
        'aria-label': `Item name, row ${n}`,
        onchange: (e) => {
          item.title = e.target.value.trim() || item.title;
          e.target.value = item.title;
          item.reviewed = true;
          persist();
          refreshDerived();
        },
      }),
      item.source && item.source !== '(added by hand)'
        ? h('details', { class: 'source' },
          h('summary', { text: 'Source line' }),
          h('q', { class: 'source-line', text: item.source }),
          item.reasons && item.reasons.length ? h('ul', { class: 'reasons' }, item.reasons.map((r) => h('li', { text: r }))) : null,
        )
        : null,
    ),
    h('td', {}, kindSelect),
    h('td', {}, h('input', {
      type: 'number',
      min: '0',
      max: '100',
      step: '0.1',
      value: isNum(item.weight) ? item.weight : '',
      class: 'weight-input',
      'aria-label': `Weight percent, row ${n}`,
      onchange: (e) => {
        const v = e.target.value.trim();
        item.weight = v === '' ? null : Math.max(0, Number(v));
        if (item.weight !== null && !Number.isFinite(item.weight)) item.weight = null;
        item.reviewed = true;
        persist();
        refreshDerived();
      },
    })),
    h('td', {}, dueInput),
    checkCell,
    h('td', {}, h('button', {
      type: 'button',
      class: 'btn ghost small-btn danger',
      'aria-label': `Remove row ${n}: ${item.title}`,
      onclick: () => removeItem(course, item),
      text: 'Remove',
    })),
  );
}

function renderCourses() {
  rowRefs.clear();
  const wrap = $('#courses');
  wrap.replaceChildren(...state.courses.map(renderCourse));
  $('#courses-empty').hidden = state.courses.length > 0;
}

function addItem(course) {
  const item = {
    id: newId('i'),
    title: 'New item',
    kind: 'other',
    weight: null,
    due: null,
    rel: null,
    source: '(added by hand)',
    confidence: 'high',
    reasons: [],
    reviewed: true,
    dueManual: false,
  };
  course.items.push(item);
  persist();
  renderAll();
  const input = document.querySelector(`tr[data-item="${item.id}"] input.title-input`);
  input?.focus();
  input?.select();
}

function removeItem(course, item) {
  course.items = course.items.filter((i) => i.id !== item.id);
  delete course.scores[item.id];
  persist();
  renderAll();
  toast(`Removed “${item.title}”.`);
}

function deleteCourse(course) {
  if (!window.confirm(`Delete “${course.name}” and its items from this browser?`)) return;
  state.courses = state.courses.filter((c) => c.id !== course.id);
  if (ui.calcCourseId === course.id) ui.calcCourseId = null;
  persist();
  renderAll();
  toast('Course deleted.');
}

// Re-render just the derived bits after an edit (keeps focus where the user is).
function refreshDerived() {
  renderGlobalWarnings();
  for (const c of state.courses) {
    const meta = document.querySelector(`[data-meta="${c.id}"]`);
    if (meta) meta.replaceChildren(...courseMetaNodes(c));
    refreshAsk(c);
    for (const it of c.items) {
      const ref = rowRefs.get(it.id);
      if (!ref) continue;
      ref.dueInput.value = resolveDue(it, c.termStart) || '';
      ref.checkCell.replaceChildren(checkBadge(it));
      const row = document.querySelector(`tr[data-item="${it.id}"]`);
      if (row) row.classList.toggle('row-check', needsCheck(it));
    }
  }
  renderTimeline();
  renderCalcCourseOptions();
  renderCalcResults();
}

// ---------- global warnings ----------
function renderGlobalWarnings() {
  const box = $('#global-warnings');
  const clashes = heavyClashes(state.courses);
  const lowCount = state.courses.reduce((n, c) => n + c.items.filter(needsCheck).length, 0);
  const notes = [];
  for (const { a, b, gapDays } of clashes) {
    notes.push(h('li', { class: 'clash' },
      h('strong', { text: 'Heavy deadlines close together. ' }),
      `“${a.title}” (${a.courseName}, ${round1(a.weight)}%) is due ${formatIsoDate(a.due)}, and “${b.title}” (${b.courseName}, ${round1(b.weight)}%) is due ${formatIsoDate(b.due)}: ${gapDays === 0 ? 'the same day' : `${gapDays} day${gapDays === 1 ? '' : 's'} apart`}. Dates only; times are not known.`));
  }
  if (lowCount) {
    notes.push(h('li', { text: `${lowCount} row${lowCount === 1 ? ' needs' : 's need'} checking (marked “Check” below).` }));
  }
  if (!notes.length) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.replaceChildren(
    h('h2', { class: 'sr-only', text: 'Warnings' }),
    h('ul', { class: 'global-list' }, notes),
  );
}

// ---------- timeline ----------
function renderTimeline() {
  const el = $('#timeline');
  if (!state.courses.length) {
    el.replaceChildren(h('p', { class: 'muted', text: 'The timeline appears once a course has items.' }));
    return;
  }
  const { dated, undated } = buildTimeline(state.courses);
  const nodes = [];
  if (!dated.length) {
    nodes.push(h('p', { class: 'muted', text: 'No dated items yet. Add a due date to any row, or set the term start for “Week N” items.' }));
  } else {
    nodes.push(h('ol', { class: 'timeline', 'aria-label': 'Deadlines in date order' },
      dated.map((row) => h('li', {
        class: 'timeline-item',
        style: { '--accent': row.color.strong, '--tint': row.color.tint },
      },
      h('time', { class: 'tl-date', datetime: row.due },
        h('span', { class: 'tl-day', text: formatIsoDate(row.due, { weekday: undefined, month: 'short', day: 'numeric', year: undefined }) }),
        h('span', { class: 'tl-weekday', text: formatIsoDate(row.due, { weekday: 'short', month: undefined, day: undefined, year: undefined }) }),
      ),
      h('div', { class: 'tl-body' },
        h('p', { class: 'tl-title' }, h('span', { class: 'course-tag', text: row.courseName }), ' ', row.title),
        h('p', { class: 'tl-meta' },
          `${KIND_LABELS[row.kind] || 'Other'} · ${isNum(row.weight) ? `${round1(row.weight)}% of grade` : 'weight not set'} · ${describeDue(row.due)}`,
          !row.reviewed && row.confidence === 'low' ? h('span', { class: 'badge warn small-badge', text: 'Check' }) : null,
        ),
      ),
      ))));
  }
  if (undated.length) {
    nodes.push(h('div', { class: 'undated' },
      h('h3', { text: `Without a date (${undated.length})` }),
      h('ul', {}, undated.map((row) => h('li', {
        style: { '--accent': row.color.strong },
      }, h('span', { class: 'course-tag', text: row.courseName }), ` ${row.title}${isNum(row.weight) ? ` (${round1(row.weight)}%)` : ''}`))),
    ));
  }
  el.replaceChildren(...nodes);
}

// ---------- what-if calculator ----------
function calcCourse() {
  let course = state.courses.find((c) => c.id === ui.calcCourseId);
  if (!course) course = state.courses[0] || null;
  if (course) ui.calcCourseId = course.id;
  return course;
}

function renderCalcCourseOptions() {
  const sel = $('#calc-course');
  if (!sel) return;
  const current = calcCourse();
  sel.replaceChildren(...state.courses.map((c) => h('option', { value: c.id, text: c.name })));
  if (current) sel.value = current.id;
}

function renderCalc() {
  const wrap = $('#calc');
  const course = calcCourse();
  if (!course) {
    wrap.replaceChildren(h('p', { class: 'muted', text: 'Add a course to use the calculator.' }));
    return;
  }
  const weighted = course.items.filter((i) => isNum(i.weight));
  const rows = course.items.map((item) => h('tr', {},
    h('th', { scope: 'row', class: 'calc-name', text: item.title }),
    h('td', { text: isNum(item.weight) ? `${round1(item.weight)}%` : 'no weight' }),
    h('td', {}, h('input', {
      type: 'number',
      min: '0',
      max: '100',
      step: '0.1',
      inputmode: 'decimal',
      class: 'score-input',
      value: isNum(course.scores[item.id]) ? course.scores[item.id] : '',
      'aria-label': `Score for ${item.title}, percent out of 100`,
      oninput: (e) => {
        const v = e.target.value.trim();
        if (v === '') delete course.scores[item.id];
        else if (Number.isFinite(Number(v))) course.scores[item.id] = Math.min(100, Math.max(0, Number(v)));
        renderCalcResults();
      },
      onchange: () => persist(),
    })),
  ));

  wrap.replaceChildren(
    h('div', { class: 'calc-controls' },
      h('div', { class: 'field' },
        h('label', { for: 'calc-course', text: 'Course' }),
        h('select', { id: 'calc-course', onchange: (e) => { ui.calcCourseId = e.target.value; renderCalc(); document.getElementById('calc-course')?.focus(); } }),
      ),
      h('div', { class: 'field field-narrow' },
        h('label', { for: 'calc-target', text: 'Target final grade (%)' }),
        h('input', {
          type: 'number', id: 'calc-target', min: '0', max: '100', step: '0.1',
          value: ui.target ?? '',
          oninput: (e) => {
            const v = e.target.value.trim();
            ui.target = v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
            renderCalcResults();
          },
        }),
      ),
    ),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'calc-table' },
        h('caption', { class: 'sr-only', text: `Scores for ${course.name}` }),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col', text: 'Item' }),
          h('th', { scope: 'col', text: 'Weight' }),
          h('th', { scope: 'col', text: 'Your score (0 to 100)' }),
        )),
        h('tbody', {}, rows),
      ),
    ),
    h('p', { class: 'muted small', text: `${weighted.length} of ${course.items.length} items have a weight and count in the calculation. Leave a score blank if the item is not finished yet.` }),
    h('div', { id: 'calc-result', class: 'calc-result', role: 'status', 'aria-live': 'polite' }),
  );
  renderCalcCourseOptions();
  renderCalcResults();
}

function renderCalcResults() {
  const out = $('#calc-result');
  const course = calcCourse();
  if (!out || !course) return;
  const items = course.items.map((it) => ({ weight: isNum(it.weight) ? it.weight : null, score: isNum(course.scores[it.id]) ? course.scores[it.id] : null }));
  const r = whatIf(items, isNum(ui.target) ? ui.target : null);
  const pct = (v) => `${Math.max(0, Math.min(100, v)).toFixed(1)}%`;
  const bar = h('div', { class: 'bar', role: 'img', 'aria-label': `Banked ${round1(r.earned)} points. Open weight ${round1(r.remainingWeight)} percent. ${r.target !== null ? `Target ${r.target} percent.` : ''}` },
    h('div', { class: 'bar-banked', style: { width: pct(r.earned) } }),
    h('div', { class: 'bar-open', style: { width: pct(r.remainingWeight), left: pct(r.earned) } }),
    r.target !== null ? h('div', { class: 'bar-target', style: { left: pct(r.target) }, title: `Target ${r.target}%` }) : null,
  );
  const statusClass = { secured: 'good', possible: 'info', impossible: 'bad', 'no-target': 'muted' }[r.status];
  const headline = {
    secured: 'Target already secured',
    possible: 'Target still possible',
    impossible: 'Target out of reach',
    'no-target': 'Set a target grade',
  }[r.status];
  out.replaceChildren(...[
    h('p', { class: `calc-headline ${statusClass}`, text: headline }),
    h('p', { class: 'calc-message', text: r.message }),
    bar,
    h('dl', { class: 'calc-stats' },
      h('div', {}, h('dt', { text: 'Banked so far' }), h('dd', { text: `${round1(r.earned)} points` })),
      h('div', {}, h('dt', { text: 'Average so far' }), h('dd', { text: r.currentAverage === null ? 'no scores yet' : `${round1(r.currentAverage)}% (of ${round1(r.gradedWeight)}% graded)` })),
      h('div', {}, h('dt', { text: 'Still open' }), h('dd', { text: `${round1(r.remainingWeight)}% of the grade` })),
      h('div', {}, h('dt', { text: 'Lowest final (0 on open items)' }), h('dd', { text: `${round1(r.floor)}%` })),
      h('div', {}, h('dt', { text: 'Highest final (100 on open items)' }), h('dd', { text: `${round1(r.ceiling)}%` })),
      r.status === 'possible' ? h('div', {}, h('dt', { text: 'Average needed on open items' }), h('dd', { text: `${round1(r.neededAverage)}%` })) : null,
    ),
    r.unweighted ? h('p', { class: 'muted small', text: `${r.unweighted} item(s) without a weight are not counted.` }) : null,
    h('p', { class: 'muted small', text: 'Assumes the weights are shares of the final grade, so 100% in total.' }),
  ].filter(Boolean));
}

// ---------- exports ----------
function download(text, filename, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportIcs() {
  const { text, eventCount, undatedCount } = buildIcs(state.courses);
  if (!eventCount) {
    toast('There are no dated items to export yet.');
    return;
  }
  download(text, 'syllabind-deadlines.ics', 'text/calendar;charset=utf-8');
  toast(`Downloaded ${eventCount} event${eventCount === 1 ? '' : 's'}${undatedCount ? `; ${undatedCount} undated item${undatedCount === 1 ? ' was' : 's were'} left out` : ''}.`);
}

function exportCsv() {
  const total = state.courses.reduce((n, c) => n + c.items.length, 0);
  if (!total) {
    toast('There are no items to export yet.');
    return;
  }
  download('﻿' + buildCsv(state.courses), 'syllabind-items.csv', 'text/csv;charset=utf-8');
  toast(`Downloaded ${total} row${total === 1 ? '' : 's'} as CSV.`);
}

// ---------- page wiring ----------
function renderAll() {
  renderGlobalWarnings();
  renderCourses();
  renderTimeline();
  renderCalc();
}

function init() {
  renderSampleButtons();
  renderAll();
  $('#import-form').addEventListener('submit', onImportSubmit);
  $('#syllabus-text').addEventListener('input', () => setImportStatus(''));
  $('#try-sample-cta').addEventListener('click', () => {
    const first = document.querySelector('#sample-list .sample-btn');
    document.getElementById('samples')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    first?.focus({ preventScroll: true });
  });
  $('#export-ics').addEventListener('click', exportIcs);
  $('#export-csv').addEventListener('click', exportCsv);
  $('#clear-all').addEventListener('click', () => {
    if (!state.courses.length) { toast('Nothing to delete.'); return; }
    if (!window.confirm('Delete all courses saved in this browser? This cannot be undone.')) return;
    state.courses = [];
    ui.calcCourseId = null;
    clearState();
    saveState(emptyState());
    renderAll();
    toast('All saved data was deleted.');
  });
}

init();
