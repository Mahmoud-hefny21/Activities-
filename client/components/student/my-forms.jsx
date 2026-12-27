import { useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { countPortal } from '../../lib/count-portal.js';
import { MIU_LOGO } from '../../lib/brand.js';
import { confirmAction } from '../shared/site-dialog.jsx';

const storageKey = 'miu-my-forms';
const statusLabels = { pending: 'Pending', processing: 'Processing', accepted: 'Accepted', rejected: 'Rejected', removed: 'Removed' };
let attendancePrefetchScheduled = false;
const store = createStore({ forms: null, feedback: null });
function publish(change) {
  store.set({ ...store.get(), ...change });
}

function getStoredMyForms() {
  try {
    const records = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(records) ? records.filter(item => Number.isFinite(Number(item.id)) && typeof item.token === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberMyForm(id, token) {
  const records = getStoredMyForms().filter(item => Number(item.id) !== Number(id));
  records.push({ id: Number(id), token });
  localStorage.setItem(storageKey, JSON.stringify(records));
}

export async function loadMyForms(state) {
  const storedResults = await Promise.all(
    getStoredMyForms().map(async entry => {
      try {
        const response = await fetch('/api/my-forms/' + encodeURIComponent(entry.id), {
          headers: { Authorization: 'Bearer ' + entry.token },
          cache: 'no-store'
        });
        if (!response.ok) return null;
        return { ...entry, ...(await response.json()) };
      } catch {
        return null;
      }
    })
  );
  const formsById = new Map(storedResults.filter(Boolean).map(item => [Number(item.id), item]));
  try {
    const response = await fetch('/api/student/my-forms', { cache: 'no-store' });
    if (response.ok) {
      const result = await response.json();
      for (const item of Array.isArray(result.forms) ? result.forms : []) {
        const existing = formsById.get(Number(item.id));
        formsById.set(Number(item.id), { ...existing, ...item, token: existing?.token || '', studentOwned: true });
      }
    }
  } catch {
    // Keep device-local code-based forms visible if the account lookup is unavailable.
  }
  state.myForms = [...formsById.values()];
  const forms = state.myForms.map(item => {
    const app = item.application;
    const club = state.clubs.find(entry => entry.id === app.clubId);
    return { item, club, logo: (window.miuImage || String)(club?.image || MIU_LOGO, 120) };
  });
  publish({ forms, state });
  if (window.loadMemberAttendanceAssignments && !attendancePrefetchScheduled) {
    attendancePrefetchScheduled = true;
    if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(() => window.loadMemberAttendanceAssignments());
    else void window.loadMemberAttendanceAssignments();
  }
}

async function removeMyForm(item, state) {
  const club = state.clubs.find(entry => entry.id === item.application.clubId);
  if (!(await confirmAction('Remove your application to ' + (club?.name || 'this club') + '?'))) return;
  const response = await fetch('/api/my-forms/' + encodeURIComponent(item.id), {
    method: 'DELETE',
    headers: item.token ? { Authorization: 'Bearer ' + item.token } : {}
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    publish({ feedback: { message: result.message || 'Could not remove this form.', error: true } });
    return;
  }
  const stored = getStoredMyForms().filter(entry => Number(entry.id) !== Number(item.id));
  localStorage.setItem(storageKey, JSON.stringify(stored));
  publish({ feedback: { message: 'Your form was removed.', error: false } });
  await loadMyForms(state);
}

function MyFormCard({ record, state }) {
  const { item, club, logo } = record;
  const app = item.application;
  const status = app.status === 'pending' && app.interviewed ? 'processing' : app.status || 'pending';
  return (
    <article className="my-form-card">
      <div className="my-form-summary">
        <img className="my-form-logo" alt="" loading="lazy" src={String(logo)} />
        <div className="my-form-copy">
          <h3>{String(club?.name || 'Club')}</h3>
          <p>{String(app.committee || 'Committee')}</p>
        </div>
        <span className={'my-form-status is-' + status}>{statusLabels[status] || 'Pending'}</span>
      </div>
      <div className="my-form-actions">
        {item.canEdit ? (
          <>
            <button type="button" className="secondary-btn" onClick={() => startEditingMyForm(item)}>
              Edit form
            </button>
            <button type="button" className="delete-btn" onClick={() => removeMyForm(item, state)}>
              Remove form
            </button>
          </>
        ) : (
          <span className="my-form-locked">Editing is closed</span>
        )}
      </div>
    </article>
  );
}

const countIds = ['studentDashboardApplicationCount', 'studentSidebarApplicationCount'];
export function MyForms() {
  const { forms, state, feedback } = useStore(store);
  const list = document.getElementById('myFormsList');
  const message = document.getElementById('myFormsFeedback');
  useLayoutEffect(() => {
    if (feedback) message?.classList.toggle('is-error', feedback.error);
  }, [feedback, message]);

  useEffect(() => {
    if (!state) return undefined;
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      if (!document.getElementById('myFormsView')?.classList.contains('active')) return;
      void loadMyForms(state);
    };
    const timer = window.setInterval(sync, 15000);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    window.addEventListener('dashboard:refresh', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('dashboard:refresh', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [state]);

  return (
    <>
      {forms && countIds.map(id => countPortal(id, forms.length))}
      {forms &&
        list &&
        createPortal(
          forms.length ? (
            forms.map(record => <MyFormCard key={record.item.id} record={record} state={state} />)
          ) : (
            <div className="empty my-forms-empty">No applications yet.</div>
          ),
          list
        )}
      {feedback && message && createPortal(String(feedback.message), message)}
    </>
  );
}
