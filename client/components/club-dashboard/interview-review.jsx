import { text } from '../../lib/helpers.js';
import { wideQuestions } from '../../lib/question-layout.js';

export function InterviewAnswers({ answers, history = false }) {
  const wide = wideQuestions(answers.map(({ label, value }) => ({ label, type: text(value).length > 40 ? 'textarea' : 'text' })));
  return answers.map((answer, index) => (
    <div key={index} className={'review-answer' + (wide[index] ? ' is-wide' : '')}>
      <strong>{text(answer.label)}</strong>
      <p>{text(history ? answer.value || 'No answer' : answer.value)}</p>
    </div>
  ));
}

function ReviewQuestion({ question, value, wide }) {
  const required = Boolean(question.required);
  const name = text(question.key);
  let control;
  if (question.type === 'select') {
    control = (
      <select data-interview-answer={name} required={required} defaultValue={text(value)}>
        <option value="">Choose an answer</option>
        {question.options.map((option, index) => (
          <option key={index} value={text(option)}>
            {text(option)}
          </option>
        ))}
      </select>
    );
  } else if (question.type === 'textarea') {
    control = <textarea data-interview-answer={name} rows={3} required={required} defaultValue={text(value)} />;
  } else {
    control = <input type="text" data-interview-answer={name} defaultValue={text(value)} required={required} />;
  }
  return (
    <div className={'modal-field' + (wide ? ' is-wide' : '')}>
      <label>
        {text(question.label)}
        {required ? ' *' : ''}
      </label>
      {control}
    </div>
  );
}

export function InterviewQuestions({ sections, evaluation }) {
  const answers = evaluation?.answers || [];
  const history = evaluation?.history || [];
  const previous = new Map(answers.map(answer => [answer.key, answer.value]));
  return (
    <>
      {sections.map((section, index) => (
        <section key={index} className="modal-interview-section">
          <h4>{text(section.title)}</h4>
          <div className="question-grid">
            {section.questions.map((question, position, all) => (
              <ReviewQuestion
                key={position}
                question={question}
                value={previous.get(question.key) || ''}
                wide={wideQuestions(all)[position]}
              />
            ))}
          </div>
        </section>
      ))}
      {answers.length || history.length ? (
        <details className="modal-interview-section">
          <summary>Previously saved interview answers</summary>
          <InterviewAnswers answers={answers} history />
          {history.map((entry, index) => (
            <details key={index}>
              <summary>Earlier save {index + 1}</summary>
              <InterviewAnswers answers={entry.answers || []} history />
            </details>
          ))}
        </details>
      ) : null}
    </>
  );
}
