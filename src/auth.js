const DONT_KNOW = "I don't know";

export const API_KEYS = Object.freeze({
  hr_key: "hr",
  finance_key: "finance",
  general_key: "general",
});

export function teamForApiKey(apiKey) {
  if (typeof apiKey !== "string" || apiKey.length === 0) return null;
  return API_KEYS[apiKey] || null;
}

export function bearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== "string") return null;
  const match = authorizationHeader.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

export function allowedTeams(team) {
  if (team === "hr") return ["hr", "all"];
  if (team === "finance") return ["finance", "all"];
  if (team === "general") return ["all"];
  throw new Error("Unknown team");
}

export function notFoundResult() {
  return {
    answer: DONT_KNOW,
    outcome: "dont_know",
    citations: [],
  };
}

export { DONT_KNOW };
