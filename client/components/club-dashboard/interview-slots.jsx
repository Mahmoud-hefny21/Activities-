// Home page, president "Interview times" (React port of president-interview-slots.js): add days and times
// with seats; applicants book one when they apply. The server keeps booked times safe (cannot remove them
// or set seats below the bookings). The form stays server-rendered; React draws #interviewSlotList.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { api, el } from '../../lib/helpers.js';

const plain = slot => ({
  id: slot.id,
  date: slot.date,
  start: slot.start,
  end: slot.end,
  capacity: Number(slot.capacity),
  location: slot.location || ''
});
const say = (text, error = false) => {
  const feedback = el('interviewSlotFeedback');
  feedback.textContent = text;
  feedback.classList.toggle('is-error', error);
};
const toMinutes = hhmm => {
  const [h, m] = String(hhmm || '')
    .split(':')
    .map(Number);
  return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : NaN;
};
const fromMinutes = total => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

const request = (method, body) =>
  api(
    '/api/club/interview-slots',
    { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) },
    'Interview times are unavailable right now.'
  );

function Slot({ slot, save, all }) {
  const least = Math.max(1, slot.booked);
  const onSeats = event => {
    const input = event.target,
      value = Number(input.value);
    if (!Number.isInteger(value) || value < least) {
      input.value = String(slot.capacity);
      say(`Seats cannot be fewer than ${least}.`, true);
      return;
    }
    void save(
      all.map(item => (item.id === slot.id ? { ...plain(item), capacity: value } : plain(item))),
      'Seats updated.'
    );
  };
  return (
    <li className={'interview-slot-item' + (slot.past ? ' is-past' : '')}>
      <div>
        <strong>{slot.label}</strong>
        <span>
          {[slot.location, `${slot.booked} of ${slot.capacity} booked`, slot.past ? 'Passed' : slot.booked >= slot.capacity ? 'Full' : '']
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {/* React's onChange fires on every keystroke; the old script saved on the native change event. */}
      <label className="interview-slot-seats">
        Seats{' '}
        <input
          type="number"
          min={String(least)}
          max="500"
          defaultValue={String(slot.capacity)}
          aria-label={`Seats for ${slot.label}`}
          ref={node => {
            if (!node) return undefined;
            node.addEventListener('change', onSeats);
            return () => node.removeEventListener('change', onSeats);
          }}
        />
      </label>
      <button
        type="button"
        className="secondary-btn"
        disabled={slot.booked > 0}
        title={slot.booked > 0 ? 'Booked times cannot be removed.' : undefined}
        onClick={() => void save(all.filter(item => item.id !== slot.id).map(plain), 'Interview time removed.')}
      >
        Remove
      </button>
    </li>
  );
}

export function InterviewSlots() {
  const [view, setView] = useState(null); // { slots, draw }
  const s = useRef({ slots: [], loaded: false, busy: false, draws: 0, sig: '' }).current;
  const show = () => setView({ slots: s.slots, draw: ++s.draws });

  async function load(quiet = false) {
    if (s.busy) return;
    try {
      const next = (await request('GET')).slots || [];
      const sig = JSON.stringify(next);
      s.loaded = true;
      if (quiet && sig === s.sig) return;
      s.slots = next;
      s.sig = sig;
      show();
    } catch (error) {
      if (!quiet) say(error.message, true);
    }
  }
  async function save(next, done) {
    if (s.busy) return false;
    s.busy = true;
    say('Saving…');
    try {
      const result = await request('PUT', { slots: next });
      if (result?.saved !== true || !Array.isArray(result.slots)) throw new Error('Could not confirm the interview times were saved.');
      s.slots = result.slots;
      s.sig = JSON.stringify(result.slots);
      show();
      say(done);
      return true;
    } catch (error) {
      await load();
      say(error.message, true);
      return false;
    } finally {
      s.busy = false;
    }
  }

  useEffect(() => {
    const panel = el('presidentInterviewSlots');
    if (!panel) return undefined;
    const form = el('interviewSlotForm');
    const onSubmit = async event => {
      event.preventDefault();
      const data = new FormData(form);
      const slot = {
        date: data.get('date'),
        start: data.get('start'),
        end: data.get('end'),
        capacity: Number(data.get('capacity')),
        location: String(data.get('location') || '').trim()
      };
      const interval = Number(data.get('interval') || 0);
      if (slot.end <= slot.start) {
        say('The end time must be after the start time.', true);
        return;
      }
      let toAdd = [slot];
      if (interval > 0) {
        const startMin = toMinutes(slot.start),
          endMin = toMinutes(slot.end);
        if (endMin - startMin < interval) {
          say(`The time range must be at least ${interval} minutes.`, true);
          return;
        }
        const existing = new Set(s.slots.map(item => `${item.date}|${item.start}|${item.end}`));
        toAdd = [];
        for (let t = startMin; t + interval <= endMin; t += interval) {
          const nextSlot = { ...slot, start: fromMinutes(t), end: fromMinutes(t + interval) };
          if (!existing.has(`${nextSlot.date}|${nextSlot.start}|${nextSlot.end}`)) toAdd.push(nextSlot);
        }
        if (!toAdd.length) {
          say('All interview times in this range are already added.', true);
          return;
        }
      }
      const message =
        toAdd.length === 1
          ? 'Interview time added.'
          : `${toAdd.length} interview times added (${interval} min each). Applicants can book them now.`;
      const saved = await save([...s.slots.map(plain), ...toAdd], message);
      if (saved) {
        form.elements.start.value = form.elements.end.value;
        form.elements.end.value = '';
        if (s.slots.length && s.slots.every(item => item.past)) {
          say(`${message} Note: these times have already passed today, so applicants only see upcoming (future) times.`);
        }
      }
    };
    // Load the first time the president opens this section.
    const section = panel.closest('section');
    const isVisible = () =>
      Boolean(
        section && !section.classList.contains('hidden') && document.getElementById('headDashboardView')?.classList.contains('active')
      );
    const maybeLoad = () => {
      if (!s.loaded && section && !section.classList.contains('hidden')) void load();
    };
    const quietRefresh = () => {
      if (!s.loaded || s.busy || document.visibilityState !== 'visible' || !isVisible()) return;
      if (el('interviewSlotList')?.contains(document.activeElement)) return;
      void load(true);
    };
    const observer = new MutationObserver(maybeLoad);
    let live = true;
    let pollTimer = 0;
    whenReady(() => {
      if (!live) return;
      form.addEventListener('submit', onSubmit);
      observer.observe(section, { attributes: true, attributeFilter: ['class'] });
      maybeLoad();
      pollTimer = window.setInterval(quietRefresh, 12000);
      window.addEventListener('focus', quietRefresh);
      window.addEventListener('online', quietRefresh);
      window.addEventListener('dashboard:refresh', quietRefresh);
      document.addEventListener('visibilitychange', quietRefresh);
    });
    return () => {
      live = false;
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', quietRefresh);
      window.removeEventListener('online', quietRefresh);
      window.removeEventListener('dashboard:refresh', quietRefresh);
      document.removeEventListener('visibilitychange', quietRefresh);
      form.removeEventListener('submit', onSubmit);
      observer.disconnect();
    };
  }, []);

  const list = el('interviewSlotList');
  if (!view || !list) return null;
  return createPortal(
    view.slots.length ? (
      view.slots.map(slot => <Slot key={`${view.draw}:${slot.id}`} slot={slot} save={save} all={view.slots} />)
    ) : (
      <li className="interview-slot-empty">No interview times yet.</li>
    ),
    list
  );
}
