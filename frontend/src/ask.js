export async function askQuestion({ question, apiKey }) {
  const response = await fetch("/ask", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ question }),
  });
  const text = await response.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = {};
  }
  if (!response.ok) {
    const message = body.error?.message || `The assistant returned HTTP ${response.status}.`;
    throw new Error(message);
  }
  return body;
}
