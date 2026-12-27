import { readFileSync } from 'node:fs';
import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeMemberRoster, loadClubMembers } from '../../client/components/club-dashboard/member-roster-controls.jsx';
import { memberRank, sortMembers } from '../../client/components/club-dashboard/member-roster.jsx';

afterEach(() => vi.unstubAllGlobals());

const members = [
  { id: 1, name: 'Zeina Member', committee: 'PR', position: 'Member' },
  { id: 2, name: 'Adam Head', committee: 'Operations', position: 'Head of Operations' },
  { id: 3, name: 'Mona President', committee: 'Board', position: 'President' },
  { id: 4, name: 'Basel Co', committee: 'PR', position: 'Co-Head of PR' },
  { id: 5, name: 'Omar Vice', committee: 'Board', position: 'Vice President' },
  { id: 6, name: 'Hana Secretariat', committee: 'Board', position: 'Secretariat' },
  { id: 7, name: 'Ali Member', committee: 'Media', position: 'Member' }
];

test('members sort by their place in the club, by name either way, or by committee', () => {
  const names = list => list.map(member => member.name.split(' ')[0]);
  expect(names(sortMembers(members, 'role'))).toEqual(['Mona', 'Omar', 'Hana', 'Adam', 'Basel', 'Ali', 'Zeina']);
  expect(names(sortMembers(members, 'name'))).toEqual(['Adam', 'Ali', 'Basel', 'Hana', 'Mona', 'Omar', 'Zeina']);
  expect(names(sortMembers(members, 'name-desc'))).toEqual(['Zeina', 'Omar', 'Mona', 'Hana', 'Basel', 'Ali', 'Adam']);
  expect(names(sortMembers(members, 'committee'))).toEqual(['Mona', 'Omar', 'Hana', 'Ali', 'Adam', 'Basel', 'Zeina']);
  expect(memberRank('Director General')).toBeLessThan(memberRank('Board'));
  expect(memberRank('')).toBe(99);
});

test('opening the custom sort menu keeps scrolling inside the options', () => {
  const { container } = render(<iframe title="Roster" />);
  const frame = container.querySelector('iframe').contentWindow;
  const doc = frame.document;
  doc.body.innerHTML = renderToStaticMarkup(<Body />);
  const dialog = doc.getElementById('memberManagerDialog');
  dialog.open = true;
  doc.getElementById('memberSort').hidden = false;
  frame.HTMLElement.prototype.scrollIntoView = () => dialog.dispatchEvent(new frame.Event('scroll'));
  const shared = readFileSync('public/assets/js/shared.js', 'utf8');
  frame.eval(shared.slice(shared.indexOf('(function initMiuCustomSelects()')));
  const trigger = dialog.querySelector('#memberSort .miu-select-trigger');
  trigger.click();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  dialog.querySelectorAll('.miu-select-option')[1].click();
  expect(doc.getElementById('memberSortSelect').value).toBe('name');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

test('the Sort menu reorders the roster and keeps the search and committee filter', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        members,
        committees: ['Board', 'PR', 'Operations', 'Media'],
        badges: ['Member'],
        totalCount: 7,
        canManage: true
      })
    }))
  );
  vi.stubGlobal('state', { clubAccount: { role: 'president' } });
  initializeMemberRoster();
  await act(() => loadClubMembers(true));
  const order = () => [...get('clubMemberList').querySelectorAll('.member-roster-card strong')].map(item => item.textContent.split(' ')[0]);
  expect(get('memberSort').hidden).toBe(false);
  expect(order()).toEqual(['Mona', 'Omar', 'Hana', 'Adam', 'Basel', 'Ali', 'Zeina']);
  fireEvent.input(get('memberSearchInput'), { target: { value: 'member' } });
  fireEvent.change(get('memberSortSelect'), { target: { value: 'name' } });
  expect(order()).toEqual(['Adam', 'Ali', 'Basel', 'Hana', 'Mona', 'Omar', 'Zeina']);
  const visible = [...get('clubMemberList').querySelectorAll('.member-roster-card')]
    .filter(card => !card.hidden)
    .map(card => card.querySelector('strong').textContent);
  expect(visible).toEqual(['Ali Member', 'Zeina Member']);
});
