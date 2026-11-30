import { CATEGORIES } from "./cases.js";
import { ExpectedResult } from "./ExpectedResult.jsx";

const KEYS = [
  { value: "general_key", label: "General" },
  { value: "hr_key", label: "HR" },
  { value: "finance_key", label: "Finance" },
];

export function AskForm({
  mode,
  category,
  caseId,
  cases,
  selectedCase,
  question,
  apiKey,
  busy,
  onModeChange,
  onCategoryChange,
  onCaseChange,
  onQuestionChange,
  onApiKeyChange,
  onSubmit,
}) {
  return (
    <form onSubmit={onSubmit}>
      <fieldset className="mode" disabled={busy}>
        <legend>How to ask</legend>
        <label className="choice">
          <input
            type="radio"
            name="mode"
            value="manual"
            checked={mode === "manual"}
            onChange={() => onModeChange("manual")}
          />
          Manual prompt
        </label>
        <label className="choice">
          <input
            type="radio"
            name="mode"
            value="shoot"
            checked={mode === "shoot"}
            onChange={() => onModeChange("shoot")}
          />
          Test cases
        </label>
      </fieldset>

      {mode === "shoot" && (
        <>
          <label htmlFor="category">Category</label>
          <select id="category" value={category} onChange={(event) => onCategoryChange(event.target.value)} disabled={busy}>
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <label htmlFor="case">Case</label>
          <select id="case" value={caseId} onChange={(event) => onCaseChange(event.target.value)} disabled={busy}>
            <option value="">Choose a case</option>
            {cases.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id}. {item.question || "No question text"}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor="api-key">Team key</label>
      <select id="api-key" value={apiKey} onChange={(event) => onApiKeyChange(event.target.value)} disabled={busy}>
        {KEYS.map((key) => (
          <option key={key.value} value={key.value}>
            {key.label}
          </option>
        ))}
      </select>

      <label htmlFor="question">Question</label>
      <textarea
        id="question"
        value={question}
        onChange={(event) => onQuestionChange(event.target.value)}
        rows={5}
        maxLength={2000}
        required
        disabled={busy}
        placeholder="Ask about a company policy"
      />

      {mode === "shoot" && selectedCase?.expected && <ExpectedResult expected={selectedCase.expected} />}

      <button type="submit" disabled={busy || question.trim().length === 0}>
        {busy ? "Asking…" : "Ask"}
      </button>
    </form>
  );
}
