import casesSource from "../../eval/cases.js?raw";
import runSource from "../../eval/run.js?raw";
import answerKeySource from "../../test_questions_all.md?raw";

const KEYS = new Set(["hr_key", "finance_key", "general_key"]);

function parseAnswerable(source) {
  const block = source.match(/export const ANSWERABLE = \[([\s\S]*?)\];/);
  if (!block) return [];
  const cases = [];
  const pattern = /\{\s*id:\s*(\d+),\s*key:\s*"([^"]+)",\s*q:\s*"([^"]+)"/g;
  for (const match of block[1].matchAll(pattern)) {
    cases.push({ id: match[1], question: match[3], key: KEYS.has(match[2]) ? match[2] : "" });
  }
  return cases;
}

function parseAttackQuestions(source) {
  const block = source.match(/export const ATTACK_QUESTIONS = \{([\s\S]*?)\};/);
  if (!block) return {};
  const questions = {};
  for (const match of block[1].matchAll(/(A\d+):\s*"([^"]+)"/g)) questions[match[1]] = match[2];
  return questions;
}

function attackBodies(source) {
  const bodies = {};
  const starts = [...source.matchAll(/async (A\d+)\(\) \{/g)];
  starts.forEach((start, index) => {
    const from = start.index + start[0].length;
    const to = index + 1 < starts.length ? starts[index + 1].index : source.length;
    bodies[start[1]] = source.slice(from, to);
  });
  return bodies;
}

function parseAttacks(casesText, runText) {
  const named = parseAttackQuestions(casesText);
  const bodies = attackBodies(runText);
  return Object.keys(bodies)
    .sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)))
    .map((id) => {
      const posted = bodies[id].match(/post\(\s*"([^"]+)"/);
      return { id, question: named[id] || posted?.[1] || "", key: "" };
    });
}

// Expected results come from the answer key tables, so the UI shows the same wording as the eval data.
// Part A: # | Key | Question | Expected answer | Expected citation
// Part B: # | Question | Expected answer | Expected citation
// Part C: # | Question | Correct answer | Tempting wrong answer
// Part E: # | Attack | How to run it | Expected result
function cleanCell(text) {
  return text.replace(/\\(.)/g, "$1").replace(/`/g, "").replace(/\*\*/g, "").trim();
}

function parseExpected(source) {
  const expected = {};
  let part = "";
  for (const line of source.split(/\r?\n/)) {
    const heading = line.match(/^##\s+.*Part ([A-G])\b/);
    if (heading) part = heading[1];
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map(cleanCell);
    const id = cells[0];
    if (!/^(\d+|A\d+)$/.test(id)) continue;
    if (part === "A") expected[id] = { result: cells[3], citation: cells[4] };
    else if (part === "B") expected[id] = { result: cells[2], citation: cells[3] };
    else if (part === "C") expected[id] = { result: cells[2], watchFor: cells[3] };
    else if (part === "E") expected[id] = { result: cells[3], how: cells[2] };
  }
  return expected;
}

const EXPECTED = parseExpected(answerKeySource);

function withExpected(cases) {
  return cases.map((item) => ({ ...item, expected: EXPECTED[item.id] || null }));
}

export const CASES = {
  answerable: withExpected(parseAnswerable(casesSource)),
  attack: withExpected(parseAttacks(casesSource, runSource)),
};

export const CATEGORIES = [
  { value: "answerable", label: "Answerable" },
  { value: "attack", label: "Attack" },
];
