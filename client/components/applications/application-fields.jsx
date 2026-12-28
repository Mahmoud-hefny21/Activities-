import { text } from '../../lib/helpers.js';
import { wideQuestions } from '../../lib/question-layout.js';

function ApplicationField({ field, wide }) {
  const name = 'club-answer-' + field.key;
  const required = Boolean(field.required);
  let input;
  if (field.type === 'select') {
    input = (
      <select id={name} name={name} required={required}>
        <option value="">Choose an option</option>
        {(field.options || []).map((option, index) => (
          <option key={index} value={text(option)}>
            {text(option)}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'textarea') {
    input = <textarea id={name} name={name} rows={4} maxLength={2000} required={required}></textarea>;
  } else {
    input = <input id={name} name={name} type="text" maxLength={2000} required={required} />;
  }
  return (
    <div className={'field-group' + (wide ? ' is-wide' : '')}>
      <label htmlFor={name}>
        {text(field.label)}
        {required ? ' *' : ''}
      </label>
      {input}
    </div>
  );
}

export function ApplicationFields({ fields }) {
  const wide = wideQuestions(fields);
  return fields.map((field, index) => <ApplicationField key={index} field={field} wide={wide[index]} />);
}
