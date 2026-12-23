export default function Loading() {
  return (
    <div className="container section" role="status" aria-live="polite">
      <div className="loading-block">
        <span className="spinner" /> Loading ORVA…
      </div>
    </div>
  );
}
