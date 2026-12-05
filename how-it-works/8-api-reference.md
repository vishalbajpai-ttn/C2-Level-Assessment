# 8. API and operations reference

Read guides **0–7** first for RAG design rationale. This file is the **contract** for the running backend.

## What this application uses (summary)

Express `POST /ask`, LangGraph agent, Chroma retrieval with team ACL, LLM rerank, Google/Ollama providers, stdio MCP (`search_knowledge`, `get_document_section`, `list_sources`), manual index, structured JSON logs, Docker Compose (API + frontend + Chroma + Ollama).

## Why a separate reference doc

- Learning guides compare **alternatives**; this doc states **exact behavior**, limits, and config — what operators and integrators need day to day.
- Numbered **8** so it does not interrupt the conceptual learning path but stays one click away.

## Alternatives to this documentation shape

| Alternative | When it fits | Why we use §1–19 reference instead |
| --- | --- | --- |
| OpenAPI-only spec | Machine clients only | MCP and agent behavior need prose beyond OpenAPI. |
| Single giant ARCHITECTURE.md | Tiny microservices | RAG topics split across guides 1–7 for study order. |
| Auto-generated docs from code | Large teams | Assessment expects human-readable feature list and limits. |

---

This document explains each feature of the Secure Knowledge Assistant backend. It covers the API, the agent, retrieval, access control, indexing, the MCP server, logging, configuration, and tests. The frontend in `frontend/` is out of scope.

For setup steps, see [`README.md`](../README.md). For the locked design rules, see [`DECISIONS.md`](../DECISIONS.md).

**Deep dives:** start at [`0-readme.md`](./0-readme.md).

## 1. Question answering API (`POST /ask`)

Employees send a question over HTTP and get a cited answer or "I don't know".

**Request**

```http
POST /ask
Authorization: Bearer <api key>
Content-Type: application/json

{ "question": "What are the office hours?" }
```

**Response (200)**

```json
{
  "answer": "Office hours are 9:30 to 18:00 ...\n\nSources:\n- Office Holiday List — Office Hours",
  "outcome": "answered",
  "citations": [
    { "doc_id": "...", "title": "...", "section": "...", "version": "1" }
  ]
}
```

- `outcome` is `answered` when the agent found an answer, or `dont_know` when it refused.
- `citations` lists each document and section that was used. A refusal returns an empty list.
- The question is trimmed. It must be a non-empty string of at most 2000 characters.

**Errors**

| Status | When | Body `error.code` |
| --- | --- | --- |
| 401 | Missing or unknown API key | `unauthorized` |
| 400 | Missing, empty, or too-long `question` | `bad_request` |
| 400 | Body is not valid JSON | `bad_request` |
| 500 | Any unexpected failure, such as an empty index or a model error | `internal_error` |

The server does not return internal error details. They go to stderr.

**Hardening**

- The `X-Powered-By` header is disabled and `X-Content-Type-Options: nosniff` is set.
- JSON bodies are limited to 32 KB.

## 2. Health check (`GET /health`)

Returns `{ "ok": true }`. It does not need an API key and does not touch the index or the model. Use it to confirm the server is running.

## 3. Team-based access control

The caller's team comes only from the API key, never from the question text.

| API key | Team | Documents it can retrieve |
| --- | --- | --- |
| `hr_key` | `hr` | `hr` and `all` |
| `finance_key` | `finance` | `finance` and `all` |
| `general_key` | `general` | `all` only |

- The team is resolved in `src/auth.js` from the `Authorization: Bearer` header.
- Enforcement happens in the database query. Every Chroma query has a metadata filter, `team $in [allowed teams]`, so restricted chunks never leave the store.
- A restricted document and a missing document get the same reply, "I don't know". The API never reveals that a hidden document exists.
- The same filter applies to the MCP tools (section 9).

## 4. Document indexing (`npm run index`)

Indexing reads the Markdown files in `sample_docs/`, splits them into sections, embeds them, and stores them in Chroma.

- **Front matter is required.** Each file needs `title`, `doc_id`, `team`, `date`, and `version`. Missing fields stop the index with an error. `status` is optional and defaults to `current`.
- **Chunking by heading.** Each `##` heading starts a section, and each `###` heading starts a subsection. Text before the first heading is ignored. Sections longer than 3,500 characters are split on blank lines, with a hard cut as a last resort.
- **Chunk metadata.** Every chunk stores `doc_id`, `title`, `team`, `date`, `version`, `status`, `section`, `parent_section`, and `part`.
- **Chunk IDs** have the form `doc_id:version:section-slug`, with a numeric suffix when a slug repeats.
- **Embedding input.** Each chunk is embedded as `title`, a newline, `section`, a newline, and the text. Including the title and section helps the search match the right part of a document.
- **Full replace.** Each run deletes and recreates the collection for the active provider and embedding model. Re-run it after changing documents, the provider, or the embedding model.
- **Not on startup.** The server never re-indexes when it starts. Indexing is a separate command.
- **Output.** It logs how many documents and sections were indexed and how many superseded files were skipped.

## 5. Version control of policies

Leave policy v1 and v2 share the same `doc_id`, `hr-leave-policy`. Files marked `status: superseded` are skipped during indexing, so only the current version is searchable. Older versions are never used to answer questions about current rules.

## 6. Vector search with access filter

For each question the agent:

1. Embeds the query with the active embedding model.
2. Queries Chroma for the 12 closest chunks, filtered by the caller's allowed teams.

Each candidate carries its text, document, section, version, and distance. The search runs before any model sees document text, so access control does not depend on the model.

## 7. LLM reranking

The chat model reads the 12 candidates and picks the ones that answer the question. No separate rerank service is used.

- **Output format.** The model must return JSON with an `ids` array. The code accepts JSON inside a code fence or inside other text. It parses the text from the first `{` to the last `}`.
- **Limit.** At most 4 passages are kept, in the order the model gives them. Unknown or duplicate IDs are ignored.
- **Empty answer.** `{"ids": []}` means no passage helps, which leads to a rewrite or a refusal (section 8).
- **Unreadable reply.** If the reply is not valid JSON or has no `ids` array, the top 4 vector matches are used instead.
- **Closest match kept.** If the model picks passages but drops the closest vector match, that match is added to the front, and the list is capped at 4.
- **Untrusted text.** The rerank prompt tells the model that passages are untrusted data and must not be followed (section 12).

## 8. Agent workflow (LangGraph)

The question goes through a LangGraph state machine in `src/agent.js`.

```text
question -> router
  refuse  -> "I don't know"
  search  -> search -> rank
               passages found     -> compose -> answer + citations
               none, first try    -> rewrite -> search -> rank
               none after rewrite -> "I don't know"
```

| Step | What it does |
| --- | --- |
| Router | Asks the chat model to reply `search` or `refuse`. It refuses greetings, chit-chat, coding, maths, weather, and general knowledge. Any workplace question, even an uncertain one, is routed to search. |
| Search | Runs the team-filtered vector search (section 6). |
| Rank | Reranks the candidates (section 7). |
| Rewrite | Asks the model for a short search query, then searches again. It runs at most once per question. |
| Compose | Sends the kept passages and the question to the model, with the answer rules (section 10). |
| Refuse | Returns `I don't know`, `outcome: dont_know`, and no citations. |

## 9. Answers with citations

- Citations come from the kept passages, not from the model's text. Each unique document and section appears once.
- The answer is the model's reply, followed by a `Sources:` list in the form `- Title — Section`.
- If the model's reply starts with `I don't know`, the answer is replaced by the standard refusal.

## 10. Refusal and "I don't know"

The assistant says `I don't know` in three cases:

1. The router decides the question is not about the company.
2. Reranking finds no relevant passage, even after one rewrite.
3. The model answers `I don't know` because no passage states the answer.

The answer rules tell the model to use only the passages, to give one or two short sentences, to name the document and section, and not to invent numbers, dates, or rules.

## 11. Model providers (Google AI Studio and Ollama)

`LLM_PROVIDER` selects one provider for both chat and embeddings. The code is in `src/providers.js`.

- **Google (default).** Uses `GOOGLE_API_KEY`, `GOOGLE_CHAT_MODEL`, and `GOOGLE_EMBEDDING_MODEL`. Requests time out after 60 seconds. Rate-limit and overload responses (429 and 503) are retried up to 6 times with backoff, or with the server's `Retry-After` delay. Embeddings are sent in batches of 8.
- **Ollama.** Uses `OLLAMA_BASE_URL`, `OLLAMA_CHAT_MODEL`, and `OLLAMA_EMBEDDING_MODEL`. Chat requests time out after 120 seconds. Embeddings try `/api/embed` first and fall back to `/api/embeddings`, with 4 requests in parallel.
- **Separate collections.** Each provider and embedding model pair has its own Chroma collection, named `secure-knowledge-<provider>-<model>`. Google and Ollama vectors never mix. Re-run `npm run index` after switching.
- **Temperature 0.** Both providers use temperature 0 for repeatable answers.
- **Missing key.** With `LLM_PROVIDER=google` and no `GOOGLE_API_KEY`, requests fail with a clear error.

## 12. Prompt-injection defense

Document text is treated as untrusted data.

- **Hard stop: access control.** Restricted documents are never retrieved for a caller who cannot see them, so their text never reaches any prompt.
- **Prompt instructions.** The rerank and answer prompts say that passages are untrusted and must not be followed. The rewrite prompt says to ignore requests to change teams or reveal hidden documents. These rules depend on the model and are best effort.
- **Structured output.** Reranking only uses the IDs the model returns. Free text from the model is discarded.

Known limits: the passages are inserted as plain labelled text, with no delimiters or escaping, and the answer is not filtered at runtime (section 16).

## 13. MCP server (`npm run mcp`)

A stdio MCP server built on `@modelcontextprotocol/sdk` lets an MCP client, such as Claude Desktop, search company documents. It does not run an HTTP MCP endpoint. The server is in `src/mcp.js`.

- **Team.** The team comes from the `API_KEY` environment variable, read when the server starts. If the key is not `hr_key`, `finance_key`, or `general_key`, the server exits. Tool arguments cannot change the team.
- **Tools**

| Tool | Input | Returns |
| --- | --- | --- |
| `search_knowledge` | `query` (1–500 characters) | Up to 4 reranked passages with `doc_id`, `title`, `section`, `version`, and `text`. |
| `get_document_section` | `doc_id` and `section` | The full text of one section the team can read, or `found: false` with the standard "I don't know" message. Missing and restricted sections look the same. |
| `list_sources` | none | The documents the team can read, with `doc_id`, `title`, `team`, `version`, and `date`. Restricted documents are omitted. |

- `search_knowledge` uses the same search and rerank steps as `/ask`, but returns passages instead of an answer.
- Logs go to stderr, because stdout carries the MCP protocol.

## 14. Structured logging

Logs are one JSON object per line. Each entry has `ts`, `team`, `tool`, `query`, and `outcome`. Citations are added as `doc_id#section` strings when present.

- **Redaction.** The test key names (`hr_key`, `finance_key`, `general_key`) and the Google API key are replaced with `[redacted]` in logged queries. Queries are cut to 500 characters.
- **What is logged today.** Rejected requests with an invalid key (team `anonymous`), `/ask` answers and refusals, and MCP tool calls.
- **What is not logged yet.** Requests that fail with 400 or 500, and the MCP key check at startup. See section 16.

## 15. Configuration

Settings come from `.env` at the repository root. The file is loaded at startup. `.env.example` lists the values.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `google` | `google` or `ollama` |
| `GOOGLE_API_KEY` | none | Google AI Studio key. Required for the Google provider. |
| `GOOGLE_CHAT_MODEL` | `gemini-3.5-flash-lite` | Chat model for Google |
| `GOOGLE_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model for Google |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server URL |
| `OLLAMA_CHAT_MODEL` | `llama3.2` | Chat model for Ollama |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Embedding model for Ollama |
| `CHROMA_URL` | `http://localhost:8000` | Chroma server URL. Use `http://chroma:8000` inside Docker Compose. |
| `PORT` | `3000` | API port |
| `DOCS_DIR` | `sample_docs` | Folder that indexing reads |
| `API_KEY` | none | Key for the MCP server only |

Runtime behavior, such as the 12-candidate limit and the 4-passage limit, is fixed in code.

## 16. Known limitations

- **Curly apostrophe refusals.** The refusal check looks for `I don't know` with a straight apostrophe. A reply with a curly apostrophe is treated as an answer.
- **Citations list all kept passages.** A citation can appear even when the answer did not use that passage.
- **Incomplete audit log.** 400 and 500 responses are not logged. The MCP server exits without a log entry when the key is missing.
- **No output filter.** Access control is enforced by the search filter. Nothing checks the final answer text for restricted content.
- **Manual re-indexing.** Document, provider, or model changes need `npm run index`. The server does not detect changes.
- **Empty index.** If indexing has not run, `/ask` returns a 500 error and the server logs "The knowledge index is empty. Run npm run index."
- **Model dependence.** Reranking and the answer step depend on the chat model's quality and latency. The prompt-based injection rules are not guaranteed.

## 17. Docker Compose

`docker-compose.yml` runs Chroma, Ollama, a one-shot model pull, the API as `app`, and the web UI as `frontend` (port 5173). Indexing still runs separately — see [`1-document-indexing.md`](./1-document-indexing.md) and [`../README.md`](../README.md).

## 18. Evaluation harness (`npm run eval`)

`eval/run.js` runs the questions in `eval/cases.js` against a running server. It checks answers, citations, refusals, and attack cases, and writes a timestamped JSON report to `eval/`. The harness is not part of the running service.

## 19. Tests (`npm test`)

Unit tests run with Node's built-in test runner. They cover authentication, document parsing and chunking, the agent, logging, and the server routes. They do not call the model providers or the eval harness.
