import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function getConfig() {
  const provider = (process.env.LLM_PROVIDER || "google").trim().toLowerCase();
  if (provider !== "google" && provider !== "ollama") {
    throw new Error("LLM_PROVIDER must be google or ollama");
  }

  return {
    rootDir,
    provider,
    port: Number(process.env.PORT || 3000),
    chromaUrl: (process.env.CHROMA_URL || "http://localhost:8000").replace(/\/$/, ""),
    googleKey: (process.env.GOOGLE_API_KEY || "").trim(),
    googleChatModel: process.env.GOOGLE_CHAT_MODEL || "gemini-3.5-flash-lite",
    googleEmbeddingModel: process.env.GOOGLE_EMBEDDING_MODEL || "gemini-embedding-001",
    ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, ""),
    ollamaChatModel: process.env.OLLAMA_CHAT_MODEL || "llama3.2",
    ollamaEmbeddingModel: process.env.OLLAMA_EMBEDDING_MODEL || "nomic-embed-text",
    docsDir: path.resolve(rootDir, process.env.DOCS_DIR || "sample_docs"),
  };
}

export function embeddingIdentity(config = getConfig()) {
  if (config.provider === "ollama") {
    return { provider: "ollama", model: config.ollamaEmbeddingModel };
  }
  return { provider: "google", model: config.googleEmbeddingModel };
}

export function collectionName(config = getConfig()) {
  const { provider, model } = embeddingIdentity(config);
  const slug = `${provider}-${model}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `secure-knowledge-${slug}`.slice(0, 63);
}
