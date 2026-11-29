import { getConfig } from "./config.js";

async function readError(response) {
  return (await response.text()).slice(0, 300);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function googlePost(url, body) {
  let waitMs = 5000;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    if (response.status !== 429 && response.status !== 503) return response;
    const retryAfter = Number(response.headers.get("retry-after"));
    await response.text();
    if (attempt === 6) {
      throw new Error(`Google rate limit persisted (${response.status})`);
    }
    const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : waitMs;
    await sleep(delay);
    waitMs = Math.min(waitMs * 2, 30000);
  }
  throw new Error("Google request failed");
}

async function googleEmbed(texts, config) {
  if (!config.googleKey) {
    throw new Error("Set GOOGLE_API_KEY in .env");
  }
  const model = config.googleEmbeddingModel;
  const vectors = [];
  const batchSize = 8;
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize);
    const response = await googlePost(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents?key=${encodeURIComponent(config.googleKey)}`,
      {
        requests: batch.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
        })),
      },
    );
    if (!response.ok) {
      throw new Error(`Google embeddings failed (${response.status}): ${await readError(response)}`);
    }
    if (offset + batch.length < texts.length) await sleep(1500);
    const payload = await response.json();
    const embeddings = payload.embeddings || [];
    if (embeddings.length !== batch.length) {
      throw new Error("Google returned an unexpected embedding batch");
    }
    for (const item of embeddings) {
      const values = item.values || item.embedding?.values;
      if (!Array.isArray(values)) throw new Error("Google embedding response had no values");
      vectors.push(values);
    }
    process.stderr.write(`Embedded ${vectors.length} of ${texts.length} sections\n`);
  }
  return vectors;
}

async function googleComplete({ system, user, config }) {
  if (!config.googleKey) throw new Error("Set GOOGLE_API_KEY in .env");
  const response = await googlePost(
    `https://generativelanguage.googleapis.com/v1beta/models/${config.googleChatModel}:generateContent?key=${encodeURIComponent(config.googleKey)}`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0 },
    },
  );
  if (!response.ok) {
    throw new Error(`Google chat failed (${response.status}): ${await readError(response)}`);
  }
  const payload = await response.json();
  const text = (payload.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("").trim();
  if (!text) throw new Error("Google returned an empty response");
  return text;
}

async function ollamaEmbedOne(text, config) {
  const modern = await fetch(`${config.ollamaBaseUrl}/api/embed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbeddingModel, input: text }),
    signal: AbortSignal.timeout(60000),
  });
  if (modern.ok) {
    const payload = await modern.json();
    const vector = payload.embeddings?.[0] || payload.embedding;
    if (Array.isArray(vector)) return vector;
  }
  const legacy = await fetch(`${config.ollamaBaseUrl}/api/embeddings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbeddingModel, prompt: text }),
    signal: AbortSignal.timeout(60000),
  });
  if (!legacy.ok) {
    throw new Error(`Ollama embeddings failed (${legacy.status}): ${await readError(legacy)}`);
  }
  const payload = await legacy.json();
  if (!Array.isArray(payload.embedding)) throw new Error("Ollama embedding response had no values");
  return payload.embedding;
}

async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const current = next;
      next += 1;
      results[current] = await fn(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function ollamaEmbed(texts, config) {
  return mapPool(texts, 4, (text) => ollamaEmbedOne(text, config));
}

async function ollamaComplete({ system, user, config }) {
  const response = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: config.ollamaChatModel,
      stream: false,
      options: { temperature: 0 },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) {
    throw new Error(`Ollama chat failed (${response.status}): ${await readError(response)}`);
  }
  const payload = await response.json();
  const text = String(payload.message?.content || "").trim();
  if (!text) throw new Error("Ollama returned an empty response");
  return text;
}

export async function embedTexts(texts, config = getConfig()) {
  if (texts.length === 0) return [];
  if (config.provider === "ollama") return ollamaEmbed(texts, config);
  return googleEmbed(texts, config);
}

export async function complete({ system, user, config = getConfig() }) {
  if (config.provider === "ollama") return ollamaComplete({ system, user, config });
  return googleComplete({ system, user, config });
}
