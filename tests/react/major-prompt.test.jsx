// A signed-in student without a major is asked for it once per visit; nobody else sees the popup.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MajorPrompt } from '../../client/components/student/major-prompt.jsx';

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
let profile, saved, saveStatus;
beforeEach(() => {
  sessionStorage.clear();
  saved = []; saveStatus = 200;
  profile = { name: 'Student Name', email: 'student2406700@miuegypt.edu.eg', universityId: '2024/06700', major: '', phone: '0100' };
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
  window.state = {};
  window.MiuStudentFields = { faculties: [{ key: 'cs', name: 'Faculty of Computer Science' }] };
  window.fetch = async (url, init = {}) => {
    if (init.method !== 'PUT') return profile ? reply(profile) : { ok: true, status: 204 };
    saved.push(JSON.parse(init.body));
    return saveStatus === 200 ? reply(saved.at(-1)) : reply({ message: 'Your profile was not saved. Please try again.' }, saveStatus);
  };
});
afterEach(() => { cleanup(); delete window.MiuStudentFields; delete window.state; });
const dialog = () => document.querySelector('dialog');

test('choosing a major saves the whole profile and closes the popup; a failed save keeps it open', async () => {
  render(<MajorPrompt />);
  await settle();
  expect(dialog().open).toBe(true);
  fireEvent.change(document.querySelector('#majorPromptSelect'), { target: { value: 'Faculty of Computer Science' } });
  saveStatus = 503;
  await act(async () => { fireEvent.submit(document.querySelector('form')); });
  await settle();
  expect(document.querySelector('[role="alert"]').textContent).toBe('Your profile was not saved. Please try again.');
  saveStatus = 200;
  await act(async () => { fireEvent.submit(document.querySelector('form')); });
  await settle();
  expect(saved.at(-1)).toEqual({ ...profile, major: 'Faculty of Computer Science' });
  expect(dialog()).toBeNull();
});

test('Later hides it for this visit; a saved major or a signed-out visitor never sees it', async () => {
  render(<MajorPrompt />);
  await settle();
  fireEvent.click(document.querySelector('.secondary-btn'));
  expect(dialog()).toBeNull();
  cleanup();
  render(<MajorPrompt />);
  await settle();
  expect(dialog()).toBeNull();
  for (const next of [{ ...profile, major: 'Faculty of Computer Science' }, null]) {
    cleanup(); sessionStorage.clear(); profile = next;
    render(<MajorPrompt />);
    await settle();
    expect(dialog()).toBeNull();
  }
});
