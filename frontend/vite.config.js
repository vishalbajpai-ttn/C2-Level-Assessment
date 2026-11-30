import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Same resolution as src/config.js and src/providers.js: LLM_PROVIDER picks the provider, and that
// provider's chat model variable (with the same defaults) is the model the API calls.
// Only these two names are passed to the page. The API key and other variables are not.
function activeModel(mode) {
  const env = { ...loadEnv(mode, repoRoot, ""), ...process.env };
  const provider = (env.LLM_PROVIDER || "google").trim().toLowerCase();
  const model =
    provider === "ollama"
      ? env.OLLAMA_CHAT_MODEL || "llama3.2"
      : env.GOOGLE_CHAT_MODEL || "gemini-3.5-flash-lite";
  return { provider, model };
}

export default defineConfig(({ mode }) => {
  const { provider, model } = activeModel(mode);
  return {
    plugins: [react()],
    define: {
      __LLM_PROVIDER__: JSON.stringify(provider),
      __LLM_MODEL__: JSON.stringify(model),
    },
    server: {
      port: 5173,
      fs: { allow: [repoRoot] },
      proxy: {
        "/ask": "http://localhost:3000",
      },
    },
  };
});
