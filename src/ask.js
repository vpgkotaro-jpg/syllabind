// The question a syllabus leaves open, written as a message the student can send.
//
// Every line comes from a gap in the course as it stands now (after the student's
// own corrections). Nothing is guessed: if a course has no gaps, there is no message.

import { KIND } from './parser.js';
import { isNum, needsCheck, resolveDue, weightSum } from './model.js';

const NO_DATE_NEEDED = new Set([KIND.PARTICIPATION, KIND.ATTENDANCE]);

/** Japanese syllabus text (any kana) gets a Japanese message. */
export function messageLang(course) {
  return /[\u3041-\u3096\u30a1-\u30fa]/.test(`${course.rawText || ''}${course.name || ''}`) ? 'ja' : 'en';
}

/** The open questions in a course. `toCheck` counts rows the student has not confirmed yet. */
export function openQuestions(course) {
  const out = [];
  if (!course.items.length) return { questions: out, toCheck: 0 };
  const unweighted = course.items.filter((i) => !isNum(i.weight));
  for (const it of unweighted) out.push({ type: 'weight', title: it.title });
  for (const it of course.items) {
    // "Week 5" with no term start is for the student to fill in, not a question for the instructor.
    if (resolveDue(it, course.termStart) || it.rel || NO_DATE_NEEDED.has(it.kind)) continue;
    out.push({ type: 'date', title: it.title });
  }
  const sum = weightSum(course);
  // With a missing weight the total is expected to be off, so it is not a second question.
  if (!unweighted.length && Math.abs(sum - 100) > 0.01) {
    out.push({
      type: 'total',
      sum,
      parts: course.items.filter((i) => i.kind !== KIND.BONUS).map((i) => ({ title: i.title, weight: i.weight })),
    });
  }
  if (!course.policies.some((p) => p.type === 'late')) out.push({ type: 'late' });
  return { questions: out, toCheck: course.items.filter(needsCheck).length };
}

const EN = {
  weight: (q) => `How much of the final grade is "${q.title}" worth? I could not find a weight.`,
  date: (q) => `When is "${q.title}" due (or held)? I could not find a date.`,
  total: (q) => `The weights I found add up to ${q.sum}%, not 100% (${q.parts.map((p) => `${p.title} ${p.weight}%`).join(', ')}). Which part should I correct?`,
  late: () => 'Is there a rule for late work? I could not find one.',
};
const JA = {
  weight: (q) => `「${q.title}」は成績の何％にあたりますか。配点の記載を見つけられませんでした。`,
  date: (q) => `「${q.title}」の締切（実施日）はいつですか。日付の記載を見つけられませんでした。`,
  total: (q) => `配点を合計すると${q.sum}％になり、100％になりません（${q.parts.map((p) => `${p.title} ${p.weight}％`).join('、')}）。正しい配点を教えていただけますか。`,
  late: () => '提出が遅れた場合の扱いは決まっていますか。記載を見つけられませんでした。',
};

/** The message text, or '' when the syllabus leaves nothing open. */
export function askMessage(course, lang = messageLang(course)) {
  const { questions } = openQuestions(course);
  if (!questions.length) return '';
  const say = lang === 'ja' ? JA : EN;
  const lines = questions.map((q, i) => `${i + 1}. ${say[q.type](q)}`).join('\n');
  return lang === 'ja'
    ? `件名：「${course.name}」シラバスについての質問\n\n「${course.name}」を履修している[氏名]です。\nシラバスを読んで、次の点が分かりませんでした。\n\n${lines}\n\nお忙しいところ恐れ入りますが、教えていただけますと幸いです。\n[氏名・学籍番号]`
    : `Subject: Question about the ${course.name} syllabus\n\nHello,\n\nI am taking ${course.name}. I read the syllabus and could not work out the following:\n\n${lines}\n\nThank you for your help.\n[Your name, student ID]`;
}
