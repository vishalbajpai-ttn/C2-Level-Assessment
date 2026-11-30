import { useEffect, useState } from "react";

// Mounted only while a request is in flight, so the counter starts at zero for every request.
export function Loader() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="loader" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>Waiting for the assistant… {seconds}s</span>
    </div>
  );
}
