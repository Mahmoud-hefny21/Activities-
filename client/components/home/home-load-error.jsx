import { useEffect, useState } from 'react';

export function HomeLoadError() {
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const response = await fetch('/api/clubs', { cache: 'no-store' });
        if (response.ok) {
          clearInterval(timer);
          window.location.reload();
        }
      } catch {
        /* Still offline. */
      }
    }, 8000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="page-load-error-wrap">
      <section className="page-load-error" role="alert" aria-labelledby="pageLoadErrorTitle">
        <div className="page-load-error-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 35h-3a9 9 0 0 1-1-18 12 12 0 0 1 23-3 10.5 10.5 0 0 1 2 20.8" />
            <circle cx="25" cy="32" r="9" />
            <path d="M25 27v5m0 4h.01" />
          </svg>
        </div>
        <p className="page-load-error-eyebrow">TEMPORARILY UNAVAILABLE</p>
        <h1 id="pageLoadErrorTitle">{'Let\u2019s try that again'}</h1>
        <p className="page-load-error-message">{'We couldn\u2019t load the page right now. Please try again in a moment.'}</p>
        <button
          type="button"
          className="primary-btn"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            window.location.reload();
          }}
        >
          {retrying ? 'Retrying…' : 'Try again'}
        </button>
      </section>
    </div>
  );
}
