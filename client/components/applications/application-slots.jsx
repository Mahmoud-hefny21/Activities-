import { useEffect, useMemo, useRef, useState } from 'react';

export function ApplicationSlots({ slots, currentId, currentLabel }) {
  const kept = currentId && !slots.some(slot => slot.id === currentId) && currentLabel;
  return (
    <>
      <option value="">Choose an interview time</option>
      {kept ? <option value={String(currentId)}>{currentLabel} (your current time)</option> : null}
      {slots.map((slot, index) => {
        const own = slot.id === currentId;
        const seats = own
          ? 'your current time'
          : slot.seatsLeft > 0
            ? `${slot.seatsLeft} seat${slot.seatsLeft === 1 ? '' : 's'} left`
            : 'full';
        const label = `${slot.label}${slot.location ? ' \u00b7 ' + slot.location : ''} \u2014 ${seats}`;
        return (
          <option key={index} value={String(slot.id)} disabled={!own && slot.seatsLeft <= 0}>
            {label}
          </option>
        );
      })}
    </>
  );
}

function splitSlotLabel(slot) {
  const raw = String(slot.label || '');
  const parts = raw.split(' \u00b7 ');
  if (parts.length >= 2) return { day: parts[0], time: parts.slice(1).join(' \u00b7 ') };
  return { day: slot.date || 'Available times', time: raw };
}

export function ApplicationSlotPicker({ slots: initialSlots, currentId, currentLabel, select, clubId }) {
  const [liveSlots, setLiveSlots] = useState(initialSlots);
  useEffect(() => {
    setLiveSlots(initialSlots);
  }, [initialSlots]);
  const kept = currentId && !liveSlots.some(slot => slot.id === currentId) && currentLabel;
  const items = useMemo(() => {
    const list = [];
    if (kept)
      list.push({
        id: String(currentId),
        date: 'current',
        label: currentLabel,
        location: '',
        seatsLeft: 1,
        own: true,
        day: 'Your booked time',
        time: currentLabel
      });
    for (const slot of liveSlots) {
      const { day, time } = splitSlotLabel(slot);
      list.push({ ...slot, id: String(slot.id), own: slot.id === currentId, day, time });
    }
    return list;
  }, [liveSlots, currentId, currentLabel, kept]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const key = item.day;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return [...map.entries()];
  }, [items]);

  const [selectedId, setSelectedId] = useState(String(currentId || ''));
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const initialDay = useMemo(() => {
    const chosen = items.find(item => item.id === String(currentId || ''));
    return chosen ? chosen.day : groups[0]?.[0] || '';
  }, [items, groups, currentId]);
  const [activeDay, setActiveDay] = useState(initialDay);

  useEffect(() => {
    setSelectedId(String(currentId || ''));
    setActiveDay(initialDay);
    setOpen(false);
  }, [currentId, initialDay]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!clubId) return undefined;
    let active = true;
    let lastSig = JSON.stringify(initialSlots || []);
    const sync = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      if (!document.getElementById('applicationView')?.classList.contains('active')) return;
      try {
        const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/interview-slots`, { cache: 'no-store' });
        if (!res.ok || !active) return;
        const fresh = (await res.json()).slots || [];
        const sig = JSON.stringify(fresh);
        if (sig === lastSig) return;
        lastSig = sig;
        setLiveSlots(fresh);
        if (select) {
          const prevVal = select.value;
          window.mountApplicationSlots?.(select, fresh, currentId, currentLabel);
          if (prevVal && [...select.options].some(o => o.value === prevVal && !o.disabled)) select.value = prevVal;
        }
      } catch {
        /* Keep current slots visible on transient network failure. */
      }
    };
    const timer = window.setInterval(sync, 12000);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [clubId, currentId, currentLabel, select, initialSlots]);

  if (!items.length) return null;
  const currentGroup = groups.find(([day]) => day === activeDay) || groups[0];
  const chosenItem = items.find(item => item.id === selectedId);

  const pick = item => {
    setSelectedId(item.id);
    setOpen(false);
    if (select) {
      select.value = item.id;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  return (
    <div ref={rootRef} className={'slot-picker-dropdown' + (open ? ' is-open' : '')}>
      <button
        type="button"
        className={'slot-picker-trigger' + (chosenItem ? ' has-value' : '')}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen(v => !v)}
      >
        <span className="slot-picker-trigger-text">
          {chosenItem ? `${chosenItem.label}${chosenItem.location ? ` · ${chosenItem.location}` : ''}` : 'Choose an interview time'}
        </span>
        <span className="slot-picker-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div className="slot-picker-shell">
          {groups.length > 1 ? (
            <div className="slot-picker-days" role="tablist" aria-label="Interview days">
              {groups.map(([day, list]) => (
                <button
                  key={day}
                  type="button"
                  role="tab"
                  aria-selected={currentGroup?.[0] === day}
                  className={'slot-picker-day' + (currentGroup?.[0] === day ? ' is-active' : '')}
                  onClick={() => setActiveDay(day)}
                >
                  <span>{day}</span>
                  <small>{list.filter(item => item.own || item.seatsLeft > 0).length}</small>
                </button>
              ))}
            </div>
          ) : (
            <div className="slot-picker-day-head">
              <span>{currentGroup?.[0]}</span>
              <small>{`${currentGroup?.[1].length || 0} time${currentGroup?.[1].length === 1 ? '' : 's'}`}</small>
            </div>
          )}
          <div className="slot-picker-grid" role="listbox" aria-label="Interview time choices">
            {(currentGroup?.[1] || []).map(item => {
              const disabled = !item.own && item.seatsLeft <= 0;
              const active = selectedId === item.id;
              const badge = item.own ? 'Your time' : disabled ? 'Full' : `${item.seatsLeft} left`;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={disabled}
                  className={'slot-picker-pill' + (active ? ' is-selected' : '') + (disabled ? ' is-full' : '')}
                  onClick={() => pick(item)}
                >
                  <strong className="slot-picker-time">{item.time}</strong>
                  <span className="slot-picker-meta">
                    {item.location ? <span className="slot-picker-loc">{item.location}</span> : null}
                    <span className={'slot-picker-seats' + (disabled ? ' is-full' : '')}>{badge}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export async function loadApplicationSlots(clubId, currentId = '', currentLabel = '') {
  const group = document.getElementById('applicationSlotGroup');
  const select = document.getElementById('applicationSlot');
  const picker = document.getElementById('applicationSlotPicker');
  const hint = document.getElementById('applicationSlotHint');
  if (!group || !select) return;
  group.hidden = true;
  select.required = false;
  select.classList.remove('has-slot-picker');
  window.mountApplicationSlots(select, []);
  if (picker) window.mountApplicationSlotPicker?.(picker, [], '', '', select);
  let slots = [];
  try {
    const response = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/interview-slots`, { cache: 'no-store' });
    if (response.ok) slots = (await response.json()).slots || [];
  } catch {
    /* The application still works; the club arranges interviews directly. */
  }
  if (state.selectedClub?.id !== clubId) return;
  window.mountApplicationSlots(select, slots, currentId, currentLabel);
  if (select.options.length <= 1) return;
  group.hidden = false;
  select.required = true;
  select.value = currentId || '';
  if (picker && window.mountApplicationSlotPicker) {
    window.mountApplicationSlotPicker(picker, slots, currentId, currentLabel, select, clubId);
    select.classList.add('has-slot-picker');
  }
  if (hint) hint.textContent = slots.every(slot => slot.seatsLeft <= 0) && !currentId ? 'All interview times are full.' : 'Choose a time';
}
