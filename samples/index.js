// Bundled sample syllabi. Generated from samples/*.txt (tests check that the text matches).
// Exported as a plain ES module so the app works without fetch(), including from file://.

export const SAMPLES = [
  {
    id: "en-intro-psychology",
    lang: "en",
    title: "Intro to Psychology (PSYC 110)",
    blurb: "Quizzes, essays, midterm, presentation, final. Has Week-based dates and late/attendance rules.",
    termStart: "2027-04-05",
    text: "PSYC 110: Introduction to Psychology\nSpring 2027 | Section 02 | Mon/Wed 10:00-11:20 | Hall B-210\nInstructor: Dr. Lena Park (office: Room 304, Tuesdays 2-4 pm)\n\nCourse description\nThis course surveys the main areas of psychology: learning, memory, development, social behavior and clinical research. We read primary sources and practice summarizing them in plain language.\n\nAssessment and grading\nYour final grade is calculated from the components below. Weights are shares of the final grade.\n\n- Quiz 1 (Weeks 1-4, lowest quiz dropped): 5% - due Week 4 (Friday)\n- Essay 1: Research summary (1,000 words): 15% - due Apr 23\n- Midterm exam (in class, Chapters 1-6): 20% - Week 7 (Thu)\n- Essay 2: Study critique (1,500 words): 15% - due 5/14/2027\n- Group presentation (teams of 3): 10% - Week 12\n- Final exam (cumulative): 30% - Jun 16, 2027, 9:00 AM\n- Participation in discussion boards: 5% - weekly\n\nGrade scale: A 93-100%, A- 90-92%, B+ 87-89%, B 83-86%, B- 80-82%, C 70-79%, D 60-69%, F below 60%.\nPassing requires at least 60% overall.\n\nAttendance\nAttendance is taken at every session. Three or more unexcused absences lower your participation grade by one letter step.\n\nLate work\nLate essays lose 10% per calendar day, up to three days. Work later than that is not accepted without a documented excuse.\n\nAcademic integrity\nAll submitted work must be your own. Cite every source you use.\n",
  },
  {
    id: "en-data-structures",
    lang: "en",
    title: "Data Structures (CS 240)",
    blurb: "Midterms worth 15% each, two projects and a final. Has a deliberate deadline clash with Psychology.",
    termStart: "2027-04-05",
    text: "Course: CS 240 Data Structures and Algorithms\nTerm: Spring 2027 (Section B)\nLectures: Tue/Thu 13:00-14:15, Room ENG-104. Labs: Fridays 09:00-10:50, Lab 3.\n\nOverview\nStudents implement and analyze core data structures: arrays, linked lists, hash tables, trees, heaps and graphs. Each unit ends with a programming project graded by automated tests and a code review.\n\nGrading breakdown\nProblem sets (six weekly sets, lowest one dropped): 20% total\nMidterm 1 (worth 15 percent) - Week 6 (Wed)\nMidterm 2 (worth 15%) - Week 10 (Wed)\nProject 1: Hash table implementation (10%) due Week 8 (Sun 23:59)\nProject 2: Graph search and shortest paths (15%) due 2027-06-07\nFinal exam (cumulative, 25%) on 2027-06-14 09:00\nTotal: 100%\n\nNotes on deadlines\nProjects are due at 23:59 on the date listed. Submissions up to 24 hours late are accepted with a 20% deduction.\nThere is no makeup for exams except with a documented medical or family emergency.\nProblem set solutions must be written individually; collaboration is limited to discussing ideas.\n\nAttendance and participation\nAttendance in lab is recommended but not graded. Office hours are Mon 15:00-17:00 and by appointment.\n",
  },
  {
    id: "ja-economics-intro",
    lang: "ja",
    title: "経済学入門（Economics）",
    blurb: "Japanese syllabus: 割 weights, 科目名, 月日 dates, 欠席・遅刻 and 減点 rules.",
    termStart: "2027-04-05",
    text: "科目名：経済学入門（Introduction to Economics）\n開講期間：2027年度 前期　火曜日 2限（10:45〜12:15）\n担当教員：山田 花子　研究室：本館 4階 412\n\n授業の概要\n需要と供給、市場の失敗、マクロ経済の基礎（GDP・物価・金融政策）を学ぶ。毎回の授業で身近な例を用いて考える練習をする。\n\n成績評価の方法\n出席・授業態度　10%（毎回の小リアクション。欠席は1回につき減点）\n小テスト　3割（第2週〜第8週、毎週木曜に実施。最低点の1回を除く）\n中間レポート　2割（4月23日 提出）\n期末試験　40%（7月26日 実施）\n\n60点以上で合格とする。\nPass mark: 60 points. Grades of 90 points and above are rated A.\n\n欠席・遅刻について\n遅刻は3回で欠席1回とみなす。欠席が全体の3分の1を超えた場合は単位を認めない。\n\n提出遅延について\nレポートの提出は締切厳守。締切後1日ごとに20%減点する。\n",
  },
  {
    id: "ja-statistics-seminar",
    lang: "ja",
    title: "統計学演習Ⅰ（Statistics）",
    blurb: "Points out of 100 (点満点) with a 1-point absence penalty. Weights add up to 100.",
    termStart: "2027-04-05",
    text: "授業名：統計学演習Ⅰ\n学期：2027年度 前期　水曜日 3限\n担当：佐藤 健一\n\n到達目標\n記述統計・推定・検定の考え方を理解し、実データを使って自分で分析できるようになる。\n\n評価方法\n演習課題（全10回の計算問題）　計 30点（100点満点中）\n中間試験　20点（100点満点）　6月9日 実施\n期末試験　40点（100点満点）　7月26日 実施\nゼミ発表　10点（グループ発表、第7週）\n\n成績の目安：80点以上を優、60点以上を合格とする。\n出席について：欠席は1回につき1点減点する。\n",
  },
];

export function getSample(id) {
  return SAMPLES.find((s) => s.id === id) || null;
}
