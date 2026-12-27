const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(require.resolve('../public/assets/js/shared.js'), 'utf8');

function setup(t) {
  const dom = new JSDOM('<form><span class="miu-unsaved-flag">Unsaved changes</span><button>Save</button></form>', {
    url: 'https://activities.example.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  Object.assign(window, { Request, Response, Headers });
  let handler;
  const notices = [];
  window.__miuToastViewportActive = true;
  window.addEventListener('miu:saved-toast', event => notices.push(event.detail));
  window.fetch = (...args) => handler(...args);
  window.eval(source);
  const form = window.document.querySelector('form');
  const button = form.querySelector('button');
  form.dataset.miuUnsaved = '1';
  function request(path, method, result, status = 200, body) {
    handler = async () =>
      result instanceof Error
        ? Promise.reject(result)
        : typeof result === 'string' || status === 204
          ? new Response(status === 204 ? null : result, { status })
          : Response.json(result, { status });
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    return window.fetch(path, { method, body: body && JSON.stringify(body) });
  }
  return { form, button, notices, request };
}

test('only a confirmed result clears an edited form and shows sitewide success', async t => {
  const { form, button, notices, request } = setup(t);
  await request('/api/admin/homepage', 'PUT', '<html>Signed out</html>');
  await request('/api/admin/homepage', 'PUT', { message: 'OK' });
  await request('/api/admin/homepage', 'PUT', {});
  assert.equal(form.dataset.miuUnsaved, '1');
  assert.equal(button.classList.contains('is-saved'), false);
  assert.equal(notices.length, 0);
  await request('/api/admin/homepage', 'PUT', { saved: true, title: 'Welcome' });
  assert.equal(form.dataset.miuUnsaved, undefined);
  assert.equal(button.classList.contains('is-saved'), true);
  assert.equal(notices.at(-1).title, 'Settings saved');
});

test('registration and cancellation require their actual outcomes; the scanner shows its own result card', async t => {
  const { notices, request } = setup(t);
  await request('/api/events/1/0/registrations', 'POST', { registered: false });
  await request('/api/events/1/0/registrations', 'DELETE', { registered: false, cancelled: false });
  await request('/api/reverse-attendance/club/1/0/scan', 'POST', { result: 'duplicate', savedToDatabase: false });
  await request('/api/reverse-attendance/club/1/0/scan', 'POST', { result: 'recorded' });
  assert.deepEqual(notices, []);
  await request('/api/events/1/0/registrations', 'POST', { registered: true }, 201);
  await request('/api/events/1/0/registrations', 'DELETE', { registered: false, cancelled: true });
  await request('/api/reverse-attendance/club/1/0/scan', 'POST', { result: 'recorded', savedToDatabase: true });
  assert.deepEqual(
    notices.map(notice => notice.title),
    ['Registered', 'Registration cancelled']
  );
});

test('drafts, submitted requests, review decisions and queued messages use distinct feedback', async t => {
  const { notices, request } = setup(t);
  await request('/api/club/content/feed', 'POST', { id: 7, status: 'draft' }, 201, { submit: true });
  await request('/api/club/content/feed', 'POST', { id: 7, status: 'draft' }, 201, { submit: false });
  await request('/api/club/content/entry_permit', 'POST', { id: 8, status: 'pending_pr' }, 201, { submit: true });
  await request('/api/workflow/requests/content/8/decision', 'POST', { id: '8', workflow: { revision: 1, state: 'review' } }, 200, {
    action: 'approve',
    revision: 1
  });
  await request('/api/workflow/requests/content/8/decision', 'POST', { id: '9', workflow: { revision: 2, state: 'review' } }, 200, {
    action: 'approve',
    revision: 1
  });
  await request('/api/workflow/requests/content/8/decision', 'POST', { id: '8', workflow: { revision: 2, state: 'review' } }, 200, {
    action: 'approve',
    revision: 1
  });
  await request('/api/admin/workflows/feed', 'PUT', { type: 'feed', version: 1, config: { stages: [] } }, 200, { version: 1 });
  await request('/api/admin/workflows/feed', 'PUT', { type: 'feed', version: 2, config: { stages: [] } }, 200, { version: 1 });
  await request('/api/admin/workflows/messages', 'POST', { id: 'mail', channel: 'email', emailStatus: 'pending' }, 202);
  await request('/api/admin/workflows/messages', 'POST', { id: 'mail', channel: 'email', emailStatus: 'unconfigured' }, 202);
  await request('/api/miu-events/content', 'POST', { id: 9 }, 201);
  assert.deepEqual(
    notices.map(notice => notice.title),
    [
      'Saved as draft',
      'Submitted for review',
      'Approval recorded',
      'Workflow saved',
      'Queued for delivery',
      'Message saved. Email delivery is unavailable.'
    ]
  );
});

test('failed writes preserve edits and confirmed deletes, feedback and applications still show success', async t => {
  const { form, notices, request } = setup(t);
  await request('/api/admin/clubs/5', 'DELETE', { ok: false, id: 5, message: 'Delete not confirmed.' });
  await request('/api/admin/clubs/5', 'DELETE', { message: 'Try again.' }, 503);
  await assert.rejects(request('/api/admin/clubs/5', 'DELETE', Object.assign(new Error('Navigation'), { name: 'AbortError' })));
  assert.equal(form.dataset.miuUnsaved, '1');
  assert.deepEqual(
    notices.map(notice => [notice.variant, notice.title]),
    [
      ['error', 'Delete not confirmed.'],
      ['error', 'Try again.']
    ]
  );
  await request('/api/admin/clubs/5', 'DELETE', null, 204);
  await request('/api/feedback/club/8', 'PUT', { saved: true });
  await request('/api/applications', 'POST', { application: { id: 10 } }, 201);
  await request('/api/applications', 'POST', { application: { id: 10 }, managementToken: 'token' }, 201);
  assert.deepEqual(
    notices.slice(2).map(notice => notice.title),
    ['Deleted', 'Feedback submitted', 'Application submitted']
  );
});

test('standalone save notifications use three seconds for success, undo and errors', t => {
  const { form } = setup(t);
  const win = form.ownerDocument.defaultView;
  win.__miuToastViewportActive = false;
  const timer = t.mock.method(win, 'setTimeout', () => 1);
  for (const options of [{ title: 'Saved' }, { onUndo() {} }, { variant: 'error' }]) {
    win.MiuSaveFeedback.showSavedToast(options);
    const [dismiss, delay] = timer.mock.calls.at(-1).arguments;
    assert.equal(delay, 3000);
    dismiss();
    assert.equal(win.document.querySelector('.saved-toast'), null);
  }
});
