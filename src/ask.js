import { buildAgent } from "./agent.js";
import { complete } from "./providers.js";
import { rerankCandidates, searchCandidates } from "./retrieve.js";

let agent;

export async function ask({ question, team }) {
  if (!agent) {
    agent = buildAgent({ searchCandidates, rerank: rerankCandidates, complete });
  }
  const state = await agent.invoke({ question, team });
  return {
    answer: state.answer,
    outcome: state.outcome,
    citations: state.citations,
  };
}
