// The parts of a long form: a titled section and one field. Two fields stand side by side, one under the other on a phone.
// `wide`: the whole row; `half`: side by side on a phone too (short fields such as times). Styles: 27-shared-page-parts.css.
export const FormSection = ({ title, children }) => (
  <section className="form-section" aria-label={title}>
    <h3>{title}</h3>
    {children}
  </section>
);

export const Field = ({ input, label, wide = false, half = false, children, ...props }) => (
  <div className={'form-field' + (wide ? ' is-wide' : '') + (half ? ' is-half' : '')} {...props}>
    <label htmlFor={input}>{label}</label>
    {children}
  </div>
);
