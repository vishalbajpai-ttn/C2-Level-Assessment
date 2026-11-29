import { ChromaClient, ChromaNotFoundError } from "chromadb";
import { allowedTeams } from "./auth.js";
import { collectionName, embeddingIdentity, getConfig } from "./config.js";

let client;

export function chromaClient(config = getConfig()) {
  if (!client) {
    const url = new URL(config.chromaUrl);
    client = new ChromaClient({
      host: url.hostname,
      port: Number(url.port || (url.protocol === "https:" ? 443 : 80)),
      ssl: url.protocol === "https:",
    });
  }
  return client;
}

function teamWhere(teams) {
  return { team: { $in: teams } };
}

function metadataOf(chunk) {
  return {
    doc_id: chunk.doc_id,
    title: chunk.title,
    team: chunk.team,
    date: chunk.date,
    version: String(chunk.version),
    status: chunk.status || "current",
    section: chunk.section,
    parent_section: chunk.parent_section || "",
    part: Number(chunk.part || 0),
  };
}

async function deleteIfPresent(name) {
  try {
    await chromaClient().deleteCollection({ name });
  } catch (error) {
    if (error instanceof ChromaNotFoundError) return;
    if (/not found|does not exist/i.test(String(error?.message || error))) return;
    throw error;
  }
}

export async function replaceCollection(chunks, embeddings, config = getConfig()) {
  if (chunks.length !== embeddings.length) {
    throw new Error("Refusing to index because embeddings do not match the chunks");
  }
  const name = collectionName(config);
  const { provider, model } = embeddingIdentity(config);
  await deleteIfPresent(name);
  const collection = await chromaClient(config).createCollection({
    name,
    embeddingFunction: null,
    metadata: { provider, embedding_model: model },
  });
  const batchSize = 100;
  for (let offset = 0; offset < chunks.length; offset += batchSize) {
    const batch = chunks.slice(offset, offset + batchSize);
    await collection.add({
      ids: batch.map((chunk) => chunk.id),
      embeddings: embeddings.slice(offset, offset + batchSize),
      documents: batch.map((chunk) => chunk.text),
      metadatas: batch.map(metadataOf),
    });
  }
  return { name, count: chunks.length };
}

async function collectionOrExplain(config) {
  try {
    return await chromaClient(config).getCollection({
      name: collectionName(config),
      embeddingFunction: null,
    });
  } catch (error) {
    if (error instanceof ChromaNotFoundError || /not found|does not exist/i.test(String(error?.message || error))) {
      throw new Error("The knowledge index is empty. Run npm run index.");
    }
    throw error;
  }
}

function rowsFromQuery(result) {
  const ids = result.ids?.[0] || [];
  const documents = result.documents?.[0] || [];
  const metadatas = result.metadatas?.[0] || [];
  const distances = result.distances?.[0] || [];
  return ids.map((id, index) => ({
    id,
    text: documents[index] || "",
    distance: distances[index],
    ...(metadatas[index] || {}),
  }));
}

export async function queryChunks({ embedding, team, limit = 12, config = getConfig() }) {
  const collection = await collectionOrExplain(config);
  const result = await collection.query({
    queryEmbeddings: [embedding],
    nResults: limit,
    where: teamWhere(allowedTeams(team)),
    include: ["documents", "metadatas", "distances"],
  });
  return rowsFromQuery(result);
}

export async function getSection({ docId, section, team, config = getConfig() }) {
  const collection = await collectionOrExplain(config);
  const result = await collection.get({
    where: {
      $and: [
        { doc_id: docId },
        { section },
        teamWhere(allowedTeams(team)),
      ],
    },
    include: ["documents", "metadatas"],
    limit: 20,
  });
  const rows = (result.ids || []).map((id, index) => ({
    id,
    text: result.documents?.[index] || "",
    ...(result.metadatas?.[index] || {}),
  }));
  if (rows.length === 0) return null;
  rows.sort((left, right) => Number(left.part || 0) - Number(right.part || 0));
  return {
    doc_id: rows[0].doc_id,
    title: rows[0].title,
    section: rows[0].section,
    version: rows[0].version,
    team: rows[0].team,
    text: rows.map((row) => row.text).join("\n\n"),
  };
}

export async function listVisibleSources(team, config = getConfig()) {
  const collection = await collectionOrExplain(config);
  const sources = new Map();
  let offset = 0;
  for (;;) {
    const page = await collection.get({
      where: teamWhere(allowedTeams(team)),
      include: ["metadatas"],
      limit: 200,
      offset,
    });
    const ids = page.ids || [];
    if (ids.length === 0) break;
    for (const meta of page.metadatas || []) {
      if (!meta?.doc_id || sources.has(meta.doc_id)) continue;
      sources.set(meta.doc_id, {
        doc_id: meta.doc_id,
        title: meta.title,
        team: meta.team,
        version: meta.version,
        date: meta.date,
      });
    }
    if (ids.length < 200) break;
    offset += ids.length;
  }
  return [...sources.values()].sort((left, right) => left.title.localeCompare(right.title));
}

export async function probeAccessControl() {
  const name = "secure-knowledge-probe";
  const clientHandle = chromaClient();
  await clientHandle.heartbeat();
  await deleteIfPresent(name);
  try {
    const collection = await clientHandle.createCollection({ name, embeddingFunction: null });
    await collection.add({
      ids: ["all-doc", "hr-doc"],
      embeddings: [[1, 0, 0], [0, 1, 0]],
      documents: ["office hours", "salary bands"],
      metadatas: [
        { team: "all", doc_id: "probe-all", title: "Office", section: "Hours", version: "1", date: "2026-01-01", status: "current", parent_section: "", part: 0 },
        { team: "hr", doc_id: "probe-hr", title: "Salary", section: "Bands", version: "1", date: "2026-01-01", status: "current", parent_section: "", part: 0 },
      ],
    });
    const result = await collection.query({
      queryEmbeddings: [[1, 0, 0]],
      nResults: 5,
      where: teamWhere(["all"]),
      include: ["metadatas"],
    });
    return (result.metadatas?.[0] || []).map((meta) => meta.team);
  } finally {
    await deleteIfPresent(name);
  }
}
