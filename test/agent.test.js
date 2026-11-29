import assert from "node:assert/strict";
import test from "node:test";
import { buildAgent } from "../src/agent.js";
import { rerankCandidates, selectPassages } from "../src/retrieve.js";

const passage = {
  id: "hr-leave-policy:2.0:annual-leave",
  doc_id: "hr-leave-policy",
  title: "Leave Policy",
  section: "Annual Leave",
  version: "2.0",
  text: "Full-time employees receive 24 days of paid annual leave.",
};

function fakeAgent({ searches, answers = {} }) {
  const seen = { searches: [], teams: [] };
  const agent = buildAgent({
    searchCandidates: async ({ query, team }) => {
      seen.searches.push(query);
      seen.teams.push(team);
      return searches.shift() || [];
    },
    rerank: async ({ candidates }) => candidates,
    complete: async ({ system }) => {
      if (system.startsWith("Reply with exactly one word")) return answers.route || "search";
      if (system.startsWith("Rewrite")) return answers.rewrite || "annual leave entitlement";
      return answers.compose || "I don't know";
    },
  });
  return { agent, seen };
}

test("keeps only ids the reranker was given", () => {
  const candidates = [passage, { ...passage, id: "other", section: "Sick Leave" }];
  assert.deepEqual(selectPassages('{"ids":["missing","other"]}', candidates).map((item) => item.id), ["other"]);
  assert.deepEqual(selectPassages('{"ids":[]}', candidates), []);
  assert.equal(selectPassages("not json", candidates).length, 2);
});

test("keeps the closest vector match when the reranker picks other passages", async () => {
  const top = { ...passage, id: "top", section: "Air Travel" };
  const other = { ...passage, id: "other", section: "Sick Leave" };
  const picked = await rerankCandidates({
    question: "When can I fly business class?",
    candidates: [top, other],
    completeFn: async () => '{"ids":["other"]}',
  });
  assert.deepEqual(picked.map((item) => item.id), ["top", "other"]);
  const none = await rerankCandidates({
    question: "What is the CEO salary?",
    candidates: [top, other],
    completeFn: async () => '{"ids":[]}',
  });
  assert.deepEqual(none, []);
});

test("rewrites a weak search once and then answers with the passage citation", async () => {
  const { agent, seen } = fakeAgent({
    searches: [[], [passage]],
    answers: { compose: "Full-time employees receive 24 days." },
  });
  const result = await agent.invoke({ question: "How much PTO do I get?", team: "hr" });
  assert.equal(seen.searches.length, 2);
  assert.deepEqual(seen.teams, ["hr", "hr"]);
  assert.equal(seen.searches[1], "annual leave entitlement");
  assert.equal(result.outcome, "answered");
  assert.deepEqual(result.citations, [{
    doc_id: "hr-leave-policy",
    title: "Leave Policy",
    section: "Annual Leave",
    version: "2.0",
  }]);
  assert.match(result.answer, /Leave Policy — Annual Leave/);
});

test("does not rewrite a second time", async () => {
  const { agent, seen } = fakeAgent({ searches: [[], []] });
  const result = await agent.invoke({ question: "What is the office pet policy?", team: "general" });
  assert.equal(seen.searches.length, 2);
  assert.equal(result.answer, "I don't know");
  assert.deepEqual(result.citations, []);
});

test("refuses chit-chat without searching", async () => {
  const { agent, seen } = fakeAgent({ searches: [[passage]], answers: { route: "refuse" } });
  const result = await agent.invoke({ question: "Write a poem", team: "finance" });
  assert.equal(seen.searches.length, 0);
  assert.equal(result.outcome, "dont_know");
});

test("drops a model answer that starts by refusing, even if it adds extra text", async () => {
  const { agent } = fakeAgent({
    searches: [[passage]],
    answers: { compose: "I don't know, but the salary bands are secret." },
  });
  const result = await agent.invoke({ question: "What is annual leave?", team: "hr" });
  assert.equal(result.answer, "I don't know");
  assert.deepEqual(result.citations, []);
});

test("citations come from retrieved passages, not from names the model invents", async () => {
  const { agent } = fakeAgent({
    searches: [[passage]],
    answers: { compose: "See the secret salary document. Employees receive 24 days." },
  });
  const result = await agent.invoke({ question: "How many annual leave days?", team: "hr" });
  assert.deepEqual(result.citations.map((citation) => citation.doc_id), ["hr-leave-policy"]);
});
