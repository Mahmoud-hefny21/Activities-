import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import * as engine from '../../lib/quiz-engine.mjs';

const { COUNT, quizQuestions, recommend } = engine;
const medals = ['\u{1f947}', '\u{1f948}', '\u{1f949}'];

function QuizHeader({ label, done, onClose }) {
  return (
    <header className="fq-head">
      <span className="fq-step">{label}</span>
      <button type="button" className="fq-close" data-fq-close="" aria-label="Close quiz" onClick={onClose}>
        {'\u00d7'}
      </button>
      {done !== undefined && (
        <div className="fq-progress" aria-hidden="true">
          <i data-pct={done} style={{ width: done + '%' }} />
        </div>
      )}
    </header>
  );
}

export function ClubQuiz() {
  const dialog = useRef(null);
  const session = useRef({ clubs: null, list: null, run: 0, advance: null }).current;
  const [quiz, setQuiz] = useState(null);

  const [clubs, setClubs] = useState([]);

  // Asked again at every opening, so a club that was just added is in the questions and the results.
  const loadClubs = () =>
    (session.clubs ||= fetch('/api/clubs', { credentials: 'same-origin' })
      .then(response => (response.ok ? response.json() : session.list || []))
      .catch(() => session.list || [])
      .then(list => {
        session.list = list;
        setClubs(list);
        return list;
      }));
  const close = () => dialog.current.close();

  function reset() {
    clearTimeout(session.advance);
    session.advance = null;
    const run = ++session.run;
    setQuiz({ step: 0, answers: {}, matches: null, run });
  }

  useLayoutEffect(() => {
    const open = () => {
      session.clubs = null;
      void loadClubs();
      flushSync(reset);
      document.documentElement.classList.add('quiz-scroll-lock');
      dialog.current.querySelector('.fq-option')?.focus({ preventScroll: true });
      if (!dialog.current.open) dialog.current.showModal();
    };
    window.MiuQuizEngine = engine;
    window.MiuQuiz = { open };
    return () => {
      if (window.MiuQuiz?.open === open) delete window.MiuQuiz;
      if (window.MiuQuizEngine === engine) delete window.MiuQuizEngine;
      session.run++;
      clearTimeout(session.advance);
      session.advance = null;
      document.documentElement.classList.remove('quiz-scroll-lock');
    };
  }, [session]);

  const step = quiz?.step;
  const run = quiz?.run;
  useLayoutEffect(() => {
    if (dialog.current?.open) dialog.current.querySelector('.fq-option')?.focus({ preventScroll: true });
  }, [step, run]);

  function answer(question, option) {
    if (session.advance !== null) return;
    const nextAnswers = { ...quiz.answers, [question.id]: option.id };
    setQuiz({ ...quiz, answers: nextAnswers });
    session.advance = setTimeout(async () => {
      session.advance = null;
      if (run !== session.run) return;
      let nextStep = step + 1;
      if (nextStep === COUNT - 1 && !quizQuestions(await loadClubs(), nextAnswers)[nextStep].options.length) nextStep = COUNT;
      if (run !== session.run) return;
      setQuiz(current => (current.step === step && current.run === run ? { ...current, step: nextStep } : current));
      if (nextStep !== COUNT) return;
      const clubs = await loadClubs();
      if (run !== session.run) return;
      setQuiz(current => ({ ...current, matches: recommend(clubs, current.answers) }));
      fetch('/api/quiz/submissions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId: crypto.randomUUID ? crypto.randomUUID() : undefined, answers: nextAnswers })
      }).catch(() => {});
    }, 180);
  }

  function back() {
    clearTimeout(session.advance);
    session.advance = null;
    setQuiz({ ...quiz, step: step - 1 });
  }

  if (!quiz) return null;
  const question = quizQuestions(clubs, quiz.answers)[step];
  const matchCount = quiz.matches?.length || 0;
  return createPortal(
    <dialog
      ref={dialog}
      className="fq-dialog"
      aria-labelledby="fqTitle"
      onClose={() => document.documentElement.classList.remove('quiz-scroll-lock')}
      onClick={event => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="fq-card" key={run + '-' + step}>
        {question ? (
          <>
            <QuizHeader label={`Question ${step + 1} of ${COUNT}`} done={Math.round((step / COUNT) * 100)} onClose={close} />
            <h2 id="fqTitle" className="fq-question">
              {question.text}
            </h2>
            <div className={'fq-options' + (question.id === 'q10' ? ' is-clubs' : '')}>
              {question.options.map(option => (
                <button
                  key={option.id}
                  type="button"
                  className={'fq-option' + (quiz.answers[question.id] === option.id ? ' is-picked' : '')}
                  data-fq-option={option.id}
                  onClick={() => answer(question, option)}
                >
                  <span className="fq-icon" aria-hidden="true">
                    {option.image ? <img src={(window.miuImage || String)(option.image, 96)} alt="" /> : option.icon}
                  </span>
                  <span className="fq-label">
                    {option.label}
                    {option.note && option.note !== option.label && <small>{option.note}</small>}
                  </span>
                </button>
              ))}
            </div>
            {step > 0 && (
              <footer className="fq-foot">
                <button type="button" className="fq-link" data-fq-back="" onClick={back}>
                  {'\u2190 Back'}
                </button>
              </footer>
            )}
          </>
        ) : quiz.matches ? (
          <>
            <QuizHeader label={`Your top ${matchCount || ''} club${matchCount === 1 ? '' : 's'}`} onClose={close} />
            <h2 id="fqTitle" className="fq-question">
              Clubs that match you
            </h2>
            {matchCount ? (
              <ol className="fq-results">
                {quiz.matches.map((row, index) => {
                  const club = row.club;
                  const image = (window.miuImage || String)(club.image || '', 160);
                  return (
                    <li key={club.id} className="fq-result">
                      <span className="fq-medal" aria-hidden="true">
                        {medals[index]}
                      </span>
                      {image && (
                        <img
                          src={image}
                          alt=""
                          loading="lazy"
                          onError={event => {
                            event.currentTarget.style.visibility = 'hidden';
                          }}
                        />
                      )}
                      <div className="fq-result-text">
                        <strong>{club.name}</strong>
                        <span className="fq-match">{row.match}% match</span>
                        <small>Because you like {row.reasons.join(' and ')}.</small>
                      </div>
                      <a className="primary-btn fq-view" href={`/?club=${encodeURIComponent(club.id)}`}>
                        {club.status === 'open' ? 'View & apply' : 'View club'}
                      </a>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="fq-empty">No open clubs match yet.</p>
            )}
            <footer className="fq-foot">
              <button type="button" className="fq-link" data-fq-retake="" onClick={reset}>
                {'\u21ba Retake quiz'}
              </button>
              <a className="fq-link" href="/?explore=clubs">
                See all clubs
              </a>
            </footer>
          </>
        ) : (
          <p className="fq-step">{'Finding your clubs\u2026'}</p>
        )}
      </div>
    </dialog>,
    document.body
  );
}
