import { useState } from 'react';
import { SiteDialog } from '../shared/site-dialog.jsx';
import { text } from '../../lib/helpers.js';

const paths = {
  up: <path d="m18 15-6-6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  remove: (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  close: <path d="M18 6 6 18M6 6l12 12" />
};
const types = [
  ['text', 'Short answer'],
  ['textarea', 'Paragraph'],
  ['select', 'Multiple choice']
];

function Tool({ action, label, icon, disabled = false, danger = false }) {
  return (
    <button
      type="button"
      className={'qb-icon-btn' + (danger ? ' is-danger' : '')}
      data-qb={action}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {paths[icon]}
      </svg>
    </button>
  );
}

// One line until it is opened; a new question without text starts open. The list is drawn again after every
// change, so whether it is open stays with the question itself.
function Question({ question, index, total, placeholder, optionLimit }) {
  const number = index + 1;
  const [open, setOpen] = useState(question.open ?? !text(question.label).trim());
  const isChoice = question.type === 'select';
  const options = isChoice && question.options.length ? question.options : ['', ''];
  return (
    <details className="qb-card" data-q={index} open={open} onToggle={event => setOpen((question.open = event.currentTarget.open))}>
      <summary className="qb-card-head">
        {open ? (
          <span className="qb-number" aria-label={`Question ${number}`}>
            {number}
          </span>
        ) : (
          <span className="qb-card-line">
            <strong>
              {number}. {text(question.label).trim() || 'New question'}
            </strong>
            <small>{typeName(question) + (question.required ? ' · Required' : '')}</small>
          </span>
        )}
        <span className="qb-tools">
          <Tool action="up" label={`Move question ${number} up`} icon="up" disabled={index === 0} />
          <Tool action="down" label={`Move question ${number} down`} icon="down" disabled={index === total - 1} />
          <Tool action="remove" label={`Delete question ${number}`} icon="remove" danger />
        </span>
      </summary>
      <div className="qb-card-body">
        <label className="qb-field qb-field-question">
          <span>Question</span>
          <input type="text" data-qp="label" maxLength={100} defaultValue={text(question.label)} placeholder={placeholder} />
        </label>
        <label className="qb-field">
          <span>Answer type</span>
          <select data-qp="type" defaultValue={question.type}>
            {types.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="qb-switch">
          <input type="checkbox" role="switch" data-qp="required" defaultChecked={Boolean(question.required)} />
          <span className="qb-switch-track" aria-hidden="true"></span>
          <span>Required</span>
        </label>
      </div>
      {isChoice ? (
        <div className="qb-options">
          <span className="qb-options-title">Choices</span>
          <ol className="qb-option-list">
            {options.map((option, optionIndex) => (
              <li key={optionIndex}>
                <input
                  type="text"
                  data-qo={optionIndex}
                  maxLength={100}
                  defaultValue={text(option)}
                  placeholder={`Choice ${optionIndex + 1}`}
                  aria-label={`Question ${number}, choice ${optionIndex + 1}`}
                />
                <Tool action="remove-option" label={`Remove choice ${optionIndex + 1}`} icon="close" disabled={options.length <= 2} />
              </li>
            ))}
          </ol>
          <button type="button" className="qb-text-btn" data-qb="add-option" disabled={options.length >= optionLimit}>
            + Add choice
          </button>
        </div>
      ) : null}
    </details>
  );
}

function QuestionList({ questions, empty, placeholder, optionLimit }) {
  return questions.length ? (
    questions.map((question, index) => (
      <Question
        key={index}
        question={question}
        index={index}
        total={questions.length}
        placeholder={placeholder}
        optionLimit={optionLimit}
      />
    ))
  ) : (
    <p className="qb-empty">{empty}</p>
  );
}

export function ApplicationQuestionList({ fields, optionLimit }) {
  return (
    <QuestionList questions={fields} optionLimit={optionLimit} placeholder="e.g. Which year are you in?" empty="No extra questions yet." />
  );
}

export function InterviewSectionList({ sections, questionLimit, optionLimit }) {
  if (!sections.length) return <p className="qb-empty">No interview questions yet.</p>;
  return sections.map((section, index) => {
    const number = index + 1;
    return (
      <section key={index} className="qb-section" data-s={index}>
        <header className="qb-section-head">
          <span className="qb-number">Section {number}</span>
          <span className="qb-tools">
            <Tool action="section-up" label={`Move section ${number} up`} icon="up" disabled={index === 0} />
            <Tool action="section-down" label={`Move section ${number} down`} icon="down" disabled={index === sections.length - 1} />
            <Tool action="remove-section" label={`Delete section ${number}`} icon="remove" danger />
          </span>
          <label className="qb-field qb-section-title">
            <span>Section name</span>
            <input type="text" data-sp="title" maxLength={80} defaultValue={text(section.title)} placeholder="e.g. First impression" />
          </label>
        </header>
        <div className="qb-question-list">
          <QuestionList
            questions={section.questions}
            optionLimit={optionLimit}
            placeholder="e.g. Communication skills"
            empty="No questions in this section yet."
          />
        </div>
        <footer className="qb-list-footer">
          <button
            type="button"
            className="secondary-btn qb-add-btn"
            data-qb="add-question"
            disabled={section.questions.length >= questionLimit}
          >
            + Add question
          </button>
          <span className="qb-count">
            {section.questions.length} of {questionLimit} questions
          </span>
        </footer>
      </section>
    );
  });
}

// The questions a form has: one row with their number, which opens the list. Closed after every save.
export const FormQuestionsBox = ({ title, countId, listId }) => (
  <details className="qb-ready qb-mine">
    <summary>
      {title}
      <small id={countId}></small>
    </summary>
    <div id={listId} className="qb-list"></div>
  </details>
);

// "Ready questions" under a form: closed until pressed. Each line adds its question, which is then edited like any other.
export const ReadyQuestionsBox = ({ id }) => (
  <details className="qb-ready">
    <summary>Ready questions</summary>
    <div id={id}></div>
  </details>
);

const typeName = question => types.find(([value]) => value === question.type)?.[1] || question.type;
const wordsOf = label => text(label).trim().toLowerCase();

// groups: [{ title, questions }]; questions: what the form has now; onAdd(group, picked questions).
export function ReadyQuestions({ groups, questions, isFull, onAdd }) {
  const used = new Set(questions.map(question => wordsOf(question.label)));
  return groups.map(group => {
    const left = group.questions.filter(question => !used.has(wordsOf(question.label)));
    return (
      <section key={group.title} className="qb-ready-group">
        <header>
          <h4>{group.title}</h4>
          <button type="button" disabled={!left.length || isFull(group)} onClick={() => onAdd(group, left)}>
            Add all
          </button>
        </header>
        <ul>
          {group.questions.map(question => {
            const added = !left.includes(question);
            return (
              <li key={question.label}>
                <button
                  type="button"
                  className={added ? 'is-added' : undefined}
                  disabled={added || isFull(group)}
                  onClick={() => onAdd(group, [question])}
                >
                  <span>
                    {question.label}
                    <small>{typeName(question) + (question.required ? ' · Required' : '')}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  });
}

// What every application asks (client/components/home-page/application-view.jsx).
const EVERY_FORM = [
  ['First and last name', true],
  ['University ID', true],
  ['Faculty', true],
  ['University email', true],
  ['Phone number', true],
  ['Your photo', true],
  ['Committee', true],
  ['Interview time, one of the available times', true],
  ['Why do you want to join this?', false],
  ['Notes', false]
].map(([label, required]) => ({ label, required }));
// What every interview has (client/components/home-page/applicant-review-dialog.jsx).
const EVERY_INTERVIEW = [
  { label: 'Applicant details and application answers' },
  { label: 'Why do you want to join this?', required: false },
  { label: 'Notes', required: false },
  { label: 'Rating', type: 'select', required: true, options: ['1', '2', '3', '4', '5'] },
  { label: 'Photo', required: false },
  { label: 'Decision', type: 'select', required: false, options: ['Accept', 'Reject'] }
];

// The questions of an application, or of an interview, as they are saved now. groups: [{ title, questions }].
export function CurrentFormDialog({ application, committee, groups, onClose }) {
  const shown = [
    application ? { title: 'On every form', questions: EVERY_FORM } : { title: 'In every interview', questions: EVERY_INTERVIEW },
    ...groups.filter(group => group.questions.length)
  ];
  return (
    <SiteDialog
      eyebrow="SAVED NOW"
      title={`${committee ? committee + ' · ' : ''}${application ? 'Application form' : 'Interview form'}`}
      onClose={onClose}
    >
      <div className="site-dialog-body qb-current">
        {shown.map(group => (
          <section key={group.title}>
            <h5>{group.title}</h5>
            <ol>
              {group.questions.map((question, index) => (
                <li key={index}>
                  <strong>{question.label}</strong>
                  <small>
                    {[
                      question.type && typeName(question),
                      question.required === undefined ? 'Shown' : question.required ? 'Required' : 'Optional'
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {question.type === 'select' && <p>{question.options.join(' / ')}</p>}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </SiteDialog>
  );
}
