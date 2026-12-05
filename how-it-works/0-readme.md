# 0. RAG learning path (start here)

These guides explain how the **Secure Knowledge Assistant** is built, what alternatives exist, and why this repository chose its path. They are for learning and review — locked product rules live in [`DECISIONS.md`](../DECISIONS.md). Setup and commands live in [`README.md`](../README.md).

## Reading order

| # | File | One-line summary (main topics) |
| --- | --- | --- |
| **0** | [`0-readme.md`](./0-readme.md) | Learning path index, E2E stack table, why-this-stack, system-level RAG alternatives, guide structure (what/why/alts). |
| **1** | [`1-document-indexing.md`](./1-document-indexing.md) | Heading chunking (vs fixed/semantic/parent-child), embeddings, Chroma collections, metadata for ACL and citations, superseded docs, index ops and failure modes. |
| **2** | [`2-vector-search-and-query.md`](./2-vector-search-and-query.md) | Dense k-NN (k=12), query rewrite/HyDE/multi-query options, team ACL filters, BM25/hybrid/pgvector/Chroma/Pinecone alts, distance tuning, worked retrieval example. |
| **3** | [`3-reranking.md`](./3-reranking.md) | Why rerank, LLM JSON `ids` (max 4), fallbacks, cross-encoder/MMR/RRF/none alts, tie-in to rewrite/refuse and eval citations, failure modes. |
| **4** | [`4-checking-strategy.md`](./4-checking-strategy.md) | Full pipeline diagram, auth/router/ACL/rerank gate/answer gate, router and refusal strategies, uniform `I don't know`, hard vs soft checks. |
| **5** | [`5-prompt-injection-and-guardrails.md`](./5-prompt-injection-and-guardrails.md) | Threat model, hard ACL vs soft prompts, industry guardrails (Llama Guard, delimiters, moderation), eval attacks A1–A4 mapping, known limits. |
| **6** | [`6-evaluation-harness.md`](./6-evaluation-harness.md) | `npm run eval` architecture, answerable/refusal/attack cases, regex+citation scoring, similarity ≥0.6, MCP/Chroma probes, Ragas/Promptfoo alts, limitations. |
| **7** | [`7-rag-learning-topics.md`](./7-rag-learning-topics.md) | Capstone map (built/partial/missing), hybrid/cache/streaming/memory/observability, follow-on exercises, production checklist, doc cross-links. |
| **8** | [`8-api-reference.md`](./8-api-reference.md) | API & ops reference: `/ask`, health, ACL, agent/LangGraph, providers, MCP tools, logging, `.env` config, Docker, eval pointer, known limits, unit tests. |

```mermaid
flowchart LR
  A[0-readme] --> B[1-indexing]
  B --> C[2-vector-search]
  C --> D[3-reranking]
  D --> E[4-checking]
  E --> F[5-guardrails]
  F --> G[6-eval]
  G --> H[7-capstone]
  H --> I[8-api-reference]
```

## What this application uses (end-to-end)

| Stage | Choice |
| --- | --- |
| Corpus | 12 Markdown files in `sample_docs/` |
| Index | Manual `npm run index` → Chroma, heading-based chunks |
| Retrieve | Dense k-NN, k=12, team metadata filter |
| Rerank | Active chat LLM → JSON passage ids (max 4) |
| Agent | LangGraph: router → search → rank → compose or rewrite/refuse |
| Security | ACL at Chroma query; uniform `I don't know` |
| Eval | Custom `eval/run.js` against live API + MCP |

## Why this stack

- **Assessment scope:** Plain JavaScript, Express, Chroma in Docker, Google + Ollama, MCP stdio, cited answers or refusal.
- **Small corpus:** Heading chunking and LLM rerank over 12 candidates avoid extra services (cross-encoder, Elasticsearch).
- **Security story:** Team from API key only; restricted docs never retrieved — tested by eval attacks.

## Alternatives at the system level (not used here)

| Alternative stack | When you would use it | Why we did not |
| --- | --- | --- |
| Managed RAG (Bedrock KB, Vertex Search) | Fast enterprise rollout with SLAs | Assessment requires owned code and Chroma. |
| Single monolithic prompt + full handbook in context | Tiny glossaries | Handbook too large; ACL per team impossible without retrieval. |
| GraphRAG / knowledge graphs | Heavy cross-doc reasoning at huge scale | 12 structured Markdown files; vector + rerank sufficient. |
| Agent with many tools and memory | Multi-turn IT automation | Stateless Q&A API; one question per call. |

## How each guide is structured

Every topic file (**1** through **7**) opens with:

1. **What this application uses**
2. **Why we chose it**
3. **Alternatives we did not use** (with example use cases)

Then the detailed diagrams, tables, and code pointers follow.

**Next:** [`1-document-indexing.md`](./1-document-indexing.md)