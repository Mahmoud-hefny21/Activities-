// Whoever misses something in their record is asked for exactly that; nobody else sees the popup.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DetailsPrompt } from '../../client/components/student/details-prompt.jsx';

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
let missing, saved, saveStatus, skipped, reads, laters;
beforeEach(() => {
  saved = [];
  skipped = 0;
  laters = 0;
  reads = [];
  saveStatus = 200;
  missing = ['major', 'phone'];
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  window.MiuStudentFields = { faculties: [{ key: 'cs', name: 'Faculty of Computer Science' }] };
  window.fetch = async (url, init = {}) => {
    if (url === '/api/site/account-photo') {
      expect(JSON.parse(init.body)).toEqual({ promptDismissed: true });
      skipped++;
      return reply({});
    }
    if (url === '/api/my-details/later') return reply({ last: ++laters > 1 });
    if (init.method !== 'PUT') reads.push(url);
    if (init.method !== 'PUT') return missing ? reply({ missing }) : { ok: true, status: 204 };
    saved.push(JSON.parse(init.body));
    return saveStatus === 200 ? reply({ missing: [] }) : reply({ message: 'Enter a phone number like 01012345678.' }, saveStatus);
  };
});
afterEach(() => {
  cleanup();
  delete window.MiuStudentFields;
});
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
  await act(async () => {
    fireEvent.submit(document.querySelector('form'));
  });
  await settle();
  expect(document.querySelector('[role="alert"]').textContent).toBe('Enter a phone number like 01012345678.');
  saveStatus = 200;
  await act(async () => {
    fireEvent.submit(document.querySelector('form'));
  });
  await settle();
  expect(saved.at(-1)).toEqual({ major: 'Faculty of Computer Science', phone: '01012345678' });
  expect(dialog()).toBeNull();
});

test('the photo is in the same popup: optional beside other fields, and uploaded when chosen; saving without it is a Later for the photo', async () => {
  missing = ['major', 'photo'];
  const uploaded = [];
  window.saveAccountPhoto = async file => {
    uploaded.push(file.name);
  };
  for (const file of [new File(['x'], 'me.png', { type: 'image/png' }), null]) {
    render(<DetailsPrompt />);
    await settle();
    expect(document.querySelectorAll('dialog')).toHaveLength(1);
    expect(document.querySelector('label[for="missing-photo"]').textContent).toBe('Profile photo Optional');
    fireEvent.change(document.querySelector('#missing-major'), { target: { value: 'Faculty of Computer Science' } });
    if (file)
      await act(async () => {
        fireEvent.change(document.querySelector('#missing-photo'), { target: { files: [file] } });
      });
    expect(document.querySelector('.photo-picker').textContent).toBe(
      file ? 'Change photome.png' : 'Add your photoShow your face clearly, max 10 MB'
    );
    const real = window.FormData;
    // jsdom does not read a file set by a test into FormData.
    if (file)
      window.FormData = globalThis.FormData = class extends real {
        *[Symbol.iterator]() {
          yield ['major', 'Faculty of Computer Science'];
          yield ['photo', file];
        }
      };
    await act(async () => {
      fireEvent.submit(document.querySelector('form'));
    });
    window.FormData = globalThis.FormData = real;
    await settle();
    expect(saved.at(-1)).toEqual({ major: 'Faculty of Computer Science' });
    expect(dialog()).toBeNull();
    cleanup();
  }
  expect(uploaded).toEqual(['me.png']);
  expect([laters, skipped]).toEqual([1, 0]);
  delete window.saveAccountPhoto;
});

test('only the photo missing: the same popup; the second Later is the last and sends the reminder, whose link asks again', async () => {
  missing = ['photo'];
  render(<DetailsPrompt />);
  await settle();
  expect([...document.querySelectorAll('.field-group label')].map(label => label.textContent)).toEqual(['Profile photo']);
  expect(document.querySelector('#missing-photo').required).toBe(true);
  fireEvent.click(document.querySelector('.secondary-btn'));
  await settle();
  expect([laters, skipped]).toEqual([1, 0]);
  cleanup();
  render(<DetailsPrompt />);
  await settle();
  fireEvent.click(document.querySelector('.site-dialog-close'));
  await settle();
  expect([laters, skipped]).toEqual([2, 1]);
  cleanup();
  window.history.replaceState(null, '', '/?myForms=1&addPhoto=1');
  render(<DetailsPrompt />);
  await settle();
  expect(reads.at(-1)).toBe('/api/my-details/missing?photo=1');
  expect(dialog().open).toBe(true);
  expect(window.location.search).toBe('?myForms=1');
});

test('Later closes it and tells the server; a complete record or a signed-out visitor never sees it', async () => {
  render(<DetailsPrompt />);
  await settle();
  fireEvent.click(document.querySelector('.secondary-btn'));
  expect(dialog()).toBeNull();
  await settle();
  expect([laters, skipped]).toEqual([1, 0]);
  for (const next of [[], null]) {
    cleanup();
    missing = next;
    render(<DetailsPrompt />);
    await settle();
    expect(dialog()).toBeNull();
  }
});
