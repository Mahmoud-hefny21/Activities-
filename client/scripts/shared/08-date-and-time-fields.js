// Easy date & time pickers: tap anywhere on a date/time input to open the native picker,
// plus compact 1-tap quick-select chips below form date/time inputs (works with React and classic forms).
(() => {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;

  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const setNativeValue = (input, val) => {
    if (valueSetter) valueSetter.call(input, val);
    else input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const pad2 = n => String(n).padStart(2, '0');
  const isoDateOffset = days => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };

  const DATE_PRESETS = [
    { label: 'Today', value: () => isoDateOffset(0) },
    { label: 'Tomorrow', value: () => isoDateOffset(1) },
    { label: '+1 week', value: () => isoDateOffset(7) }
  ];
  const TIME_PRESETS = [
    { label: '10:00 AM', value: () => '10:00' },
    { label: '12:00 PM', value: () => '12:00' },
    { label: '2:00 PM', value: () => '14:00' },
    { label: '4:00 PM', value: () => '16:00' },
    { label: '6:00 PM', value: () => '18:00' }
  ];
  const formatLocalDateTime = d =>
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const DATETIME_PRESETS = [
    {
      label: 'In 1 hour',
      value: () => {
        const d = new Date(Date.now() + 3600000);
        d.setSeconds(0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'Tomorrow 10 AM',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(10, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'Tomorrow 2 PM',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(14, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'In 3 days',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 3);
        d.setHours(10, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    }
  ];
  const isDateTimeType = type => type === 'date' || type === 'time' || type === 'datetime-local';

  // Close any open native date / time picker when clicking outside the input,
  // and open it only when clicking directly on the input (not its enclosing <label> or preset chips).
  document.addEventListener(
    'pointerdown',
    event => {
      const active = document.activeElement;
      if (!(active instanceof HTMLInputElement)) return;
      if (!isDateTimeType(active.type)) return;
      if (event.target === active) return;
      active.blur();
    },
    true
  );

  document.addEventListener('click', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (!isDateTimeType(input.type)) return;
    if (input.disabled || input.readOnly) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
      } catch {
        /* Safari / unfocused fallback */
      }
    }
  });

  const bars = new WeakMap();
  const isEligible = input => {
    if (!(input instanceof HTMLInputElement)) return false;
    if (!isDateTimeType(input.type)) return false;
    if (input.closest('.report-filters')) return false; // reports look back: no "Tomorrow" there
    if (input.disabled || input.readOnly || input.hidden) return false;
    if (input.dataset.noPresets === 'true' || input.dataset.noPresets === '1') return false;
    if (input.closest('table, td, th, .filter-bar, .table-toolbar, .search-bar, .inline-filters')) return false;
    return true;
  };

  const syncBar = (input, bar) => {
    const current = input.value || '';
    const min = input.min || '';
    const max = input.max || '';
    bar.querySelectorAll('button[data-dt-preset]').forEach(btn => {
      const targetVal = btn.dataset.dtValue || '';
      const outOfRange = Boolean(targetVal && ((min && targetVal < min) || (max && targetVal > max)));
      btn.hidden = outOfRange;
      const active = Boolean(targetVal && current === targetVal);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const clearBtn = bar.querySelector('button[data-dt-clear]');
    if (clearBtn) clearBtn.hidden = !current || input.required;
  };

  const attach = input => {
    if (!isEligible(input)) return;
    const existing = bars.get(input);
    if (existing && existing.isConnected) {
      syncBar(input, existing);
      return;
    }
    const bar = document.createElement('div');
    bar.className = 'miu-dt-presets';
    bar.setAttribute('role', 'group');
    bar.setAttribute(
      'aria-label',
      input.type === 'date' ? 'Quick date choices' : input.type === 'datetime-local' ? 'Quick date and time choices' : 'Quick time choices'
    );
    const presets = input.type === 'date' ? DATE_PRESETS : input.type === 'datetime-local' ? DATETIME_PRESETS : TIME_PRESETS;
    presets.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'miu-dt-chip';
      btn.dataset.dtPreset = '1';
      btn.dataset.dtValue = item.value();
      btn.textContent = item.label;
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const val = item.value();
        btn.dataset.dtValue = val;
        setNativeValue(input, val);
        syncBar(input, bar);
        input.blur();
      });
      bar.append(btn);
    });
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'miu-dt-chip is-clear';
    clearBtn.dataset.dtClear = '1';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setNativeValue(input, '');
      syncBar(input, bar);
      input.blur();
    });
    bar.append(clearBtn);

    bar._miuInput = input;
    bars.set(input, bar);
    (input.closest('.date-time-picker, .entry-permit-picker') || input).after(bar);
    input.addEventListener('input', () => syncBar(input, bar));
    input.addEventListener('change', () => syncBar(input, bar));
    syncBar(input, bar);
  };

  const scan = () => {
    document.querySelectorAll('.miu-dt-presets').forEach(bar => {
      const linked = bar._miuInput;
      if (!linked || !linked.isConnected || !isEligible(linked)) bar.remove();
    });
    document.querySelectorAll('input[type="date"], input[type="time"], input[type="datetime-local"]').forEach(attach);
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  };

  const start = () => {
    if (typeof MutationObserver === 'function') {
      new MutationObserver(records => {
        if (
          records.some(r => [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1 && !n.classList?.contains('miu-dt-presets')))
        ) {
          schedule();
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    scan();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
