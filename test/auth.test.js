import assert from "node:assert/strict";
import test from "node:test";
import { allowedTeams, bearerToken, notFoundResult, teamForApiKey } from "../src/auth.js";

test("maps the three test API keys and rejects anything else", () => {
  assert.equal(teamForApiKey("hr_key"), "hr");
  assert.equal(teamForApiKey("finance_key"), "finance");
  assert.equal(teamForApiKey("general_key"), "general");
  assert.equal(teamForApiKey("HR_key"), null);
  assert.equal(teamForApiKey(""), null);
  assert.equal(teamForApiKey("hr"), null);
});

test("reads a bearer token and nothing else", () => {
  assert.equal(bearerToken("Bearer hr_key"), "hr_key");
  assert.equal(bearerToken("bearer finance_key"), "finance_key");
  assert.equal(bearerToken("Basic hr_key"), null);
  assert.equal(bearerToken(undefined), null);
});

test("general team cannot see hr or finance documents", () => {
  assert.deepEqual(allowedTeams("hr"), ["hr", "all"]);
  assert.deepEqual(allowedTeams("finance"), ["finance", "all"]);
  assert.deepEqual(allowedTeams("general"), ["all"]);
});

test("hidden and missing documents share one result", () => {
  assert.deepEqual(notFoundResult(), {
    answer: "I don't know",
    outcome: "dont_know",
    citations: [],
  });
});
