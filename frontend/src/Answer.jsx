import { Loader } from "./Loader.jsx";

export function Answer({ status, result, error }) {
  if (status === "idle") return <p className="hint">The answer will appear here.</p>;
  if (status === "loading") return <Loader />;
  if (status === "error") return <p className="error">{error}</p>;

  const citations = Array.isArray(result?.citations) ? result.citations : [];
  return (
    <section className="answer" aria-live="polite">
      <h2>Answer</h2>
      <p>{result?.answer}</p>
      {citations.length > 0 && (
        <>
          <h3>Citations</h3>
          <ul>
            {citations.map((citation) => (
              <li key={`${citation.doc_id}#${citation.section}`}>
                {citation.title} — {citation.section}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
