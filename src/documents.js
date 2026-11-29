import fs from "node:fs/promises";
import path from "node:path";

const MAX_CHUNK_CHARS = 3500;

export function parseFrontMatter(raw) {
  const match = String(raw).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Missing front matter");
  }
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const index = line.indexOf(":");
    if (index === -1) continue;
    meta[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return { meta, body: match[2] };
}

export function isSuperseded(meta) {
  return String(meta.status || "").toLowerCase().startsWith("superseded");
}

function splitLong(text) {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const parts = [];
  const paragraphs = text.split(/\n{2,}/);
  let current = "";
  for (const paragraph of paragraphs) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (next.length > MAX_CHUNK_CHARS && current) {
      parts.push(current);
      current = paragraph;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts.flatMap((part) => {
    if (part.length <= MAX_CHUNK_CHARS) return [part];
    const slices = [];
    for (let offset = 0; offset < part.length; offset += MAX_CHUNK_CHARS) {
      slices.push(part.slice(offset, offset + MAX_CHUNK_CHARS));
    }
    return slices;
  });
}

export function chunkMarkdown(meta, body) {
  const chunks = [];
  let parent = "";
  let section = "";
  let lines = [];

  function flush() {
    if (!section) return;
    const text = lines.join("\n").trim();
    lines = [];
    if (!text) return;
    for (const part of splitLong(text)) {
      chunks.push({
        title: meta.title,
        doc_id: meta.doc_id,
        team: meta.team,
        date: meta.date,
        version: meta.version,
        status: meta.status || "current",
        section,
        parent_section: parent && parent !== section ? parent : "",
        text: part,
      });
    }
  }

  for (const line of String(body).split(/\r?\n/)) {
    const heading2 = line.match(/^##\s+(.+?)\s*$/);
    const heading3 = line.match(/^###\s+(.+?)\s*$/);
    if (heading2) {
      flush();
      parent = heading2[1];
      section = heading2[1];
    } else if (heading3) {
      flush();
      section = heading3[1];
    } else if (section) {
      lines.push(line);
    }
  }
  flush();
  return chunks;
}

function slug(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "section";
}

export function assignChunkIds(chunks) {
  const seen = new Map();
  return chunks.map((chunk, part) => {
    const base = `${chunk.doc_id}:${chunk.version}:${slug(chunk.section)}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return {
      ...chunk,
      part,
      id: count === 0 ? base : `${base}:${count}`,
    };
  });
}

function requireMeta(meta, file) {
  for (const key of ["title", "doc_id", "team", "date", "version"]) {
    if (!meta[key]) throw new Error(`${file} is missing front matter field ${key}`);
  }
}

export async function loadDocuments(docsDir) {
  const entries = (await fs.readdir(docsDir)).filter((name) => name.endsWith(".md")).sort();
  const documents = [];
  for (const file of entries) {
    const raw = await fs.readFile(path.join(docsDir, file), "utf8");
    const { meta, body } = parseFrontMatter(raw);
    requireMeta(meta, file);
    if (isSuperseded(meta)) {
      documents.push({ file, meta, skipped: true, chunks: [] });
      continue;
    }
    documents.push({
      file,
      meta,
      skipped: false,
      chunks: assignChunkIds(chunkMarkdown(meta, body)),
    });
  }
  return documents;
}

export function searchableChunks(documents) {
  return documents.filter((document) => !document.skipped).flatMap((document) => document.chunks);
}
