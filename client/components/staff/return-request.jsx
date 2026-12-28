// A request that goes back to an earlier office, on every approval dashboard and on the request's own page: "Restart review",
// "Send back", and the answer of the office that has to agree. The server decides what each person sees (workflow-returns.js).
import { useState } from 'react';
import ROLE_NAMES from '../../../services/staff/role-names.json';

const nameOf = role => ROLE_NAMES[role] || 'the reviewer';

export const hasReturns = returns => Boolean(returns?.pending || returns?.restartAs || returns?.sendBackTo?.length);

// Closed it is one button among the card's buttons; pressed, it opens its own box under them.
// `restart(comment)`: a request older than the workflow, which has its own way to go back.
export function ReturnRequest({ id, revision, returns, onDone, restart }) {
  const { pending, restartAs, sendBackTo = [] } = returns || {};
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!hasReturns(returns)) return null;

  async function send(path, body, needsComment = true) {
    if (needsComment && !comment.trim()) {
      setError('Add a comment.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (restart) {
        await restart(comment.trim());
        return;
      }
      const response = await fetch(`/api/workflow/requests/content/${encodeURIComponent(id)}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, comment: comment.trim(), ...body })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not save. Refresh and try again.');
      await onDone();
      setOpen(false);
      setComment('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  const answer = accept => send('return/answer', { accept }, false);
  const commentBox = placeholder => (
    <input
      type="text"
      maxLength="2000"
      aria-label="Comment"
      placeholder={placeholder}
      value={comment}
      onChange={event => setComment(event.target.value)}
    />
  );
  const button = (label, onClick, main = false) => (
    <button type="button" className={main ? 'primary-btn' : 'secondary-btn'} disabled={busy} onClick={onClick}>
      {label}
    </button>
  );

  if (!pending && !open)
    return (
      <button type="button" className={'secondary-btn' + (restartAs ? ' reopen-review' : '')} onClick={() => setOpen(true)}>
        {restartAs ? 'Restart review' : 'Send back'}
      </button>
    );
  let content;
  if (pending) {
    content = (
      <>
        <strong>
          {pending.kind === 'restart'
            ? `${nameOf(pending.by)} wants this request back`
            : `${nameOf(pending.by)} wants to send this back to ${nameOf(pending.role)}`}
        </strong>
        <p>{pending.comment}</p>
        {pending.canAnswer ? (
          <>
            {commentBox('Comment (optional)')}
            {button('Accept', () => answer(true), true)}
            {button('Decline', () => answer(false))}
          </>
        ) : (
          <small>{`Waiting for ${pending.waitingFor.map(nameOf).join(', ')} to agree`}</small>
        )}
      </>
    );
  } else {
    content = (
      <>
        <strong>{restartAs ? 'Restart review' : 'Send back to'}</strong>
        {!restartAs && (
          <select aria-label="Send back to" value={target || sendBackTo[0].role} onChange={event => setTarget(event.target.value)}>
            {sendBackTo.map(({ role }) => (
              <option key={role} value={role}>
                {nameOf(role)}
              </option>
            ))}
          </select>
        )}
        {commentBox('Why? (required)')}
        {button('Confirm', () => send('return', restartAs ? { role: restartAs } : { target: target || sendBackTo[0].role }), true)}
        {button('Cancel', () => setOpen(false))}
      </>
    );
  }
  return (
    <section className="return-request" aria-label="Return this request">
      {content}
      {error && <small role="alert">{error}</small>}
    </section>
  );
}
