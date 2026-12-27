// Password field with the show/hide eye button: the same markup MiuUI.initPasswordControls
// (public/assets/js/shared.js) adds to plain pages, rendered by React so it survives re-renders.
// Its .field-group needs the has-password-toggle class, as on plain pages.
import { useRef, useState } from 'react';

const SHOW = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const HIDE = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m3 3 18 18" />
    <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
    <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15.8 15.8 0 0 1-3.1 3.8" />
    <path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8" />
  </svg>
);

export function PasswordInput({ ref, className, ...props }) {
  const [shown, setShown] = useState(false);
  const label = shown ? 'Hide password' : 'Show password';
  const own = useRef(null);
  const toggle = () => {
    const input = own.current,
      start = input?.selectionStart,
      end = input?.selectionEnd;
    setShown(value => !value);
    // After React switches the type: keep the caret where it was, as plain pages do.
    requestAnimationFrame(() => {
      input?.focus();
      if (start != null && end != null) input?.setSelectionRange(start, end);
    });
  };
  const setRef = node => {
    own.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  return (
    <span className="password-input-wrap">
      <input
        {...props}
        ref={setRef}
        type={shown ? 'text' : 'password'}
        className={'password-toggle-input' + (className ? ' ' + className : '')}
        data-password-toggle-initialized="true"
      />
      <button className="password-visibility-toggle" type="button" aria-label={label} title={label} onClick={toggle}>
        {shown ? HIDE : SHOW}
      </button>
    </span>
  );
}
