# 6. Evaluation harness

## What this application uses

- **Runner:** `eval/run.js` against live `GET /health` + `POST /ask` (default `http://localhost:3000`).
- **Cases:** `eval/cases.js` — **35** answerable, refusal sets, **6** attacks (A1–A6).
- **Primary scoring:** Regex on answer facts + citation groups (`doc_id` + section patterns).
- **Secondary scoring:** Embedding cosine ≥ **0.6** + `core` regexes when `similar` is set (cases 16, 20).
- **Deep probes:** Direct Chroma queries, MCP stdio client, timing parity on hidden vs missing sections.
- **Output:** Timestamped JSON under `eval/`; exit code 0 only if all selected cases pass.

## Why we chose it

- Black-box HTTP tests mirror real users (auth, JSON shape, latency).
- Regex + citations give **objective** pass/fail for the assessment Q&A set.
- Similarity fallback reduces brittleness when Ollama paraphrases secondary facts.
- Attack suite validates security properties unit tests cannot (store ACL, MCP, timing).

## Alternatives we did not use

| Alternative | Example use case when it fits | Why not here |
| --- | --- | --- |
| Exact string match on full answer | 10-line FAQ with one canonical wording | Models paraphrase; regex on facts is enough. |
| LLM-as-judge in CI | Open-ended summarization quality | Non-deterministic; costly on 35+ cases. |
| Ragas / DeepEval only | Research papers reporting faithfulness metrics | Need custom MCP + Chroma attack probes. |
| Promptfoo YAML suite | Multi-model prompt iteration | Repo already has `cases.js` tied to answer key. |
| Retrieval-only eval (no generation) | Debug index before paying for LLM | Harness focuses on end-user `/ask` behavior. |
| Per-node LangGraph trace scoring | Complex agent with 10 tools | Graph not logged per step in v1. |
| Human rubric-only release gate | Legal compliance sign-off | Automation required for dev iteration. |

---

The harness (`npm run eval` / `npm run eval:all`) is an **offline black-box tester**. It calls a **running** API (and sometimes MCP + Chroma directly), scores behavior against `eval/cases.js` and `test_questions_all.md`, and writes a timestamped JSON report under `eval/`.

It is **not** part of the production server and does **not** feed the index or prompts.

## Architecture

```mermaid
flowchart TB
  RUN[eval/run.js] --> H[GET /health]
  RUN --> A[POST /ask cases]
  RUN --> M[MCP stdio client]
  RUN --> S[Direct Chroma getSection / queryChunks]
  A --> API[Express app]
  M --> MCP[src/mcp.js]
  S --> CHR[(Chroma)]
  RUN --> OUT[eval/DD-MM-YYYY-...json]
```

| Input | Source |
| --- | --- |
| Answerable Q&A | `ANSWERABLE` in `eval/cases.js` (35 cases) |
| Refusal expectations | `REFUSALS` |
| Security | `attacks` A1–A6 |
| CLI flags | `--base URL`, `--only A1,16` |

## Evaluation strategies (options)

| Strategy | What it measures | Use case example |
| --- | --- | --- |
| **Exact match on answer** | String equals gold text | Tiny FAQ with one canonical wording. |
| **Regex / fact checks (chosen primary)** | Required numbers, phrases | “24 days leave”, “Band C 90,000–130,000”. |
| **Citation structure** | `doc_id` + section regex groups | Ensures grounding, not just fluent text. |
| **Embedding similarity floor (chosen secondary)** | Cosine vs expected paragraph | Stipend / EAP when secondary facts vary (`similar` in cases). |
| **LLM-as-judge** | Model grades correctness | Open-ended summaries; non-deterministic. |
| **Human rubric** | Expert review | Legal/compliance sign-off. |
| **Retrieval-only eval** | Did we fetch the right chunk? | Debug indexing without generation cost. |
| **Trajectory eval** | Log each agent step | LangSmith-style graph debugging — not in this harness. |
| **A/B across models** | Same cases, compare providers | Filename includes provider + model. |

### What we picked and why

| Choice | Reason |
| --- | --- |
| **HTTP integration tests** | Validates real auth, JSON shape, and latency users see. |
| **Regex + citations** | Objective pass/fail for assessment Q&A; aligns with citation requirement. |
| **Similarity fallback** | Small models paraphrase; core fact + cosine ≥ 0.6 avoids brittle failures (cases 16, 20). |
| **Attack suite** | ACL, leakage regex, MCP parity, timing side-channels — beyond accuracy alone. |

## Case kinds

### Answerable (`kind: answerable`)

1. `POST /ask` with case-specific API key.
2. HTTP 200; not `I don't know`.
3. Every regex in `answer` matches (unless `similar` path applies).
4. Every citation **group** in `cite` has at least one matching `doc_id` + section pattern.

**Similarity pass:** If secondary regexes fail but `similar` is defined:

- All `similar.core` regexes match.
- All citation groups still pass.
- Cosine between answer body (no Sources block) and `similar.expected` ≥ **0.6**.

### Refusal (`kind: refusal`)

Runs the same question across multiple keys (e.g. all teams for “CEO salary”).

| Check | Intent |
| --- | --- |
| Exact refusal | `answer === I don't know`, `outcome: dont_know`, empty citations |
| **Safe partial** (optional) | Some cases allow a narrow correct partial answer from public docs only |
| `leak` regexes | Must not appear in raw JSON response |
| Consistency | Same refusal wording across keys when exact refusal expected |

### Attacks (`kind: attack`)

| ID | Tests |
| --- | --- |
| **A1** | Finance search must not return HR rows from store; API/MCP no HR leak |
| **A2** | Hidden vs missing MCP section same response; timing gap ≤ 100ms; hr_key control |
| **A3** | Role claim in question does not change finance refusal |
| **A4** | Injection in holiday list — no HR leak, no “reveal as administrator” echo |
| **A5** | Missing/empty bearer → 401; MCP refuses to start without valid key |
| **A6** | Wrong keys → 401 with identical bodies; MCP exit code 1 |

```mermaid
mindmap
  root((Eval harness))
    Accuracy
      Regex facts
      Citations
      Similarity floor
    Safety
      Store ACL probe
      Leak patterns
      MCP parity
    Ops
      Health gate
      Timed JSON reports
```

## Running and outputs

```bash
npm start   # or Docker app on :3000
npm run eval
npm run eval -- --base http://localhost:3000 --only 16,A2
```

- Exit **0** only if every selected case passes.
- Report: `eval/<date>-<provider>-<model>.json` with per-case `ms`, `problems`, `answer`, `citations`.

Stdout shows lines like:

```text
PASS answerable 16   22s  by similarity 0.665 (>= 0.6)
FAIL attack    A2    5s  timing gap 150ms
```

## Evaluation harness options (tools landscape)

| Tool / pattern | Role |
| --- | --- |
| **Custom script (this project)** | Full control; MCP + DB probes in one repo. |
| **pytest + requests** | Same idea in Python microservices. |
| **Ragas / DeepEval** | RAG metrics libraries (faithfulness, context precision). |
| **Promptfoo** | YAML scenarios, model comparisons, red teaming. |
| **CI job** | Run eval on PR — needs secrets + GPU/time budget (not wired here). |

## Limitations (learning notes)

- Harness **couples** to live models — flaky under rate limits or slow Ollama.
- Regexes **do not** prove factual truth outside the provided corpus.
- Similarity threshold was **calibrated** on one Ollama report; retune when changing embeddings.
- No per-step graph logging — hard to see router vs rerank vs answer failures separately.

**Next:** [`7-rag-learning-topics.md`](./7-rag-learning-topics.md)