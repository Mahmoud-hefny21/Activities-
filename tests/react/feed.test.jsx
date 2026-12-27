// The Feed (client/views/pages/feed.jsx) with MIU / faculty posts: what tests/university-feed
// checked for the old pages/feed.js, now for the React page.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { App } from '../../client/views/pages/feed.jsx';

const post = {
  id: 17,
  type: 'event',
  title: 'MIU Welcome Day',
  description: 'University event details',
  date: '2030-10-20',
  createdAt: '2026-10-18T10:00:00Z',
  publishedBy: 'private.staff@example.test'
};
const logo = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png';
let calls, items, failAfterFirst, watchers;

beforeEach(() => {
  calls = [];
  watchers = [];
  failAfterFirst = false;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollIntoView = function () {};
  Object.assign(window, {
    FeedMedia: { isVideo: () => false, poster: src => src },
    studentFeedbackForm: () => '',
    miuEventPictures: event => [{ src: event.image || event.clubImage || '', isLogo: !event.image }].filter(picture => picture.src),
    isMiuEventLogo: () => false,
    miuImage: url => url,
    MiuSaved: { load: async () => {}, has: () => false, set: async () => {} },
    siteStartup: {
      watch: task => {
        watchers.push(task);
        return () => {};
      }
    }
  });
  window.fetch = async url => {
    url = String(url);
    calls.push(url);
    if (url.startsWith('/api/public-content/feed')) {
      if (failAfterFirst && calls.filter(call => call.startsWith('/api/public-content/feed')).length > 1)
        return { ok: false, status: 503, json: async () => ({}) };
      return {
        ok: true,
        json: async () => ({
          pagination: { page: 1, totalPages: 1, totalItems: items.length },
          items: items.map(item => ({
            club: { id: 0, name: 'Misr International University', image: logo },
            item,
            index: item.id,
            collection: item.type === 'event' ? 'events' : 'posts',
            university: true
          }))
        })
      };
    }
    if (url.startsWith('/api/club-stories')) return { ok: true, json: async () => ({ clubs: [] }) };
    return { ok: true, json: async () => ({ entries: {} }) };
  };
});
afterEach(cleanup);

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
async function page(search = '') {
  history.replaceState(null, '', '/pages/feed.html' + search);
  await act(async () => {
    render(<App />);
  });
  await settle();
  return document.getElementById('communityFeedList');
}

test('a single collaborator stays linked beside the publisher without a dialog', async () => {
  items = [{ ...post, collaborators: [{ id: 12, name: 'MSP', image: logo }] }];
  const list = await page();
  const header = list.querySelector('.feed-author');
  expect(header.querySelector('strong').textContent).toBe('Misr International University and MSP');
  expect(header.querySelector('.collab-name').getAttribute('href')).toBe('/?club=12');
  expect(header.querySelectorAll('.collab-logos img')).toHaveLength(1);
  expect(list.querySelector('.feed-clubs-dialog')).toBeNull();
});

test.each([2, 3])('feed opens a modal with %i collaborators without expanding the post', async count => {
  const collaborators = ['MSP', 'IEEE', 'MUN'].slice(0, count).map((name, i) => ({ id: i + 1, name, image: i ? logo : '' }));
  items = [{ ...post, collaborators }];
  const list = await page();
  const toggle = list.querySelector('.feed-group-name button');
  expect(toggle.textContent).toBe(count + ' others');
  const dialog = list.querySelector('dialog.feed-clubs-dialog');
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  expect(dialog.open).toBe(false);
  await act(async () => toggle.click());
  expect(dialog.open).toBe(true);
  const links = dialog.querySelectorAll('.feed-club-list a');
  expect(links.length).toBe(count + 1);
  expect(links[1].getAttribute('href')).toBe('/?club=1');
  expect(links[count].textContent).toBe(collaborators[count - 1].name);
  await act(async () => dialog.querySelector('h2').click());
  expect(dialog.open).toBe(true);
  await act(async () => dialog.click());
  expect(dialog.open).toBe(false);
  await act(async () => toggle.click());
  await act(async () => dialog.querySelector('.feed-dialog-close').click());
  expect(dialog.open).toBe(false);
});

test('share dialog ignores clicks on its heading and closes on a backdrop click', async () => {
  items = [post];
  const list = await page();
  const proto = HTMLDialogElement.prototype;
  const original = proto.showModal;
  proto.showModal = function () {
    this.open = true;
  };
  try {
    await act(async () => list.querySelector('.feed-share').click());
    const dialog = document.querySelector('dialog.feed-share-dialog');
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    await act(async () => dialog.querySelector('h2').click());
    expect(dialog.open).toBe(true);
    await act(async () => dialog.click());
    expect(dialog.isConnected).toBe(false);
  } finally {
    if (original) proto.showModal = original;
    else delete proto.showModal;
  }
});

test('paginated university events load immediately and retain deep-link focus', async () => {
  items = [post];
  const list = await page('?post=17');
  expect(calls.find(call => call.startsWith('/api/public-content/feed'))).toMatch(/post=17/);
  expect(list.innerHTML).toMatch(/MIU Welcome Day/);
  expect(list.innerHTML).toMatch(/Misr International University/);
  expect(list.innerHTML).not.toMatch(/private.staff/);
  const card = list.querySelector('[data-university-content-id="17"]');
  expect(card).not.toBeNull();
  expect(document.activeElement).toBe(card);
});

test('refresh outages cannot clear university events already shown in the feed', async () => {
  items = [post];
  failAfterFirst = true;
  const list = await page();
  await act(async () => {
    await Promise.all(watchers.map(task => task()));
  });
  await settle();
  expect(list.innerHTML).toMatch(/MIU Welcome Day/);
  expect(list.innerHTML).toMatch(/Misr International University/);
});

test('university announcements keep the official university name and escaped titles', async () => {
  items = [{ ...post, type: 'announcement', title: '<MIU notice>' }];
  const list = await page();
  expect(list.innerHTML).toMatch(/&lt;MIU notice&gt;/);
  expect(list.innerHTML).toMatch(/Misr International University/);
  expect(list.innerHTML).toMatch(/University announcement/);
});

test('the Feed has the filters, search and title of the other pages, and searching asks the server', async () => {
  items = [post];
  await page();
  expect([...document.querySelectorAll('.miu-ref-pills .miu-ref-pill')].map(pill => pill.textContent)).toEqual([
    'All',
    'Announcements',
    'Events',
    'Activities'
  ]);
  expect(document.querySelector('.miu-ref-section-head h2').textContent).toBe('Latest posts');
  await act(async () => document.querySelector('[data-filter="activities"]').click());
  await settle();
  expect(calls.some(call => call.includes('/feed?page=1&filter=activities'))).toBe(true);
  const box = document.getElementById('miuFeedSearch');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'hackathon');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 260));
  });
  expect(calls.some(call => call.includes('q=hackathon'))).toBe(true);
});
