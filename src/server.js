import "./load-env.js";
import { fileURLToPath } from "node:url";
import express from "express";
import { ask as defaultAsk } from "./ask.js";
import { bearerToken, teamForApiKey } from "./auth.js";
import { getConfig } from "./config.js";
import { logCall } from "./log.js";

export function createApp({ ask = defaultAsk } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use(express.json({ limit: "32kb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/ask", async (req, res) => {
    const team = teamForApiKey(bearerToken(req.get("authorization")));
    if (!team) {
      logCall({ team: "anonymous", tool: "POST /ask", query: "", outcome: "unauthorized" });
      res.status(401).json({ error: { code: "unauthorized", message: "Invalid API key" } });
      return;
    }

    const question = req.body?.question;
    if (typeof question !== "string" || question.trim().length === 0 || question.length > 2000) {
      res.status(400).json({ error: { code: "bad_request", message: "question is required" } });
      return;
    }

    const result = await ask({ question: question.trim(), team });
    logCall({
      team,
      tool: "POST /ask",
      query: question.trim(),
      outcome: result.outcome,
      citations: result.citations,
    });
    res.json({
      answer: result.answer,
      outcome: result.outcome,
      citations: result.citations,
    });
  });

  app.use((error, _req, res, _next) => {
    if (error.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "bad_request", message: "Request body must be JSON" } });
      return;
    }
    process.stderr.write(`${error.message}\n`);
    res.status(500).json({ error: { code: "internal_error", message: "The assistant could not answer." } });
  });

  return app;
}

export function startServer() {
  const config = getConfig();
  const server = createApp().listen(config.port, () => {
    process.stderr.write(`Listening on ${config.port}\n`);
  });
  function shutdown() {
    server.close(() => process.exit(0));
  }
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer();
}
