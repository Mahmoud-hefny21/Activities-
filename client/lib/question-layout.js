// How the questions a club adds stand in a form: short ones two on a line, a long answer (or a long question) on its own line,
// and a short one that is left alone fills the line. Returns true for each question that takes the whole line.
const LONG_LABEL = 60;
export function wideQuestions(questions) {
  const wide = questions.map(question => question.type === 'textarea' || String(question.label || '').length > LONG_LABEL);
  for (let index = 0; index < wide.length; index += 1) {
    if (wide[index]) continue;
    if (index + 1 < wide.length && !wide[index + 1]) index += 1;
    else wide[index] = true;
  }
  return wide;
}
