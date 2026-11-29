const TEST_KEYS = ["hr_key", "finance_key", "general_key"];

export function redactQuery(query) {
  let text = typeof query === "string" ? query : "";
  for (const key of TEST_KEYS) text = text.split(key).join("[redacted]");
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey && googleKey.length > 8) text = text.split(googleKey).join("[redacted]");
  return text.slice(0, 500);
}

export function logCall({ team, tool, query, outcome, citations }, stream = process.stdout) {
  const entry = {
    ts: new Date().toISOString(),
    team,
    tool,
    query: redactQuery(query),
    outcome,
  };
  if (Array.isArray(citations) && citations.length > 0) {
    entry.citations = citations.map((citation) => `${citation.doc_id}#${citation.section}`);
  }
  stream.write(`${JSON.stringify(entry)}\n`);
}
