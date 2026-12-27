// Student attendance (client/components/attendance/student-attendance.jsx): what student-attendance.js and
// pr-student-attendance.js did on the PR dashboard.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StudentAttendance, PrStudentAttendance } from '../../client/components/attendance/student-attendance.jsx';
import { Body } from '../../client/views/dashboards/pr-dashboard.jsx';

const student = (name, attended, extra = {}) => ({
  name,
  email: `${name}@x.test`,
  account: name.toLowerCase(),
  universityId: '',
  major: '',
  enrollmentYear: '2024',
  attended,
  approved: attended,
  waiting: 0,
  clubs: ['Chess'],
  lastDate: `2026-01-0${attended}`,
  events: [{ title: 'Expo', club: 'Chess', date: '', role: 'Attendee', status: 'Approved' }],
  ...extra
});
let calls;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
beforeEach(() => {
  calls = [];
  window.MiuSearch = {
    matchesSearch: (query, ...values) =>
      !query ||
      values.flat().some(value =>
        String(value || '')
          .toLowerCase()
          .includes(query)
      )
  };
  window.fetch = async url => {
    calls.push(String(url));
    if (String(url).includes('?year=1999')) return reply({ message: 'No data for that year.' }, 400);
    const students = [
      student('Ada', 3, { universityId: '06700', major: 'CS' }),
      student('Bo', 1, { enrollmentYear: '2023' }),
      student('Cy', 2, { enrollmentYear: '' })
    ];
    return reply({ totals: { students: 3, checkIns: 1200, events: 4, average: 2 }, levels: { 1: 1, '2-3': 2 }, students });
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const $ = selector => document.querySelector(selector);

test('stats, levels, list rows and filters as before', async () => {
  render(<StudentAttendance />);
  expect($('[data-sa-stats]').textContent).toBe('Loading attendance…');
  await settle();
  expect([...document.querySelectorAll('.sa-stat strong')].map(node => node.textContent)).toEqual(['3', '1,200', '4', '2']);
  expect([...document.querySelectorAll('.sa-level')].map(node => node.textContent)).toEqual(['1 event1', '2-3 events2']);
  expect($('.sa-level i').style.width).toBe('50%');
  expect([...$('[name="year"]').options].map(option => option.textContent)).toEqual(['All years', '2024', '2023']);
  expect($('[data-sa-count]').textContent).toBe('3 students');
  const first = $('.sa-row');
  expect(first.querySelector('.sa-rank').className).toBe('sa-rank is-top');
  expect(first.querySelector('.sa-who small').textContent).toBe('ada · Class of 2024 · ID 06700 · CS');
  expect(first.querySelector('.sa-count').textContent).toBe('3events');
  expect(first.querySelector('.sa-events').textContent).toBe(
    '3 approved · 0 waiting for review · Clubs: ChessExpoChess · No date · AttendeeApproved'
  );
  const names = () => [...document.querySelectorAll('.sa-who strong')].map(node => node.textContent);
  fireEvent.input($('[name="sort"]'), { target: { value: 'least' } });
  expect(names()).toEqual(['Bo', 'Cy', 'Ada']);
  fireEvent.input($('[name="year"]'), { target: { value: '2023' } });
  expect(names()).toEqual(['Bo']);
  expect($('[data-sa-count]').textContent).toBe('1 student');
  fireEvent.input($('[name="q"]'), { target: { value: 'zzz' } });
  expect($('[data-sa-count]').textContent).toBe('No students match these filters.');
  expect($('[data-sa-more]').hidden).toBe(true);
});

test('changing the period reloads with ?year and keeps the Excel link in step; errors show in the count line', async () => {
  render(<StudentAttendance />);
  await settle();
  const period = $('[name="period"]');
  const year = String(new Date().getFullYear());
  await act(async () => {
    fireEvent.input(period, { target: { value: year } });
  });
  await settle();
  expect(calls.at(-1)).toBe(`/api/report-downloads/student-attendance?year=${year}`);
  expect($('[data-sa-download]').getAttribute('href')).toBe(`/api/report-downloads/student-attendance.xlsx?year=${year}`);
  const option = document.createElement('option');
  option.value = '1999';
  period.append(option);
  await act(async () => {
    fireEvent.input(period, { target: { value: '1999' } });
  });
  await settle();
  expect($('[data-sa-count]').textContent).toBe('No data for that year.');
  expect($('[data-sa-stats]').textContent).toBe('');
});

test('PR: overview numbers at once, the list only once the panel opens', async () => {
  render(<Body />);
  render(<PrStudentAttendance />);
  await settle();
  expect($('[data-sa-overview="checkIns"]').textContent).toBe('1,200');
  expect($('#studentAttendanceHost').children.length).toBe(0);
  await act(async () => {
    $('#studentAttendancePanel').hidden = false;
  });
  await settle();
  expect($('#studentAttendanceHost > .sa-panel')).not.toBeNull();
  expect($('[data-sa-count]').textContent).toBe('3 students');
});
