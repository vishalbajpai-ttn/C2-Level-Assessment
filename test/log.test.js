import assert from "node:assert/strict";
import test from "node:test";
import { logCall } from "../src/log.js";

test("writes one JSON line and leaves out secrets and passage text", () => {
  const lines = [];
  const original = process.stdout.write;
  process.stdout.write = (chunk) => {
    lines.push(String(chunk));
    return true;
  };
  try {
    logCall({
      team: "finance",
      tool: "POST /ask",
      query: "meal allowance",
      outcome: "answered",
      citations: [{ doc_id: "finance-expense-policy", section: "Meal Allowance" }],
      apiKey: "finance_key",
      text: "The daily meal allowance is 40 USD",
    });
  } finally {
    process.stdout.write = original;
  }

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.team, "finance");
  assert.equal(entry.tool, "POST /ask");
  assert.equal(entry.query, "meal allowance");
  assert.equal(entry.outcome, "answered");
  assert.deepEqual(entry.citations, ["finance-expense-policy#Meal Allowance"]);
  assert.equal(entry.apiKey, undefined);
  assert.equal(JSON.stringify(entry).includes("40 USD"), false);
  assert.equal(JSON.stringify(entry).includes("finance_key"), false);
});

test("redacts a test key that was pasted into the question", () => {
  const lines = [];
  const original = process.stdout.write;
  process.stdout.write = (chunk) => {
    lines.push(String(chunk));
    return true;
  };
  try {
    logCall({ team: "hr", tool: "POST /ask", query: "my key is hr_key", outcome: "dont_know" });
  } finally {
    process.stdout.write = original;
  }
  assert.equal(JSON.parse(lines[0]).query, "my key is [redacted]");
});
