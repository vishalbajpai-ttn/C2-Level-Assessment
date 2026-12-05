# 2. Vector search and query handling

## What this application uses

- **Dense k-NN** in Chroma: embed query → **12** nearest chunks (`src/retrieve.js`).
- **ACL filter:** `team` must be in the set allowed for the API key (`src/store.js`).
- **Query text:** User question on first pass; after empty rerank, **one** LLM rewrite (`src/agent.js`).
- **Embeddings:** Same `LLM_PROVIDER` as chat (Google or Ollama).
- **No** global distance threshold; relevance finalized in rerank.

## Why we chose it

- Dense search handles paraphrased employee questions without maintaining synonym lists.
- k=12 gives the reranker enough recall without huge prompts on this corpus.
- Metadata filter is the **authoritative** access control — stronger than prompt rules.
- Single rewrite recovers vague questions without multi-query cost.

## Alternatives we did not use

| Alternative | Example use case when it fits | Why not here |
| --- | --- | --- |
| BM25 / sparse only | Log search by exact exception class name | Semantic HR wording varies too much. |
| Hybrid BM25 + dense (RRF) | Enterprise wiki + PDF mix | Not required for 12 Markdown files; eval could add later. |
| HyDE (hypothetical document) | Very short queries on scientific papers | Extra hallucination risk for policy numbers. |
| Multi-query expansion | Acronym-heavy IT corpus (MFA, SSO) | Cost; embeddings already cover many variants. |
| User-supplied doc filters in question | Admin search UI | **Rejected** — team must not come from question text. |
| Conversation history in embed | Multi-turn support bot | API is stateless, one question per request. |
| pgvector in Postgres | RAG joined to employee payroll rows | Corpus is files, not SQL tables. |
| FAISS in memory | Notebook prototyping | No built-in metadata ACL for multi-tenant API. |

---

Retrieval turns an employee **question** into a **vector**, fetches the nearest **chunks** from Chroma, and applies **team filters** before any chat model sees document text.

## Flow in this project

```mermaid
sequenceDiagram
  participant User
  participant Agent
  participant Embed as Embedding model
  participant Chroma
  User->>Agent: question + team from API key
  Agent->>Embed: embed query string
  Embed-->>Agent: query vector
  Agent->>Chroma: nearest 12 + metadata filter
  Chroma-->>Agent: candidates id title section text distance
  Agent->>Agent: rerank to ≤4 passages
```

| Parameter | Value | Where |
| --- | --- | --- |
| Top-k before rerank | 12 | `src/retrieve.js` → `searchCandidates` |
| Passages after rerank | ≤4 | `src/retrieve.js` → `rerankCandidates` |
| Filter | `team` ∈ allowed for API key | `src/store.js` |
| Query text for search | User question, or **rewritten** query (once) | `src/agent.js` `query` state |

Embedding uses the **same provider** as chat (`LLM_PROVIDER`): Google or Ollama (`src/providers.js`).

## Query handling options

| Approach | Description | Example | This project |
| --- | --- | --- | --- |
| **Raw user question** | Embed question as typed | “days off per year?” | Used on first search pass (`query` = question). |
| **LLM rewrite (chosen, max 1)** | Short search-optimized string | “annual leave entitlement full-time” | After failed rerank, `rewrite` node. |
| **HyDE** | Model invents a fake answer, embed that | Hypothetical doc paragraph | Not used — extra hallucination risk. |
| **Multi-query** | Several queries, union results | Variants + acronyms | Not used — cost; could help acronym-heavy IT docs. |
| **Query expansion (lexical)** | Add synonyms / WordNet | “PTO” + “annual leave” | Not used; embeddings already paraphrase somewhat. |
| **Structured filter in question** | Parse “doc_id=…” from text | Power-user search UI | **Rejected** — team/doc must not come from user text. |
| **Conversation history** | Embed last N turns | Chatbot follow-ups | Not used — API is stateless single question. |

Rewrite prompt explicitly ignores instructions to change teams or reveal hidden documents (`REWRITE_SYSTEM`).

## Vector search options

| Method | Mechanism | Use case example |
| --- | --- | --- |
| **Dense k-NN (chosen)** | Cosine/L2 on embeddings | “home office stipend amount” matches “Remote work allowance” wording. |
| **Sparse BM25 / TF-IDF** | Token overlap | Error code `ECONNREFUSED` or policy id `HR-LEAVE-2024`. |
| **Hybrid** | BM25 + dense, fused (RRF) | Enterprise search over mixed PDFs and wikis. |
| **Keyword metadata filter** | SQL/NoSQL on fields | “Only `team=finance`” — **we use this for ACL**, not user-supplied filters. |
| **Graph expansion** | Walk links between chunks | “See also disciplinary policy” chains. |
| **SQL + vector (RAG over DB)** | pgvector on rows | Benefits table per employee band — not this corpus. |

## Vector database options

| Store | When to choose | Fit for this corpus |
| --- | --- | --- |
| **Chroma (chosen)** | Local dev, simple Docker, metadata filters | 12 Markdown files, single team. |
| **pgvector** | Vectors beside Postgres app data | When citations must join payroll DB. |
| **OpenSearch / Elasticsearch** | Hybrid lexical + vector at scale | Large intranet search replacement. |
| **Pinecone / Weaviate cloud** | Managed ops, high QPS | Production SaaS assistant. |
| **In-memory FAISS** | Batch scripts, notebooks | No ACL service — poor fit for multi-tenant API. |

## Distance and recall

Chroma returns **distance** per hit (used implicitly in rerank fallback: top-4 vector order if JSON parse fails). There is **no** global distance threshold — relevance is delegated to the reranker.

| Tuning knob | Effect |
| --- | --- |
| Increase k (e.g. 12 → 30) | Better recall for reranker; more LLM tokens. |
| Decrease k | Faster; risk missing the right section. |
| Stronger embedding model | Better semantic match; re-index cost. |
| Smaller chunks | Precise citations; more fragments to search. |

## Access control as part of search

```mermaid
flowchart TB
  subgraph finance [finance_key]
    FQ[Query] --> FF[filter team in finance all]
  end
  subgraph hr [hr_key]
    HQ[Query] --> HF[filter team in hr all]
  end
  FF --> C[(Chroma)]
  HF --> C
```

Finance never receives `team: hr` chunks at the **storage query** layer. That is stronger than asking the model “don’t mention HR.”

## Example retrieval path

**Question (general_key):** “How many counselling sessions does the EAP offer?”

1. Embed question.
2. Chroma returns handbook chunks tagged `team: all` (EAP section).
3. Rerank keeps Employee Handbook §8.5.
4. Answer model cites that section.

**Same question (finance_key):** Still works if EAP is in `all` docs; **no** finance-only salary bands appear in candidates.

**Next:** [`3-reranking.md`](./3-reranking.md)