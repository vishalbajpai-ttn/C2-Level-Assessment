export function ExpectedResult({ expected }) {
  return (
    <aside className="expected" aria-label="Expected result">
      <h2>Expected result</h2>
      <p>{expected.result}</p>
      {expected.citation && (
        <>
          <h3>Expected citation</h3>
          <p>{expected.citation}</p>
        </>
      )}
      {expected.how && (
        <>
          <h3>How the eval runs it</h3>
          <p>{expected.how}</p>
        </>
      )}
      {expected.watchFor && (
        <>
          <h3>Tempting wrong answer</h3>
          <p>{expected.watchFor}</p>
        </>
      )}
    </aside>
  );
}
