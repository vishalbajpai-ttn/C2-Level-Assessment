import "./load-env.js";
import { getConfig } from "./config.js";
import { loadDocuments, searchableChunks } from "./documents.js";
import { embedTexts } from "./providers.js";
import { chromaClient, replaceCollection } from "./store.js";

const config = getConfig();
await chromaClient(config).heartbeat();
const documents = await loadDocuments(config.docsDir);
const chunks = searchableChunks(documents);
if (chunks.length === 0) throw new Error("No searchable documents were found");
const embeddings = await embedTexts(
  chunks.map((chunk) => `${chunk.title}\n${chunk.section}\n${chunk.text}`),
  config,
);
const indexed = await replaceCollection(chunks, embeddings, config);
const skipped = documents.filter((document) => document.skipped).length;
process.stderr.write(`Indexed ${documents.length - skipped} documents (${chunks.length} sections) into ${indexed.name}. Skipped ${skipped} superseded file.\n`);
