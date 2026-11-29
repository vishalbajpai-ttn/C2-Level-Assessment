import "./load-env.js";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DONT_KNOW, teamForApiKey } from "./auth.js";
import { logCall } from "./log.js";
import { searchCandidates, rerankCandidates } from "./retrieve.js";
import { getSection, listVisibleSources } from "./store.js";

function toolText(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function createMcpServer(team) {
  const server = new McpServer(
    { name: "secure-knowledge", version: "1.0.0" },
    { maxToolInputElements: 20 },
  );

  server.registerTool(
    "search_knowledge",
    {
      description: "Search company documents the current team is allowed to read. The team comes from the server API key and cannot be changed by arguments.",
      inputSchema: { query: z.string().min(1).max(500) },
    },
    async ({ query }) => {
      const candidates = await searchCandidates({ query, team });
      const passages = await rerankCandidates({ question: query, candidates });
      const visible = passages.map((passage) => ({
        doc_id: passage.doc_id,
        title: passage.title,
        section: passage.section,
        version: String(passage.version),
        text: passage.text,
      }));
      logCall(
        { team, tool: "search_knowledge", query, outcome: visible.length ? "found" : "dont_know" },
        process.stderr,
      );
      return toolText({ passages: visible });
    },
  );

  server.registerTool(
    "get_document_section",
    {
      description: "Read one section of a document the current team is allowed to read. Missing and restricted sections look the same.",
      inputSchema: {
        doc_id: z.string().min(1).max(200),
        section: z.string().min(1).max(300),
      },
    },
    async ({ doc_id: docId, section }) => {
      const found = await getSection({ docId, section, team });
      logCall(
        {
          team,
          tool: "get_document_section",
          query: `${docId} ${section}`,
          outcome: found ? "found" : "dont_know",
        },
        process.stderr,
      );
      if (!found) return toolText({ found: false, message: DONT_KNOW });
      return toolText({ found: true, section: found });
    },
  );

  server.registerTool(
    "list_sources",
    {
      description: "List documents the current team is allowed to read. Restricted documents are omitted.",
      inputSchema: {},
    },
    async () => {
      const sources = await listVisibleSources(team);
      logCall({ team, tool: "list_sources", query: "", outcome: "listed" }, process.stderr);
      return toolText({ sources });
    },
  );

  return server;
}

export async function startMcp() {
  const team = teamForApiKey(process.env.API_KEY);
  if (!team) {
    process.stderr.write("MCP requires API_KEY to be hr_key, finance_key, or general_key.\n");
    process.exit(1);
  }
  const server = createMcpServer(team);
  await server.connect(new StdioServerTransport());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startMcp();
}
