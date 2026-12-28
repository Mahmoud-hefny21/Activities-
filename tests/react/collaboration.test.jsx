import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import {
  CollabAttribution,
  CollabLogos,
  CollaborationsDialog,
  CollaboratorPicker,
  CollaboratorStatuses
} from '../../client/components/content/collaboration.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('attribution continues the publisher name Instagram-style, each club linking to its View Club page; nothing for single-club items', () => {
  const { container } = render(
    <CollabAttribution
      collaborators={[
        { id: 12, name: 'ACM MIU', image: '' },
        { id: 13, name: 'Enactus MIU', image: '' }
      ]}
    />
  );
  expect(container.textContent).toBe(', ACM MIU and Enactus MIU');
  expect([...container.querySelectorAll('a.collab-name')].map(link => link.getAttribute('href'))).toEqual(['/?club=12', '/?club=13']);
  cleanup();
  expect(render(<CollabAttribution collaborators={[]} />).container.innerHTML).toBe('');
});

test('collaborating logos stack beside the publisher avatar, at most three, skipping clubs without a logo', () => {
  const clubs = [1, 2, 3, 4]
    .map(id => ({ id, name: 'Club ' + id, image: '/logo' + id + '.png' }))
    .concat({ id: 5, name: 'No logo', image: '' });
  const { container } = render(<CollabLogos collaborators={clubs} />);
  expect(container.querySelectorAll('.collab-logos img')).toHaveLength(3);
  cleanup();
  expect(render(<CollabLogos collaborators={[{ id: 5, name: 'No logo', image: '' }]} />).container.innerHTML).toBe('');
});

test('invited clubs show their answers', () => {
  const { container } = render(
    <CollaboratorStatuses
      collaborators={[
        { clubId: 12, clubName: 'ACM MIU', status: 'accepted' },
        { clubId: 13, clubName: 'Enactus MIU', status: 'pending' }
      ]}
    />
  );
  expect([...container.querySelectorAll('.collab-answer')].map(badge => [badge.className, badge.textContent])).toEqual([
    ['collab-answer is-accepted', 'Accepted'],
    ['collab-answer is-pending', 'Invitation pending']
  ]);
});

test('accepting an invitation posts the answer and reloads the list', async () => {
  const invitation = {
    requestId: 8,
    title: 'Expo',
    type: 'event',
    date: '2026-12-18',
    time: '14:00',
    response: 'pending',
    owner: { id: 11, name: 'IEEE MIU', image: '' }
  };
  const fetch = vi.fn(async (url, options = {}) => ({
    ok: true,
    json: async () => (options.method === 'POST' ? { ok: true } : [invitation])
  }));
  vi.stubGlobal('fetch', fetch);
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  const { container } = render(
    <>
      <button type="button" data-collab-dialog-open="">
        Collaborations
      </button>
      <dialog id="collabInvitationsDialog">
        <div id="collabInvitationsDialogBody" />
      </dialog>
      <CollaborationsDialog />
    </>
  );
  await act(async () => {
    fireEvent.click(container.querySelector('[data-collab-dialog-open]'));
  });
  const accept = [...container.querySelectorAll('button')].find(button => button.textContent === 'Accept');
  await act(async () => {
    fireEvent.click(accept);
  });
  const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(post[0]).toBe('/api/club/collaboration/invitations/8');
  expect(JSON.parse(post[1].body)).toEqual({ response: 'accept' });
  expect(fetch.mock.calls.filter(([url, options]) => url === '/api/club/collaboration/invitations' && !options?.method).length).toBe(2);
});

test('pressing the field opens and closes the clubs list, and a pick adds the club', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({
      ok: true,
      json: async () =>
        [
          { id: 2, name: 'Tuners', image: '/t.png' },
          { id: 3, name: 'Utopia', image: '/u.png' }
        ].filter(club => club.name.toLowerCase().includes(new URL(url, 'http://x').searchParams.get('q')))
    }))
  );
  const onChange = vi.fn();
  const { container } = render(<CollaboratorPicker value={[]} onChange={onChange} />);
  const toggle = container.querySelector('#collaboratorSearch');
  const names = () => [...container.querySelectorAll('.collab-results button')].map(item => item.textContent);
  expect(container.querySelector('.collab-results')).toBeNull();
  fireEvent.click(toggle);
  await waitFor(() => expect(names()).toEqual(['Tuners', 'Utopia']));
  expect(container.querySelector('.collab-results img').getAttribute('src')).toBe('/t.png');
  fireEvent.click(toggle);
  expect(container.querySelector('.collab-results')).toBeNull();
  fireEvent.change(container.querySelector('#collaboratorSearch'), { target: { value: 'uto' } });
  await waitFor(() => expect(names()).toEqual(['Utopia']));
  fireEvent.click(container.querySelector('.collab-results button'));
  expect(onChange).toHaveBeenCalledWith([{ id: 3, name: 'Utopia', image: '/u.png' }]);
});
