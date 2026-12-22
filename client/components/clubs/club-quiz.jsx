import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import * as engine from '../../lib/quiz-engine.mjs';

const { QUESTIONS, recommend } = engine;
const medals = ['\u{1f947}', '\u{1f948}', '\u{1f949}'];

function QuizHeader({ label, onClose }) {
  return <header className="fq-head">
    <span className="fq-step">{label}</span>
    <button type="button" className="fq-close" data-fq-close="" aria-label="Close quiz" onClick={onClose}>{'\u00d7'}</button>
  </header>;
}

export function ClubQuiz() {
  const dialog = useRef(null);
  const session = useRef({ clubs: null, run: 0, advance: null }).current;
  const [quiz, setQuiz] = useState(null);

  const loadClubs = () => session.clubs ||= fetch('/api/clubs', { credentials: 'same-origin' })
    .then(response => response.ok ? response.json() : []).catch(() => []);
  const close = () => dialog.current.close();

  function reset() {
    clearTimeout(session.advance);
    session.advance = null;
    const run = ++session.run;
    setQuiz({ step: 0, answers: {}, matches: null, run });
  }

  useLayoutEffect(() => {
    const open = () => {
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
      const nextStep = step + 1;
      setQuiz(current => current.step === step && current.run === run ? { ...current, step: nextStep } : current);
      if (nextStep !== QUESTIONS.length) return;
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
  const question = QUESTIONS[step];
  const matchCount = quiz.matches?.length || 0;
  return createPortal(
    <dialog ref={dialog} className="fq-dialog" aria-labelledby="fqTitle"
      onClose={() => document.documentElement.classList.remove('quiz-scroll-lock')}
      onClick={event => { if (event.target === dialog.current) close(); }}>
      <div className="fq-card" key={run + '-' + step}>
        {question ? <>
          <QuizHeader label={`Question ${step + 1} of ${QUESTIONS.length}`} onClose={close} />
          <div className="fq-progress" aria-hidden="true">
            <i data-pct={Math.round(step / QUESTIONS.length * 100)} style={{ width: Math.round(step / QUESTIONS.length * 100) + '%' }} />
          </div>
          <h2 id="fqTitle" className="fq-question">{question.text}</h2>
          <div className="fq-options">
            {question.options.map(option => <button key={option.id} type="button"
              className={'fq-option' + (quiz.answers[question.id] === option.id ? ' is-picked' : '')}
              data-fq-option={option.id} onClick={() => answer(question, option)}>
              <span className="fq-icon" aria-hidden="true">{option.icon}</span><span>{option.label}</span>
            </button>)}
          </div>
          <footer className="fq-foot">
            {step ? <button type="button" className="fq-link" data-fq-back="" onClick={back}>{'\u2190 Back'}</button> : <span />}
            <span className="fq-hint">Tap an answer</span>
          </footer>
        </> : quiz.matches ? <>
          <QuizHeader label={`Your top ${matchCount || ''} club${matchCount === 1 ? '' : 's'}`} onClose={close} />
          <h2 id="fqTitle" className="fq-question">Clubs that match you</h2>
          {matchCount ? <ol className="fq-results">
            {quiz.matches.map((row, index) => {
              const club = row.club;
              const image = (window.miuImage || String)(club.image || '', 160);
              return <li key={club.id} className="fq-result">
                <span className="fq-medal" aria-hidden="true">{medals[index]}</span>
                {image && <img src={image} alt="" loading="lazy" onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />}
                <div className="fq-result-text">
                  <strong>{club.name}</strong><span className="fq-match">{row.match}% match</span>
                  <small>Because you like {row.reasons.join(' and ')}.</small>
                </div>
                <a className="primary-btn fq-view" href={`/?club=${encodeURIComponent(club.id)}`}>{club.status === 'open' ? 'View & apply' : 'View club'}</a>
              </li>;
            })}
          </ol> : <p className="fq-empty">No open clubs match yet. Browse all clubs on the home page.</p>}
          <footer className="fq-foot">
            <button type="button" className="fq-link" data-fq-retake="" onClick={reset}>{'\u21ba Retake quiz'}</button>
            <a className="fq-link" href="/?explore=clubs">See all clubs</a>
          </footer>
        </> : <p className="fq-step">{'Finding your clubs\u2026'}</p>}
      </div>
    </dialog>,
    document.body
  );
}
