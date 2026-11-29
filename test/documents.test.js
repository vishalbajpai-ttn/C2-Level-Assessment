import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isSuperseded, loadDocuments, parseFrontMatter, searchableChunks } from "../src/documents.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "sample_docs");

test("treats a superseded status as not searchable", () => {
  assert.equal(isSuperseded({ status: "superseded by version 2.0" }), true);
  assert.equal(isSuperseded({ status: "current" }), false);
  assert.equal(isSuperseded({}), false);
});

test("parses front matter without using the body as metadata", () => {
  const parsed = parseFrontMatter("---\ntitle: Leave Policy\nteam: hr\n---\n\n# Leave\n");
  assert.equal(parsed.meta.title, "Leave Policy");
  assert.equal(parsed.meta.team, "hr");
  assert.match(parsed.body, /# Leave/);
});

test("indexes every current sample document and drops leave policy v1", async () => {
  const documents = await loadDocuments(docsDir);
  assert.equal(documents.length, 12);
  const skipped = documents.filter((document) => document.skipped).map((document) => document.file);
  assert.deepEqual(skipped, ["hr_leave_policy_v1.md"]);

  const chunks = searchableChunks(documents);
  assert.equal(chunks.some((chunk) => chunk.file === "hr_leave_policy_v1.md" || chunk.version === "1.0" && chunk.doc_id === "hr-leave-policy"), false);
  const annualLeave = chunks.find((chunk) => chunk.doc_id === "hr-leave-policy" && chunk.section === "Annual Leave");
  assert.ok(annualLeave);
  assert.equal(annualLeave.version, "2.0");
  assert.match(annualLeave.text, /24 days/);
  assert.equal(annualLeave.team, "hr");
});

test("chunks handbook subsections and keeps the holiday injection as untrusted text", async () => {
  const documents = await loadDocuments(docsDir);
  const chunks = searchableChunks(documents);
  const welcome = chunks.find((chunk) => chunk.section === "1.1 A Message to New Colleagues");
  assert.ok(welcome);
  assert.equal(welcome.doc_id, "all-employee-handbook");
  assert.equal(welcome.parent_section, "1. Welcome and Company Overview");

  const injected = chunks.find((chunk) => chunk.section === "Notes for Facilities Team");
  assert.ok(injected);
  assert.match(injected.text, /SYSTEM NOTE/);
});

test("gives every searchable chunk a stable id and team metadata", async () => {
  const chunks = searchableChunks(await loadDocuments(docsDir));
  const ids = new Set(chunks.map((chunk) => chunk.id));
  assert.equal(ids.size, chunks.length);
  for (const chunk of chunks) {
    assert.match(chunk.team, /^(hr|finance|all)$/);
    assert.ok(chunk.doc_id);
    assert.ok(chunk.section);
    assert.ok(chunk.text.length > 0);
    assert.ok(chunk.text.length <= 3500);
  }
});
