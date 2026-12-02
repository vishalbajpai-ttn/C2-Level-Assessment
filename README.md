# Secure Knowledge Assistant

Employees ask questions about company documents. The assistant answers only from sections their team is allowed to see, cites the document and section, and says "I don't know" when the visible documents do not contain the answer.

## Agent

```mermaid
flowchart TD
  question[Question] --> router[Route]
  router -->|unrelated| refuse["Refuse: I don't know"]
  router -->|company question| search[Search Chroma with team filter]
  search --> rank[Rerank with the chat model]
  rank -->|relevant passages| answer[Answer and attach citations]
  rank -->|nothing relevant, first try| rewrite[Rewrite the query once]
  rewrite --> search
  rank -->|nothing relevant after rewrite| refuse
```

Access control runs in the search filter, before the model sees any text. Document text is treated as untrusted, including the instruction hidden in the holiday list.

## What you need

- Node.js 22 or newer
- Docker with Compose
- A Google AI Studio key in `.env` for the default provider, or Ollama if you set `LLM_PROVIDER=ollama`

This machine already has Node 22. A Chroma container may already be using port 8000 (`rag-bot-chromadb`). Stop that container before `docker compose up`, because Compose also publishes Chroma on port 8000. Until you start this Compose stack, `npm run index` and `npm start` on the host can use the Chroma server that is already on `http://localhost:8000`.

Ollama is available at `http://localhost:11434` with `nomic-embed-text` and `qwen2.5-coder:7b`. `llama3.2` is not pulled. To use the local models, set `LLM_PROVIDER=ollama` and `OLLAMA_CHAT_MODEL=qwen2.5-coder:7b`, or pull `llama3.2`. Re-run `npm run index` after changing the provider or the embedding model. Google and Ollama vectors are stored in different Chroma collections.

## Setup

```bash
cp .env.example .env
```

Put your Google AI Studio key in `GOOGLE_API_KEY`. Leave `LLM_PROVIDER=google` unless you want Ollama.

```bash
docker compose up -d chroma
npm install
npm run index
npm start
```

`npm run index` reads `sample_docs/`, skips superseded leave policy v1, embeds the current sections, and replaces this app's collection. It does not run on server startup.

The API listens on port 3000.

```bash
curl -s http://localhost:3000/ask \
  -H "Authorization: Bearer hr_key" \
  -H "Content-Type: application/json" \
  -d '{"question":"How many days of annual leave do full-time employees get?"}'
```

Test keys:

| Key | Team | Can retrieve |
| --- | --- | --- |
| `hr_key` | hr | hr and all |
| `finance_key` | finance | finance and all |
| `general_key` | general | all only |

The team comes only from the bearer token. A team named in the question or JSON body is ignored. A restricted document gets the same "I don't know" reply as a missing one.

Each call logs one JSON line to stdout with time, team, tool, query, and outcome. Logs do not include API keys or document text. The MCP process writes those same lines to stderr, because stdout is the MCP protocol.

## MCP

Claude Desktop starts the stdio server. Point `API_KEY` at one test key and set the same model variables you use for the API. Run `npm run index` first.

```json
{
  "mcpServers": {
    "secure-knowledge": {
      "command": "node",
      "args": ["/absolute/path/to/src/mcp.js"],
      "env": {
        "API_KEY": "hr_key",
        "LLM_PROVIDER": "google",
        "GOOGLE_API_KEY": "set-this-locally",
        "CHROMA_URL": "http://localhost:8000"
      }
    }
  }
}
```

Tools: `search_knowledge`, `get_document_section`, and `list_sources`. None of them accept a team argument.

## Docker Compose

The repo root `Dockerfile` runs the API. `frontend/Dockerfile` builds the React UI and serves it with nginx, proxying `POST /ask` to the `app` service.

| Service | Port (host) | Role |
| --- | --- | --- |
| `chroma` | 8000 | Vector store |
| `ollama` | 11434 | Local models when `LLM_PROVIDER=ollama` |
| `app` | 3000 | Express API |
| `frontend` | 5173 | Web UI |

Start the full stack (Chroma, Ollama model pull, API, UI):

```bash
docker compose up --build -d
```

Index the corpus once (required before `/ask` works). Either on the host:

```bash
npm run index
```

Or inside Compose (same image and env as `app`):

```bash
docker compose --profile index run --rm index
```

Open [http://localhost:5173](http://localhost:5173) for the UI, or call the API on port 3000. Do not run `npm start` on the host while the `app` container is bound to port 3000.

API-only or Chroma-only:

```bash
docker compose up -d chroma app
```

Copy `.env` from `.env.example` before the first `docker compose up`; the `app` and `index` services read it via `env_file`.

## Tests

```bash
npm test
```

The evaluation question set and accuracy report are a later phase. They are not part of indexing or the agent.

## Learning guides

RAG learning guides are numbered in [`rag-learning-path/`](./rag-learning-path/0-readme.md) (`0-readme.md` through `8-api-reference.md`). Start at [`rag-learning-path/0-readme.md`](./rag-learning-path/0-readme.md).
