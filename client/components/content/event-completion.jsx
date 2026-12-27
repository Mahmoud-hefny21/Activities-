// Completed club events: approved photos and the student evaluation (React port of
// pages/event-completion.js). Renders nothing until the server says the event has ended.
import { useEffect, useRef, useState } from 'react';

const formatDay = day => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};
const STATUS = {
  registered: ['Registered', 'is-registered'],
  attended: ['Attended', 'is-attended'],
  did_not_attend: ['Did not attend', 'is-missed'],
  evaluation_submitted: ['Evaluation submitted', 'is-submitted']
};
const stars = [1, 2, 3, 4, 5].map(value => ({ value, label: `${value} ★` }));
const scale = [1, 2, 3, 4, 5].map(value => ({ value, label: String(value) }));

function Badge({ status }) {
  const [label, tone] = STATUS[status] || [];
  return label ? (
    <p className={`event-participation-status ${tone}`}>
      <span>Your status: </span>
      <strong>{label}</strong>
    </p>
  ) : null;
}

// options: [{ value, label }]; value is what the server receives.
function ChoiceField({ name, legend, current, options }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="event-eval-scale">
        {options.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={String(value)}
              required
              defaultChecked={current !== undefined && String(current) === String(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function EvaluationForm({ evaluation, endpoint, onSubmitted }) {
  const mine = evaluation.mine || { answers: {} };
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(Boolean(evaluation.mine));

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const answers = {};
    for (const question of evaluation.survey) {
      const raw = data.get(question.id);
      answers[question.id] = question.kind === 'scale' ? Number(raw) : String(raw || '');
    }
    setBusy(true);
    setFeedback('Saving…');
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ rating: Number(data.get('rating')), answers, comment: String(data.get('comment') || '') })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.saved !== true) {
        setFeedback((!response.ok && result?.message) || 'Your evaluation could not be saved.');
        return;
      }
      setFeedback(result.message);
      setSaved(true);
      onSubmitted();
    } catch {
      setFeedback('Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="event-eval-form" onSubmit={submit}>
      <ChoiceField name="rating" legend="Overall event rating (1 = poor, 5 = excellent)" current={mine.rating} options={stars} />
      {evaluation.survey.map(question => {
        if (question.kind === 'scale')
          return (
            <ChoiceField
              key={question.id}
              name={question.id}
              legend={`${question.text} (1 = not at all, 5 = very)`}
              current={mine.answers?.[question.id]}
              options={scale}
            />
          );
        if (question.kind === 'choice')
          return (
            <ChoiceField
              key={question.id}
              name={question.id}
              legend={question.text}
              current={mine.answers?.[question.id]}
              options={question.options.map(option => ({ value: option, label: option }))}
            />
          );
        const id = `evalText-${question.id}`;
        return (
          <label key={question.id} htmlFor={id} className="event-eval-text">
            <strong>{`${question.text} (optional)`}</strong>
            <textarea
              id={id}
              name={question.id}
              maxLength={String(question.maxLength || 1000)}
              defaultValue={mine.answers?.[question.id] || ''}
            />
          </label>
        );
      })}
      <label htmlFor="evalComment">
        <strong>Anything else you want to tell the club? (optional)</strong>
        <textarea id="evalComment" name="comment" maxLength="1000" defaultValue={mine.comment || ''} />
      </label>
      <button type="submit" className="primary-btn" disabled={busy}>
        {saved ? 'Update my evaluation' : 'Submit evaluation'}
      </button>
      <p className="admin-feedback" role="status" aria-live="polite">
        {feedback}
      </p>
      <small>{`Your answers are anonymous to the club and reviewers. You can edit them until ${formatDay(evaluation.closesOn)}.`}</small>
    </form>
  );
}

function PhotoDialog({ url, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (url && dialog && !dialog.open) dialog.showModal();
  }, [url]);
  return (
    <dialog
      ref={ref}
      className="event-eval-dialog"
      aria-label="Event photo"
      onClose={onClose}
      onClick={event => {
        if (event.target === ref.current) ref.current.close();
      }}
    >
      <button type="button" className="close-btn" aria-label="Close photo" onClick={() => ref.current.close()}>
        ×
      </button>
      <img alt="Event photo" src={url || undefined} />
    </dialog>
  );
}

export function EventCompletion({ clubId, eventIndex }) {
  const valid = Number.isInteger(clubId) && clubId >= 1 && Number.isInteger(eventIndex) && eventIndex >= 0;
  const endpoint = `/api/event-feedback/${clubId}/${eventIndex}`;
  const [data, setData] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    if (!valid) return;
    fetch(endpoint, { cache: 'no-store', credentials: 'same-origin' })
      .then(response => (response.ok ? response.json() : null))
      .then(result => {
        if (result?.completed) setData(result);
      })
      .catch(() => {});
  }, [valid, endpoint]);

  if (!data) return <section id="eventCompletion" className="event-completion" hidden aria-labelledby="eventCompletionTitle"></section>;
  const evaluation = data.evaluation;
  const status = submitted ? 'evaluation_submitted' : data.participation?.status || (evaluation.signedIn ? 'not_registered' : 'signed_out');
  let rate;
  if (!evaluation.signedIn) {
    const back = `${location.pathname}${location.search}`;
    rate = (
      <p>
        {'Sign in with your MIU account to rate this event. '}
        <a href={`/pages/applicant-login.html?redirect=${encodeURIComponent(back)}`}>Sign in</a>
      </p>
    );
  } else if (!evaluation.eligible) {
    // The server only accepts evaluations from students with a verified check-in.
    rate = <p className="event-completion-empty">Only checked-in students can rate.</p>;
  } else if (!evaluation.open) rate = <p className="event-completion-empty">Rating is closed.</p>;
  else rate = <EvaluationForm evaluation={evaluation} endpoint={endpoint} onSubmitted={() => setSubmitted(true)} />;

  return (
    <section id="eventCompletion" className="event-completion" aria-labelledby="eventCompletionTitle">
      <h2 id="eventCompletionTitle">This event has ended</h2>
      <Badge status={status} />
      <div>
        <h3>Event photos</h3>
        {data.photos.length ? (
          <ul className="event-completion-photos">
            {data.photos.map((item, index) => (
              <li key={item.url + index}>
                <button type="button" aria-label={`Open photo ${index + 1}`} onClick={() => setPhoto(item.url)}>
                  <img src={item.url} alt={`Event photo ${index + 1}`} loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="event-completion-empty">Photos appear after approval.</p>
        )}
      </div>
      <div>
        <h3>Rate this event</h3>
        {rate}
      </div>
      {photo !== null && <PhotoDialog url={photo} onClose={() => setPhoto(null)} />}
    </section>
  );
}
