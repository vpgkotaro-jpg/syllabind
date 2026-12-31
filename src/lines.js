// Rebuilds the lines a parser needs from the shapes that copying out of a PDF leaves behind:
//   - a table copied one cell per line
//   - a weight column with no % sign
//   - one long sentence that holds several weights
// Each result keeps `source`, the text as the student pasted it.

const TOTAL = /^(?:total|overall|sum|合計|総計|計)(?![\p{L}])/iu;
const PERCENT = /\d\s*(?:%|percent\b|パーセント|割(?![りひ引合増減程高]))/i;
const BARE = /^(.*\S)\s+(\d{1,3}(?:\.\d+)?)(\s*\([^()]*\))?$/;
const NUMBER_ONLY = /^\d{1,3}(?:\.\d+)?\s*%?$/;
const near100 = (n) => n >= 90 && n <= 105;

export function prepareLines(lines, { isAssessment, hasDate, countWeights }) {
  let rows = lines.map((l) => ({ text: l, source: l }));
  rows = joinCells(rows, isAssessment, hasDate);
  rows = addMissingPercent(rows, isAssessment);
  return rows.flatMap((r) => splitProse(r, isAssessment, countWeights));
}

/** "Midterm exam" / "30" / "Week 7" on three lines -> one row. Needs two or more such groups. */
function joinCells(rows, isAssessment, hasDate) {
  const starts = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const t = rows[i].text;
    if (t.length <= 60 && isAssessment(t) && !PERCENT.test(t) && NUMBER_ONLY.test(rows[i + 1].text)) starts.push(i);
  }
  if (starts.length < 2) return rows;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (!starts.includes(i)) { out.push(rows[i]); continue; }
    const cells = [rows[i].source, rows[i + 1].source];
    let text = `${rows[i].text}\t${rows[i + 1].text.replace(/\s*%$/, '')}%`;
    i += 1;
    const next = rows[i + 1];
    if (next && !starts.includes(i + 1) && !TOTAL.test(next.text) && (hasDate(next.text) || UNDECIDED.test(next.text))) {
      text += `\t${next.text}`;
      cells.push(next.source);
      i += 1;
    }
    out.push({ text, source: cells.join(' / ') });
  }
  return out;
}

/** Three or more neighbouring rows that end in a plain number and add up to about 100. */
function addMissingPercent(rows, isAssessment) {
  const out = rows.slice();
  let run = [];
  const close = () => {
    const sum = run.reduce((s, r) => s + r.n, 0);
    if (run.length >= 3 && near100(sum) && run.some((r) => isAssessment(r.title))) {
      for (const r of run) out[r.i] = { text: `${r.title}${r.tail}\t${r.n}%`, source: rows[r.i].source, weightLast: true };
    }
    run = [];
  };
  rows.forEach((r, i) => {
    const m = !PERCENT.test(r.text) && !TOTAL.test(r.text) && BARE.exec(r.text);
    if (m && Number(m[2]) <= 100) run.push({ i, title: m[1], n: Number(m[2]), tail: m[3] || '' });
    else close();
  });
  close();
  return out;
}

/** A sentence with several weights becomes one row per weight; a long paragraph is cut into sentences. */
function splitProse(row, isAssessment, countWeights) {
  if (countWeights(row.text) < 1 || row.text.length < 60) return [row];
  const sentences = row.text.split(/(?<=[a-z)%0-9]{2}\.)\s+(?=[A-Z])|(?<=。)|;\s+/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const s of sentences) {
    const parts = s.split(/,?\s+and\s+(?=the\b|an?\b|\w+ (?:is|are|counts?)\b)|,\s+(?!(?:which|where|with|due|on|in)\b)|、/i);
    // Glue a part without its own weight and assessment word back on to its neighbour.
    const glued = [];
    for (const p of parts) {
      const complete = countWeights(p) > 0 && isAssessment(p);
      const last = glued[glued.length - 1];
      if (last && (!complete || !last.complete)) { last.text += `, ${p}`; last.complete = last.complete || complete; } else glued.push({ text: p, complete });
    }
    if (glued.length > 1 && glued.every((g) => g.complete)) out.push(...glued.map((g) => g.text));
    else out.push(s);
  }
  return out.length > 1 ? out.map((text) => ({ text, source: text, prose: true })) : [{ ...row, prose: sentences.length === 1 && row.text.length > 90 }];
}

/** The line says the date is not fixed yet. */
export const UNDECIDED = /\bTBA\b|\bTBD\b|to be (?:announced|decided|determined|confirmed)|not (?:yet )?(?:posted|announced|set|fixed)|未定|調整中|後日|別途(?:連絡|指示|案内)/i;

/** "weeks 4, 8 and 12", "第7週・第12週": the item recurs, so there is no single date. */
export const SEVERAL_WEEKS = /\bweeks?\s*\d+\s*(?:,|and|&|-|to|through)\s*(?:and\s*)?(?:week\s*)?\d+|第\s*\d+\s*(?:週)?\s*[・、,\-~と]\s*第?\s*\d+\s*週/i;

/** The date only says "not before": "第13週以降で調整中", "after week 12, TBA". */
export const NOT_BEFORE = /以降|\bafter\b|or later/i;

/** Days without class are not deadlines. */
export const NO_CLASS = /\bno (?:class|lecture|school)|\b(?:break|holiday|vacation)\b|休講|祝日|休日|休み/i;
