# 7. Other RAG topics (capstone)

## What this application uses

- **In scope:** LangGraph agent, Chroma + ACL, LLM rerank, Express + MCP, Docker stack, structured logs, custom eval harness.
- **Partial:** Prompt injection warnings, query log redaction — no full observability or output guard.
- **Out of scope (v1):** Hybrid BM25, semantic cache, streaming, conversation memory, cross-encoder rerank, CI eval gate, accuracy leaderboard.

## Why this scope

- C2 assessment targets a **complete but bounded** secure knowledge assistant, not a full enterprise search platform.
- Hard problems prioritized: **team isolation**, citations, refusal, injection in corpus, eval attacks.
- Extras documented here as **learning exercises** rather than scope creep.

## Alternatives we did not use (system capabilities)

| Capability | Example use case when it fits | Why not in v1 |
| --- | --- | --- |
| Hybrid search | IT runbooks with error codes + prose | Dense + rerank sufficient for Markdown policies. |
| Semantic cache | 10k employees asking “office hours” daily | Stateless demo; cache invalidation not specified. |
| Response streaming | Long generated summaries | API returns full JSON answer. |
| Multi-turn memory | “And for managers?” follow-ups | Single-question API contract. |
| Fine-tuned embedder | Company acronym-heavy jargon | Generic Google/Ollama embeddings + heading chunking. |
| OpenTelemetry traces | Debug p95 latency in production | JSON line logs only. |
| Accuracy report phase | Model leaderboard over releases | Marked later phase in `DECISIONS.md`. |

---

This page maps **everything else** that appears in enterprise RAG systems: what this repo **implements**, what is **only touched**, and what is a sensible **next learning exercise**.

## Map of this implementation

```mermaid
flowchart TB
  subgraph in_scope [Implemented in this repo]
    IX[Indexing]
    VS[Vector search + ACL]
    RR[LLM rerank]
    AG[LangGraph agent]
    API[Express + MCP]
    EV[Eval harness]
  end
  subgraph partial [Partial / best effort]
    PI[Prompt injection warnings]
    LOG[Structured logs]
  end
  subgraph not_in [Not implemented]
    HY[Hybrid BM25]
    CACHE[Semantic cache]
    OBS[OpenTelemetry traces]
    HITL[Human feedback]
  end
```

## Topic reference

| Topic | In this project? | What to learn | Example use case |
| --- | --- | --- | --- |
| **Agent orchestration** | Yes — LangGraph | State machines vs single prompt | Route chit-chat away; single rewrite; refuse path |
| **Citations** | Yes — from passages | Grounding reduces hallucination lawsuits | “Leave Policy — Annual Leave” in every HR answer |
| **Access control in retrieval** | Yes — Chroma filter | RAG security baseline | Finance cannot embed-query salary bands |
| **Multi-provider LLM** | Yes — Google / Ollama | Vendor portability | Dev on Ollama, demo on Gemini |
| **MCP tools** | Yes — search, section, list | Agents outside HTTP | Claude Desktop reads same ACL layer |
| **Docker / Compose** | Yes | Reproducible Chroma + Ollama + API + UI | Onboarding without local Node on host |
| **Hybrid search** | No | Combine BM25 + dense | IT runbooks with error codes + prose |
| **Re-ranking API** | No (LLM rerank instead) | Cost/latency tradeoff | 200 candidates from Elasticsearch |
| **Query routing to indexes** | No | Separate collections per domain | “Finance index” vs “Engineering wiki” |
| **Semantic cache** | No | Cache embed + answer for repeated FAQs | “What are office hours?” at 10k employees |
| **Response streaming** | No | SSE token stream UX | Long policy summaries |
| **Conversation memory** | No | Thread-level retrieval | “And for managers?” follow-up |
| **Structured output / tools in answer step** | No | JSON schema for ERP integration | Create ticket from incident answer |
| **Confidence scores** | No | Abstain when uncertain | Medical or legal assistants |
| **PII redaction in logs** | Partial | GDPR-friendly ops | Already redacts keys in queries |
| **Observability** | Partial — JSON logs | Traces per graph node | Debug why rerank returned `[]` |
| **Chunk enrichment** | No | LLM-generated summaries per chunk | Better recall on vague PDFs |
| **Multimodal RAG** | No | Embed images / diagrams | Safety posters, org charts |
| **Fine-tuned embedder** | No | Domain-specific vectors | Same wording as internal acronyms |
| **Active learning** | No | User thumbs-down → new eval cases | Continuous improvement loop |
| **Accuracy report / leaderboard** | Planned phase | Aggregate eval over time | Compare Gemini vs Llama after each release |

## Good follow-on exercises (learning)

1. **Add BM25 sidecar** — dual retrieval merged with RRF; measure eval pass rate on acronym-heavy questions (password length, MFA).
2. **Delimiter hardening** — wrap passages in `<document>` tags; compare attack A4 pass rate.
3. **Retrieval-only metrics** — log whether gold `doc_id#section` appears in top-12 before rerank.
4. **Graph observability** — emit one log line per LangGraph node with durations.
5. **Semantic cache** — Redis keyed by hash(embed(question)); skip LLM for duplicates within TTL.
6. **Cross-encoder rerank** — replace or ensemble with LLM rerank; plot latency vs eval score.

## How the pieces connect (study diagram)

```mermaid
flowchart LR
  subgraph data [Data plane]
    DOCS[sample_docs]
    CHR[(Chroma)]
    DOCS --> IX[Index] --> CHR
  end
  subgraph control [Control plane]
    AUTH[API keys]
    EV[eval/cases.js]
  end
  subgraph runtime [Runtime]
    Q[Question] --> AUTH --> AG[Agent]
    AG --> CHR
    AG --> LLM[Chat + embed]
  end
  EV -.->|black-box test| runtime
```

## Where to read more in this repo

| Concern | Doc |
| --- | --- |
| Learning path | [`0-readme.md`](./0-readme.md) |
| Indexing | [`1-document-indexing.md`](./1-document-indexing.md) |
| Retrieval & queries | [`2-vector-search-and-query.md`](./2-vector-search-and-query.md) |
| Reranking | [`3-reranking.md`](./3-reranking.md) |
| Decisions & refuses | [`4-checking-strategy.md`](./4-checking-strategy.md) |
| Security | [`5-prompt-injection-and-guardrails.md`](./5-prompt-injection-and-guardrails.md) |
| Tests | [`6-evaluation-harness.md`](./6-evaluation-harness.md) |
| API reference | [`8-api-reference.md`](./8-api-reference.md) |

## Production checklist (beyond this assessment)

Use as a personal study list when moving from demo to production:

- [ ] SLOs on p95 latency and error rate for `/ask`
- [ ] Rate limiting per API key
- [ ] Secret management (not `.env` on servers)
- [ ] Index versioning and rollback
- [ ] Automated eval in CI with pinned model versions
- [ ] Incident runbook for empty index / Chroma down
- [ ] Content governance — who approves doc updates before re-index

These are **not** requirements for the current C2 scope; they illustrate what “complete” enterprise RAG often adds.

**Next:** [`8-api-reference.md`](./8-api-reference.md) — operational API and MCP reference.