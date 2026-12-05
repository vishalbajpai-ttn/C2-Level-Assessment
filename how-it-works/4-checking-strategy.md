# 4. Checking strategy (decisions and refusals)

## What this application uses

- **Auth check:** Bearer key → team; unknown key → HTTP 401 (`src/auth.js`).
- **Router:** LLM returns `search` or `refuse` for off-topic chit-chat (`src/agent.js`).
- **ACL check:** Chroma metadata filter on every retrieval — not LLM-mediated.
- **Rerank gate:** Empty passage list → one rewrite → second search/rerank → refuse.
- **Answer gate:** Model must not invent facts; leading `I don't know` → standard refusal.
- **Citations:** Built from kept passages in code, not from model prose.
- **Refusal text:** Same exact `I don't know` for missing facts **and** hidden documents.

## Why we chose it

- Multiple **narrow** checks beat one huge prompt for reliability and debugging.
- Hard ACL means finance never **retrieves** HR chunks — eval attacks depend on this.
- Uniform refusal prevents **existence leakage** (“you don’t have access” vs “not found”).
- One rewrite limits latency while helping vague questions.

## Alternatives we did not use

| Alternative | Example use case when it fits | Why not here |
| --- | --- | --- |
| Keyword router only | Fixed FAQ with 20 intents | Too brittle for diverse HR phrasing. |
| Always search (no router) | Internal search box, no generation | Wastes LLM on weather and coding questions. |
| Distance threshold refuse | Calibrated embedding with scored dev set | No threshold tuning data; rerank handles relevance. |
| “Access denied” vs “not found” messages | Admin console for power users | Assessment requires indistinguishable replies. |
| Clarifying questions | Multi-site “which office?” flows | Out of scope; stateless single-shot API. |
| LLM-as-judge on every answer | Research chatbots | Too slow/expensive for `/ask` path. |
| Self-consistency (3 answers vote) | High-stakes medical Q&A | 3× cost; not required for policy bot. |

---

“Checking” here means **every place the pipeline decides** whether to continue, narrow context, or stop with `I don't know`. In this app, checking is layered: cheap rules first where possible, then model judgment on retrieved text only.

## Pipeline overview

```mermaid
flowchart TD
  Q[Question + API key → team] --> R{Router: search or refuse?}
  R -->|refuse| DK1[I don't know]
  R -->|search| VS[Vector search 12 chunks ACL filtered]
  VS --> RR{Rerank: any relevant passages?}
  RR -->|yes ≤4 passages| AN[Answer model]
  RR -->|no, rewrites = 0| RW[Rewrite query once]
  RW --> VS
  RR -->|no after rewrite| DK2[I don't know]
  AN --> AR{Answer starts with I don't know?}
  AR -->|yes| DK3[I don't know]
  AR -->|no| OK[Answer + citations]
```

Code: `src/agent.js`, `src/retrieve.js`, `src/auth.js`.

## Checking layers in this project

| Layer | Mechanism | What it checks | On failure |
| --- | --- | --- | --- |
| **Auth** | Bearer API key → team | Caller identity | HTTP 401 |
| **Router** | LLM, one word: `search` / `refuse` | Is this a company-knowledge question? | Skip retrieval; refuse |
| **ACL at store** | Chroma metadata `team $in [...]` | Chunk visibility | Chunk never returned (same as missing) |
| **Rerank gate** | LLM JSON `ids` or fallback top-4 | Do passages help answer the question? | Rewrite once, then refuse |
| **Answer gate** | LLM + post-check regex | Does passage text support an answer? | Refuse if model says `I don't know` |
| **Citation source** | Code, not model | What to cite | From kept passages only |

Team is **never** taken from the question text — only from the API key. That is a security check, not an LLM check.

## Router strategies (options)

| Strategy | Example | Use case |
| --- | --- | --- |
| **LLM router (chosen)** | “Reply `search` or `refuse`” | Flexible boundary between HR chat and “write me Python.” |
| **Keyword / intent classifier** | Regex on “salary”, “leave”, “CVE” | Fast, cheap; brittle on paraphrase. |
| **Embedding similarity to “in-scope” centroid** | Compare question to exemplar embeddings | Good for fixed domains with labeled examples. |
| **Always search** | No router | Maximum recall; wastes tokens on chit-chat. |
| **Always refuse without tool** | No RAG | High safety; useless product. |
| **Separate moderation API** | OpenAI moderation, Llama Guard | Toxicity / policy; not “is this HR?” |

**This use case:** Workplace questions are diverse (“Band C”, “on-call”, “assembly point”). A small **LLM router** with a strict prompt (refuse only clear off-topic) sends borderline HR questions to search instead of blocking them.

**Example:** *“What’s the weather?”* → `refuse`. *“What is Band C salary?”* → `search` (even if the user lacks finance access — ACL handles leakage later).

## Relevance checking (after retrieval)

| Strategy | This project? | Use case |
| --- | --- | --- |
| **Top-k cosine only** | Partial (k=12 before rerank) | High-speed baseline; weak on multi-intent questions. |
| **LLM rerank + empty `ids`** | Yes | “Do these passages actually answer?” |
| **Score threshold on distance** | No fixed threshold | Tune when you have calibration data per embedding model. |
| **Cross-encoder scores** | Not used | Production rerank without generative JSON parsing. |
| **LLM-as-judge on final answer** | Not in API path | Offline eval or human-in-the-loop review. |
| **Self-consistency / voting** | No | Reduce hallucination; 3× cost. |

**Rewrite as second check:** If rerank returns no passages, one **query rewrite** runs (`REWRITE_SYSTEM` in `src/agent.js`), then search + rerank again. Only **one** rewrite — limits latency and query drift.

## Refusal strategies (options)

| Strategy | Behavior | Example use case |
| --- | --- | --- |
| **Uniform string (chosen)** | Always exact `I don't know` | Hidden docs indistinguishable from missing facts |
| **Different messages** | “No access” vs “Not found” | Internal admin tools; **bad** for this assessment (leaks existence). |
| **Structured outcome** | `outcome: dont_know` in JSON | Machine-readable eval (this project uses it). |
| **Abstain with confidence** | “I’m unsure (0.4)” | Research assistants; needs calibrated models. |
| **Ask clarifying question** | “Which office?” | Multi-site HR; not implemented here. |

## What we picked and why (summary)

1. **Router + rerank + answer** — three model checks, each with a narrow job, instead of one giant prompt.
2. **Hard ACL before any model sees restricted text** — checking at the database, not in the prompt.
3. **Single rewrite** — balances recall for vague questions vs cost.
4. **Same refusal for ACL and missing info** — required by the assessment’s security story.

## Comparison diagram

```mermaid
flowchart LR
  subgraph strong [Strong guarantees]
    ACL[Metadata filter in Chroma]
  end
  subgraph best_effort [Best effort]
    P[Prompt: passages untrusted]
    R[Router / rerank / answer prompts]
  end
  ACL --> V[Restricted text never retrieved]
  P --> M[Model may still be manipulated if text is retrieved]
```

**Next:** [`5-prompt-injection-and-guardrails.md`](./5-prompt-injection-and-guardrails.md)