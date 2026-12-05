# 1. Document indexing

## What this application uses

- **Chunking:** `##` and `###` headings; sections over ~3,500 characters split on paragraphs (`src/documents.js`).
- **Source:** YAML front matter; skip `status: superseded` (leave policy v1).
- **Embeddings:** Same provider as chat — Google `gemini-embedding-001` or Ollama `nomic-embed-text`; input is `title + section + text`.
- **Store:** Chroma in Docker; collection replaced on each `npm run index`; name `secure-knowledge-<provider>-<model>`.
- **Metadata on every chunk:** `doc_id`, `team`, `version`, `section`, etc., for ACL and citations.

## Why we chose it

- Policies are already written with clear section headings — natural chunk boundaries and citation labels.
- `team` on chunks lets Chroma enforce access **before** any LLM sees text.
- Full collection replace avoids mixing embeddings when switching provider or model.
- Manual index matches assessment rule: no surprise re-index on server start.

## Alternatives we did not use

Rows mix **chunking**, **index maintenance**, **vector storage**, and **retrieval style**. The **Really about** column labels which part of the pipeline each row concerns (all of them still apply at index or store setup time, not at query time, except BM25-only which is how you would search).

| Alternative | Really about | Example use case when it fits | Why not here |
| --- | --- | --- | --- |
| Fixed-size token windows | Chunking | Slack export RAG with no headings | Splits mid-policy; weak section citations. |
| LLM semantic chunking | Chunking | Scanned PDF handbooks | Cost, non-determinism on re-index. |
| Parent–child chunks | Chunking | 50-page legal clauses needing wide context | Extra join logic; corpus is small. |
| One file = one vector | Chunking (coarse) | 5-page glossary | Handbook-sized docs; noisy retrieval. |
| Incremental upsert index | Index update strategy | Nightly wiki sync | No change detection in scope; full replace is simpler. |
| Pinecone / managed vector DB | Vector store / hosting | Multi-region SaaS at high QPS | Chroma + Docker enough for 12 docs and local eval. |
| BM25-only index | Retrieval (lexical), not embeddings | Exact error-code lookup tables | We need semantic paraphrase (“PTO” vs “annual leave”). |

---

Indexing turns Markdown policies into searchable **chunks** with **metadata** and **embeddings** in Chroma. This project indexes only `sample_docs/` via `npm run index` (or `docker compose --profile index run --rm index`). The API never re-indexes on startup.

## What happens in this project

```mermaid
flowchart LR
  MD[Markdown in sample_docs] --> FM[Parse front matter]
  FM --> SKIP{status superseded?}
  SKIP -->|yes| OUT[Skip file]
  SKIP -->|no| CH[Chunk by ## and ###]
  CH --> META[Attach doc_id team version section]
  META --> EMB[Embed title + section + text]
  EMB --> CHR[Replace Chroma collection]
```

| Step | Implementation | Why |
| --- | --- | --- |
| Source format | Markdown with YAML front matter | Matches handbook-style docs; section titles become natural chunk boundaries. |
| Chunking | `##` sections; `###` subsections; max ~3,500 chars | Keeps one policy section per chunk; avoids huge embedding inputs. |
| Embedding input | `title`, `section`, `text` concatenated | Improves retrieval when questions mention a topic name or section. |
| Metadata | `doc_id`, `team`, `version`, `section`, etc. | Powers **access control filters** and citations. |
| Index update | Delete and recreate collection per provider/model | Prevents mixing vectors from different embedding models. |
| Superseded docs | Skip `status: superseded` (e.g. leave policy v1) | Only **current** policy text is searchable. |

Code: `src/documents.js`, `src/index-docs.js`, `src/store.js`.

## Chunking strategies (options)

| Strategy | How it works | Good for | Weak for |
| --- | --- | --- | --- |
| **Fixed token/char windows** | Split every N tokens with optional overlap | Logs, chats, PDFs with poor structure | Handbooks with clear headings; splits mid-sentence. |
| **Heading-based (this project)** | One chunk per `##` / `###` | Policy docs, wikis, runbooks | Unstructured blobs with no headings. |
| **Semantic / LLM chunking** | Model proposes split points | Messy PDFs, narrative reports | Cost, latency, non-determinism on re-index. |
| **Parent–child** | Small child chunks for search, large parent for context | Long sections needing precise retrieval + wide context | Extra storage and join logic at answer time. |
| **Sentence / paragraph** | Fine-grained units | FAQ-style short facts | Many tiny chunks; weaker section-level citations. |
| **One doc = one chunk** | Whole file embedded | Tiny glossaries | Employee handbook-sized docs; retrieval noise. |

**Example — heading-based (this use case):**  
Question *"How many annual leave days?"* matches chunk `hr-leave-policy` / section `Annual Leave` because the section body is one embedding unit.

**Example — fixed window:**  
Same question might return a window that includes leave days plus unrelated sick-leave text, hurting rerank and citations.

### Other chunking approaches (not in the table above)

Reference-only patterns you may see elsewhere. **This repo does not implement them**; `sample_docs/` Markdown with `##` / `###` headings is enough for the assessment corpus.

| Approach | How it works | Typical use case |
| --- | --- | --- |
| **Recursive text splitting** | Split in order: paragraphs → lines → sentences → characters (common in framework “text splitters”) | Plain text with no reliable headings |
| **Layout-aware / OCR structure** | Chunk by PDF page, column, table, or detected headings from layout | Scanned PDFs, forms, slides |
| **Table-aware chunking** | One row or one table block per chunk, sometimes with header row repeated | Band tables, audit matrices |
| **Token-aligned windows** | Split on embedding-model token boundaries with overlap | Stay under model context limits precisely |
| **Proposition / atomic facts** | LLM rewrites content into one fact per line, then embed each | Dense fact QA; many tiny chunks |
| **Time- or session-based** | Split logs/chat by day, channel, or conversation session | Slack exports, support ticket threads |
| **Code-structure chunking** | Split on functions, classes, or file modules | Source-code RAG, not policy Markdown |
| **Summary-enriched chunks** | Small chunks for search; prepend section or doc summary to embedding text | Vague queries; extra LLM cost at index time |

Fixed windows with **heavy overlap** are a variant of the first table row, not a separate algorithm. **Parent–child** and **one doc = one chunk** are already listed above.

## Embedding and storage options

| Option | Role here | Typical use case |
| --- | --- | --- |
| **Dense embeddings (chosen)** | Google `gemini-embedding-001` or Ollama `nomic-embed-text` | Semantic “what is this about?” search across wording variants. |
| **Sparse (BM25) in parallel** | Not used alone; see [`2-vector-search-and-query.md`](./2-vector-search-and-query.md) | Exact terms: SKUs, error codes, legal citations. |
| **Multi-vector per chunk** | Not used | ColBERT-style late interaction for higher recall at scale. |
| **Vector DB** | **Chroma** in Docker | Local dev, metadata filters, small corpus (12 docs). |
| Alternatives | Pinecone, Weaviate, pgvector, Qdrant | Managed scale, hybrid search built-in, SQL joins with app data. |

Collection name pattern: `secure-knowledge-<provider>-<embedding-model>`. Switching `LLM_PROVIDER` or embedding model requires a full re-index.

## Metadata design

Access control depends on indexing metadata, not on the LLM:

| Field | Purpose |
| --- | --- |
| `team` | `hr`, `finance`, or `all` — filtered at query time |
| `doc_id` + `version` | Citations and policy versioning |
| `section` | Human-readable citation label |
| `status` | Exclude superseded sources from the index |

```mermaid
flowchart TB
  subgraph index_time [Index time]
    C[Chunk] --> M[Metadata on every vector]
  end
  subgraph query_time [Query time]
    Q[Employee question] --> F["Chroma filter: team in allowed set"]
    F --> V[Only visible chunks returned]
  end
```

## Operational choices

| Decision | This project | Alternative |
| --- | --- | --- |
| When to index | Manual CLI / Compose profile | Auto on deploy (risk: surprise cost/downtime). |
| Incremental updates | Full replace | Upsert by chunk ID; needs change detection. |
| What not to index | `DECISIONS.md`, answer keys, superseded v1 | Prevents leakage and stale policy answers. |

## Failure modes to expect

- **Empty index** → `/ask` returns 500; message says to run `npm run index`.
- **Wrong embedding model** → poor recall until you re-index with the model you query with.
- **Oversized section** → split on paragraphs then hard cut at 3,500 characters (`splitLong` in `src/documents.js`).

**Next:** [`2-vector-search-and-query.md`](./2-vector-search-and-query.md)