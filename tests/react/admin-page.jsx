// The admin page as the server sends it, with every API answer mocked (used by the admin-*.test.jsx files).
import { act, cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { vi } from 'vitest';
import '../../public/assets/js/search-text.js';
import { Body } from '../../client/templates/admin-dashboard.jsx';

// jsdom draws nothing, so it has no scrolling.
Element.prototype.scrollIntoView ??= () => {};
export const settle = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });

// answers: { '/api/clubs': data, 'PATCH /api/admin/clubs/3': body => data }. An Error answers with status 400.
export async function openAdmin(tool, answers, element) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address, options = {}) => {
      const url = String(address),
        method = options.method || 'GET',
        body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      calls.push({ method, url, body });
      const name = method === 'GET' ? url : `${method} ${url}`;
      const key = Object.keys(answers)
        .filter(item => name.startsWith(item))
        .sort((a, b) => b.length - a.length)[0];
      let data;
      try {
        data = typeof answers[key] === 'function' ? await answers[key](body, url) : answers[key];
      } catch (error) {
        data = error;
      }
      const failed = key === undefined || data instanceof Error;
      return {
        ok: !failed,
        status: key === undefined ? 404 : failed ? 400 : 200,
        headers: new Headers(),
        blob: async () => new Blob(['x']),
        json: async () => (failed ? { message: data?.message || `No answer for ${name}` } : data)
      };
    })
  );
  vi.stubGlobal('adminDashboardData', { ready: Promise.resolve({ cacheKey: 'fixture' }), watch: () => () => {}, invalidate: vi.fn() });
  vi.stubGlobal(
    'miuConfirmAction',
    vi.fn(async () => true)
  );
  vi.stubGlobal('showSavedToast', vi.fn());
  document.body.dataset.tool = tool;
  history.replaceState(null, '', location.pathname.startsWith('/admin') ? location.href : '/admin/' + tool);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  // As services/admin/admin-dashboard-pages.js does: only the open page shows.
  container.querySelector('#overviewPage').hidden = Boolean(tool);
  container.querySelector('#toolPage').hidden = !tool;
  const host = container.querySelector(tool ? '#toolContent' : '#overviewContent');
  host.replaceChildren();
  const view = element && render(element, { container: host });
  await settle();
  return { calls, container, host, view, writes: () => calls.filter(call => call.method !== 'GET') };
}
export function closeAdmin() {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  delete document.body.dataset.tool;
  history.replaceState(null, '', '/');
}
export const text = node => node?.textContent.replace(/\s+/g, ' ').trim();
