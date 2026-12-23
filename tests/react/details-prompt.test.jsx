// Whoever misses something in their record is asked for exactly that; nobody else sees the popup.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DetailsPrompt } from '../../client/components/student/details-prompt.jsx';

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
let missing, saved, saveStatus;
beforeEach(() => {
  sessionStorage.clear();
  saved = []; saveStatus = 200; missing = ['major', 'phone'];
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
  window.MiuStudentFields = { faculties: [{ key: 'cs', name: 'Faculty of Computer Science' }] };
  window.fetch = async (url, init = {}) => {
    if (init.method !== 'PUT') return missing ? reply({ missing }) : { ok: true, status: 204 };
    saved.push(JSON.parse(init.body));
    return saveStatus === 200 ? reply({ missing: [] }) : reply({ message: 'Enter a phone number like 01012345678.' }, saveStatus);
  };
});
afterEach(() => { cleanup(); delete window.MiuStudentFields; });
const dialog = () => document.querySelector('dialog');

test('only the missing fields are shown; a refused answer keeps the popup open, a saved one closes it', async () => {
  render(<DetailsPrompt />);
  await settle();
  expect(dialog().open).toBe(true);
  expect(dialog().parentElement).toBe(document.body);
  expect([...document.querySelectorAll('.field-group label')].map(label => label.textContent)).toEqual(['Faculty / Major', 'Phone number']);
  fireEvent.change(document.querySelector('#missing-major'), { target: { value: 'Faculty of Computer Science' } });
  fireEvent.change(document.querySelector('#missing-phone'), { target: { value: '01012345678' } });
  saveStatus = 422;
  await act(async () => { fireEvent.submit(document.querySelector('form')); });
  await settle();
  expect(document.querySelector('[role="alert"]').textContent).toBe('Enter a phone number like 01012345678.');
  saveStatus = 200;
  await act(async () => { fireEvent.submit(document.querySelector('form')); });
  await settle();
  expect(saved.at(-1)).toEqual({ major: 'Faculty of Computer Science', phone: '01012345678' });
  expect(dialog()).toBeNull();
});

test('Later hides it for this visit; a complete record or a signed-out visitor never sees it', async () => {
  render(<DetailsPrompt />);
  await settle();
  fireEvent.click(document.querySelector('.secondary-btn'));
  expect(dialog()).toBeNull();
  cleanup();
  render(<DetailsPrompt />);
  await settle();
  expect(dialog()).toBeNull();
  for (const next of [[], null]) {
    cleanup(); sessionStorage.clear(); missing = next;
    render(<DetailsPrompt />);
    await settle();
    expect(dialog()).toBeNull();
  }
});
