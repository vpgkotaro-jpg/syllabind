# Syllabind

Syllabind turns the messy copy-pasted text of a university syllabus into a deadline timeline you can trust, with the weights of each assessment, warnings when something looks wrong, a what-if grade calculator and calendar export. It runs entirely in the browser.

**The problem.** Syllabi arrive as PDFs or web pages. Copying them out gives a jumble of grading tables, schedule lines and policy sentences. Students lose track of which deadline is coming next and how much each assignment is worth, and two heavy deadlines often land in the same week without anyone noticing.

**Privacy.** Nothing leaves your browser. There are no network requests, no accounts, no API keys and no analytics. Courses are saved only in this browser's `localStorage`, and "Delete all saved data" clears them.

## What it does

1. **Paste or sample.** Paste syllabus text in English or Japanese, or load one of four bundled samples (two English, two Japanese). Each sample adds a course in one click.
2. **Parse.** A deterministic parser finds the course name, every assessment with its weight (`%`, `割`, `点`, "percent", "points out of"), its due date (`Oct 3`, `10/3`, `2026-10-03`, `10月3日`, `Week 5 (Fri)`, `第9週`), and the attendance and late-work policies.
3. **Check.** Each row keeps the exact source line it came from and a confidence flag (`OK` or `Check`) with reasons. Every field is editable inline: name, type, weight, due date, and removal. Edited rows are marked `Checked`.
4. **Warn.** Weights not adding up to 100%, items with no weight or no date, and two heavy deadlines (15% or more) within 48 hours of each other across all loaded courses.
5. **Timeline.** One date-sorted list across all courses, colour-coded per course, with undated items listed separately.
6. **What-if calculator.** Enter scores for finished items. It shows what is banked, the current average, the lowest and highest possible final grade, and the average needed on the remaining items to reach a target. It says clearly when the target is already secured or out of reach.
7. **Ask the instructor.** When the syllabus leaves something open (a missing weight, a missing date, weights that do not add up, no late rule), Syllabind writes a short message that asks only that, in the language of the syllabus. You copy it and send it yourself. Correcting a row removes its question.
8. **Export.** An `.ics` calendar file (RFC 5545: CRLF line endings, 75-octet folding, escaped text, UID and DTSTAMP, all-day `VALUE=DATE` events, weight in the description) and a CSV of every item (UTF-8 with a BOM, so Japanese opens correctly in Excel).

## How to run

The app is plain HTML, CSS and ES modules with no build step and no dependencies.

Serve the folder with any static server, then open the address it prints:

```sh
cd syllabind
python3 -m http.server 8000      # or: npx serve .
# open http://localhost:8000
```

**Opening `index.html` by double-clicking does not work in Chrome (or other Chromium browsers such as Edge).** Those browsers refuse to load ES modules from `file://` addresses, so the samples and buttons will not appear. The page shows a notice in that case. Firefox may allow it, but this was not tested.

To run the tests (Node 20 or newer, no install step):

```sh
node --test tests/
```

`npm test` runs the same thing. `tests/index.js` is the entry point, because Node 21 and later no longer accept a bare directory argument.

## How well it reads a syllabus it has not seen

24 fictional syllabi (12 English, 12 Japanese; one third tidy, one third messy, one third hard) were written with their answers by a separate AI agent that was not shown the parser. Twelve were used to improve the parser. The other twelve were kept aside and measured once, on 30 December 2026.

| Graded items with the right weight and the right date | Before | After |
|---|---|---|
| 12 syllabi used for improvement | 27 of 53 | 51 of 53 |
| **12 syllabi kept aside** | 30 of 53 | **38 of 53 (72%)** |

On the twelve kept aside, 10 of 53 items were not found at all and 4 rows were added that are not graded items. The 5 items that were found with a wrong weight or date were all marked "Check". So read the table against your syllabus before you rely on it. These are invented syllabi, not real ones from students.

## How the parser works

Before the steps below, `src/lines.js` rebuilds rows from three shapes that copying leaves behind: a table copied one cell per line, a weight column without a `%` sign (only if it adds up to about 100), and one sentence that holds several weights. Rows rebuilt from a sentence or a plain column are marked "Check".


The parser is `src/parser.js`. It uses regular expressions and small functions only: no machine learning and no network. Its behaviour is fully described by the tests in `tests/`.

1. **Normalise.** Full-width characters (`％`, `：`, `（）`, `３０`) become ASCII, and dashes and wave-dashes become `-`.
2. **Name.** A line labelled `Course:`, `科目名：`, `授業名：` and similar wins. Otherwise the first short line that is not an item or policy is used, with low confidence.
3. **Classify each line.**
   - A line about a late penalty, or any weight followed by penalty wording (`減点`, `per day`, `deduction`), becomes a **late** or **penalty** policy.
   - Attendance wording with no weight becomes an **attendance** policy.
   - A line with a weight and an assessment word (exam, quiz, essay, report, 試験, 課題, 出席, …) or a due-date cue (`due`, `提出`, `締切`) becomes an **item**.
   - An assessment with a date but no weight is kept with low confidence.
   - Totals, grade boundaries, pass marks and threshold wording (`at least 50% to pass`, `以上`) are ignored.
4. **Weights.** `15%` and `15 percent` are read directly. `3割` becomes 30%. `40点（100点満点）` becomes 40% of the stated maximum. `150 points out of 500` becomes 30% and is flagged. The first weight on a line wins and a second one is flagged.
5. **Dates.** ISO, slash, `Oct 3`, `3 October 2026`, `10月3日`, ordinals and `Sept.` are all recognised. A date with no year takes the first occurrence on or after the term start (with a 30-day grace), or the current year if no term start is set. `10/3` and `3/10` are read as month/day and flagged, because day/month order is ambiguous. `Week N` (or `第N週`) resolves against the course's term start, with an optional weekday (`Fri`, `金`) counted in a Monday-to-Sunday week.
6. **Due date choice.** If several dates appear on a line, the one after a cue word (`due`, `by`, `提出`) is preferred, and the line is flagged.
7. **Title.** The text before the weight or date, with bullets, `Week N:` prefixes, unclosed brackets and trailing `due` or `提出` removed.
8. **Kind.** Bonus, attendance, participation, presentation, quiz, project, assignment, exam, or other, from the title first and then the line.

Each item has `confidence: "high" | "low"` and a list of `reasons`. Low means something was guessed or converted, and the UI shows the reasons in the row.

## Limits

- **It is a heuristic parser.** Unusual phrasing, tables split across lines, or a weight written in words only ("worth a quarter") can be missed or misread. Check every row. Low-confidence rows are marked, and the pasted text is kept under "Show the pasted text" so you can compare.
- **Schedule lines can become items.** A schedule line such as "Week 3: essay workshop" with a date but no weight becomes a low-confidence item. Delete it if it is not an assessment.
- **Times are ignored.** Due dates are whole days. The "within 48 hours" warning therefore means dates that are at most two calendar days apart.
- **"Week N" needs a term start.** It is set per course. Without it, the item keeps the relative week and is listed as undated.
- **Only the first weight on a line counts.** Lines with several weights, such as "Essay 1 15% and Essay 2 15%", are flagged so you can split them by hand.
- **Weights are assumed to be shares of the final grade.** The calculator adds up to 100%. Drop-the-lowest rules and grade-scale curves are not modelled; the items are simply entered as they are.
- **Calendar export** writes all-day events with no reminders. Items without a date are left out, and the app says how many.
- **Storage** is `localStorage`, which has a size limit of roughly 5 MB. The app warns if saving fails.
- **Testing.** The app was checked in Chrome (headless and in a browser pane) for console errors, the sample flow, editing, the calculator, exports and a 375 px layout. It was not tested in Firefox or Safari.
- **Accessibility** was checked by hand: labels on every field, keyboard operation, visible focus rings, status text for results, and no information carried by colour alone. No automated accessibility audit was run.

## Project layout

```
index.html            page shell
css/styles.css        styles (no framework)
src/parser.js         deterministic syllabus parser
src/dates.js          date parsing and calendar arithmetic (UTC, no time-zone shifts)
src/model.js          courses, relative-date resolution, warnings, clashes, timeline
src/grade.js          what-if grade calculator
src/export.js         iCalendar (.ics) and CSV writers
src/storage.js        localStorage load and save
src/app.js            UI controller (DOM built with createElement, no innerHTML of user text)
samples/*.txt         the four sample syllabi
samples/index.js      the same text as an ES module (checked by the tests)
tests/                node:test suites (parser edge cases, samples, ICS/CSV, grade and model)
```

## Built with

Built with AI coding assistance (Claude, by Anthropic). The sample syllabi are written for this project and are fictional. The app has no third-party code, libraries, fonts or services.
