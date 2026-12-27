// "Add a club" on the Dean and PR dashboards (client/components/staff/add-club.jsx).
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AddClub } from '../../client/components/staff/add-club.jsx';
import { Body as Dean, Head as DeanHead } from '../../client/views/dashboards/dean-dashboard.jsx';
import { Body as Pr, Head as PrHead } from '../../client/views/dashboards/pr-dashboard.jsx';
import { Body as English } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('only the Dean and PR dashboards have the panel, its menu line and the image upload', () => {
  for (const [Body, Head] of [
    [Dean, DeanHead],
    [Pr, PrHead]
  ]) {
    const page = renderToStaticMarkup(<Body />);
    expect(page).toContain('data-dashboard-panel="addClubPanel"');
    expect(page.match(/id="addClubPanel"/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<Head />)).toContain('/assets/js/cloudinary-upload.js');
  }
  expect(renderToStaticMarkup(<English />)).not.toContain('addClubPanel');
});

test('the form uploads the logo, sends the club, and keeps what was typed when it is refused', async () => {
  document.body.innerHTML = '<div id="addClubHost"></div>';
  render(<AddClub />);
  const form = document.getElementById('addClubForm'),
    feedback = document.getElementById('addClubFeedback');
  const values = {
    name: 'Robotics',
    category: 'Technology',
    tagline: 'We build robots',
    description: 'Weekly workshops',
    clubLoginEmail: 'lead@miuegypt.edu.eg'
  };
  for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
  const upload = vi.fn(async () => ({ url: 'https://res.cloudinary.com/x/logo.png', publicId: 'clubs/logo' }));
  let answer = {
    ok: false,
    status: 409,
    json: async () => ({ code: 'CLUB_ALREADY_EXISTS', archived: false, message: 'Open it from Club management.' })
  };
  const fetch = vi.fn(async () => answer);
  vi.stubGlobal('uploadImageToCloudinary', upload);
  vi.stubGlobal('fetch', fetch);
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(upload.mock.calls[0][1]).toBe('club');
  expect(feedback.textContent).toBe('A club with this name already exists.');
  expect(feedback.classList.contains('is-error')).toBe(true);
  expect(form.elements.name.value).toBe('Robotics');

  answer = { ok: true, status: 201, json: async () => ({ id: 9, name: 'Robotics' }) };
  await act(async () => {
    fireEvent.submit(form);
  });
  const [url, init] = fetch.mock.calls[1];
  expect([url, init.method]).toEqual(['/api/committee/clubs', 'POST']);
  // Registration starts closed, so adding a club notifies nobody unless "Open" is chosen.
  expect(JSON.parse(init.body)).toEqual({
    ...values,
    supervisorEmail: '',
    status: 'closed',
    imageUrl: 'https://res.cloudinary.com/x/logo.png',
    imagePublicId: 'clubs/logo',
    imageFit: 'contain'
  });
  expect(feedback.textContent).toContain('Robotics was added.');
  const next = document.getElementById('addClubForm');
  expect([next.elements.name.value, next.elements.status.value]).toEqual(['', 'closed']);
});
