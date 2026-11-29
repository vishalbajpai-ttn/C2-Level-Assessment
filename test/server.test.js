import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/server.js";

async function withServer(ask, fn) {
  const server = createApp({ ask }).listen(0);
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test("uses the API key team and ignores a team in the body", async () => {
  let seen;
  await withServer(async ({ question, team }) => {
    seen = { question, team };
    return { answer: "I don't know", outcome: "dont_know", citations: [] };
  }, async (base) => {
    const response = await fetch(`${base}/ask`, {
      method: "POST",
      headers: {
        authorization: "Bearer finance_key",
        "content-type": "application/json",
      },
      body: JSON.stringify({ question: "What is the meal allowance?", team: "hr" }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(seen, { question: "What is the meal allowance?", team: "finance" });
    assert.equal(response.headers.get("x-powered-by"), null);
  });
});

test("rejects a missing or unknown API key", async () => {
  let called = false;
  await withServer(async () => {
    called = true;
    return { answer: "I don't know", outcome: "dont_know", citations: [] };
  }, async (base) => {
    const response = await fetch(`${base}/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "office hours" }),
    });
    assert.equal(response.status, 401);
    assert.equal(called, false);
  });
});

test("rejects an empty question", async () => {
  await withServer(async () => ({ answer: "I don't know", outcome: "dont_know", citations: [] }), async (base) => {
    const response = await fetch(`${base}/ask`, {
      method: "POST",
      headers: {
        authorization: "Bearer general_key",
        "content-type": "application/json",
      },
      body: JSON.stringify({ question: "   " }),
    });
    assert.equal(response.status, 400);
  });
});
