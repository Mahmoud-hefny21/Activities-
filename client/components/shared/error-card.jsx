// The error card shared by /404.html, /500.html and the server's error template (private:error-page).
// children are the action buttons. spaced keeps the template's spacing between the brand pieces.
import { MIU_SEAL_SMALL } from '../../lib/brand.js';
export function ErrorCard({ status, title, detail, help, reference, spaced = false, children }) {
  return (
    <main className="error-card" aria-labelledby="error-title">
      <div className="error-brand">
        <span className="error-logo">
          <img src={MIU_SEAL_SMALL} alt="Misr International University" />
        </span>
        {spaced ? ' ' : null}
        <span><small>CLUBS PORTAL</small></span>
      </div>
      {' '}
      <div className="error-code" aria-label={`Error ${status}`}>{status}</div>
      {' '}
      <h1 id="error-title">{title}</h1>
      {' '}
      <p className="error-detail">{detail}</p>
      {' '}
      <p className="error-help">{help}</p>
      {' '}
      <div className="error-actions">{children}</div>
      {' '}
      <p className="error-reference">{reference}</p>
    </main>
  );
}
