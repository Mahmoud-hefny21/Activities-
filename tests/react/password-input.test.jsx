// The show/hide password button (client/components/shared/password-input.jsx).
import { afterEach, expect, test } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { PasswordInput } from '../../client/components/shared/password-input.jsx';

afterEach(cleanup);

test('the eye button shows and hides the password and keeps the plain-page markup', () => {
  let node;
  const { container } = render(
    <PasswordInput
      id="pw"
      name="password"
      ref={el => {
        node = el;
      }}
      required
    />
  );
  const input = container.querySelector('span.password-input-wrap > input.password-toggle-input#pw');
  const button = container.querySelector('span.password-input-wrap > button.password-visibility-toggle');
  expect(input.type).toBe('password');
  expect(node).toBe(input);
  expect(input.dataset.passwordToggleInitialized).toBe('true');
  fireEvent.click(button);
  expect(input.type).toBe('text');
  expect(button.getAttribute('aria-label')).toBe('Hide password');
  fireEvent.click(button);
  expect(input.type).toBe('password');
  expect(button.title).toBe('Show password');
});
