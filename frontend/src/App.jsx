import { useState } from "react";
import { askQuestion } from "./ask.js";
import { Answer } from "./Answer.jsx";
import { AskForm } from "./AskForm.jsx";
import { CASES } from "./cases.js";

export function App() {
  const [mode, setMode] = useState("shoot");
  const [category, setCategory] = useState("answerable");
  const [caseId, setCaseId] = useState("");
  const [question, setQuestion] = useState("");
  const [apiKey, setApiKey] = useState("general_key");
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  function handleModeChange(nextMode) {
    setMode(nextMode);
  }

  function handleCategoryChange(nextCategory) {
    setCategory(nextCategory);
    setCaseId("");
  }

  function handleCaseChange(nextCaseId) {
    setCaseId(nextCaseId);
    const selected = (CASES[category] || []).find((item) => item.id === nextCaseId);
    if (!selected) return;
    setQuestion(selected.question);
    if (selected.key) setApiKey(selected.key);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    setStatus("loading");
    setError("");
    setResult(null);
    try {
      const reply = await askQuestion({ question: trimmed, apiKey });
      setResult(reply);
      setStatus("done");
    } catch (caught) {
      setError(caught.message || "The assistant could not answer.");
      setStatus("error");
    }
  }

  return (
    <main>
      <h1>Secure Knowledge Assistant</h1>
      <p className="model" aria-label="Active model">
        <span>LLM provider: {__LLM_PROVIDER__}</span>
        <span className="model-sep" aria-hidden="true">·</span>
        <span>Model: {__LLM_MODEL__}</span>
      </p>
      <AskForm
        mode={mode}
        category={category}
        caseId={caseId}
        cases={CASES[category] || []}
        selectedCase={(CASES[category] || []).find((item) => item.id === caseId) || null}
        question={question}
        apiKey={apiKey}
        busy={status === "loading"}
        onModeChange={handleModeChange}
        onCategoryChange={handleCategoryChange}
        onCaseChange={handleCaseChange}
        onQuestionChange={setQuestion}
        onApiKeyChange={setApiKey}
        onSubmit={handleSubmit}
      />
      <Answer status={status} result={result} error={error} />
    </main>
  );
}
