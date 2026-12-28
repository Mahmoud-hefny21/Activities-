// Global custom MIU dropdown enhancer: turns native <select> controls across all pages into
// MIU-styled card dropdowns without moving the <select> out of React's DOM tree.
(function initMiuCustomSelects() {
  if (typeof document === 'undefined' || typeof HTMLSelectElement === 'undefined') return;
  const selectProtoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const enhanced = new WeakMap();
  let openState = null;

  const isEligible = select => {
    if (!(select instanceof HTMLSelectElement)) return false;
    if (select.multiple || Number(select.getAttribute('size')) > 1) return false;
    if (select.id === 'applicationSlot' || select.classList.contains('has-slot-picker')) return false;
    if (select.dataset.nativeSelect === 'true' || select.dataset.nativeSelect === '1') return false;
    if (select.hidden || select.classList.contains('hidden')) return false;
    return true;
  };

  const closeOpen = () => {
    if (!openState) return;
    const { ui, trigger, menu } = openState;
    ui.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    menu.remove();
    openState = null;
  };

  const syncSelect = select => {
    const state = enhanced.get(select);
    if (!state) return;
    const { ui, trigger, text } = state;
    const chosen = select.selectedOptions?.[0] || select.options?.[select.selectedIndex] || select.options?.[0];
    const label = chosen ? (chosen.textContent || '').trim() : 'Choose an option';
    const hasVal = Boolean(chosen && chosen.value !== '');
    text.textContent = label || 'Choose an option';
    trigger.classList.toggle('has-value', hasVal);
    trigger.disabled = Boolean(select.disabled);
    ui.hidden = Boolean(select.hidden || select.classList.contains('hidden'));
  };

  const positionMenu = (trigger, menu) => {
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 190), vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    menu.style.width = `${Math.round(width)}px`;
    // Down whenever the list fits there; up only when it does not and there is more room above.
    const needed = Math.min(264, menu.scrollHeight + 8);
    const flipUp = spaceBelow < needed && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(264, flipUp ? spaceAbove - 6 : spaceBelow - 6));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.maxHeight = `${Math.round(maxHeight)}px`;
    if (flipUp) {
      menu.style.top = 'auto';
      menu.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    }
  };

  const openMenu = select => {
    const state = enhanced.get(select);
    if (!state || select.disabled) return;
    if (openState?.select === select) {
      closeOpen();
      return;
    }
    closeOpen();
    const { ui, trigger } = state;
    const menu = document.createElement('div');
    menu.className = 'miu-select-menu';
    menu.setAttribute('role', 'listbox');
    const currentValue = select.value;
    const options = [...select.options];
    options.forEach(opt => {
      if (opt.hidden) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'miu-select-option';
      btn.setAttribute('role', 'option');
      const selected = opt.value === currentValue && opt.index === select.selectedIndex;
      if (selected) btn.classList.add('is-selected');
      if (opt.value === '') btn.classList.add('is-placeholder');
      btn.setAttribute('aria-selected', String(selected));
      btn.disabled = Boolean(opt.disabled);
      const span = document.createElement('span');
      span.textContent = (opt.textContent || '').trim();
      btn.append(span);
      if (selected) {
        const check = document.createElement('span');
        check.className = 'miu-select-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        btn.append(check);
      }
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (opt.disabled) return;
        const changed = select.selectedIndex !== opt.index || select.value !== opt.value;
        if (selectProtoDesc?.set) selectProtoDesc.set.call(select, opt.value);
        else select.value = opt.value;
        select.selectedIndex = opt.index;
        syncSelect(select);
        closeOpen();
        if (changed) {
          select.dispatchEvent(new Event('input', { bubbles: true }));
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      menu.append(btn);
    });
    const host = select.closest('dialog[open]') || document.body;
    host.append(menu);
    positionMenu(trigger, menu);
    ui.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    openState = { select, ui, trigger, menu };
    const activeEl = menu.querySelector('.miu-select-option.is-selected');
    // Scrolling a parent dialog would trigger the outside-scroll dismissal below.
    if (activeEl) {
      const bottom = activeEl.offsetTop + activeEl.offsetHeight;
      if (bottom > menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
    }
  };

  const attach = select => {
    if (!isEligible(select)) {
      const prev = enhanced.get(select);
      if (prev) {
        if (openState?.select === select) closeOpen();
        prev.ui.remove();
        prev.observer.disconnect();
        select.classList.remove('miu-select-native');
        enhanced.delete(select);
      }
      return;
    }
    if (enhanced.has(select)) {
      const prev = enhanced.get(select);
      if (prev.ui.isConnected) {
        syncSelect(select);
        return;
      }
      prev.observer.disconnect();
      enhanced.delete(select);
    }
    const ui = document.createElement('div');
    ui.className = 'miu-select-ui';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'miu-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const text = document.createElement('span');
    text.className = 'miu-select-trigger-text';
    const caret = document.createElement('span');
    caret.className = 'miu-select-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    trigger.append(text, caret);
    trigger.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openMenu(select);
    });
    ui.append(trigger);
    ui._miuSelect = select;
    select.classList.add('miu-select-native');
    select.tabIndex = -1;
    select.after(ui);

    const observer = new MutationObserver(() => syncSelect(select));
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'class', 'selected']
    });
    select.addEventListener('change', () => syncSelect(select));
    select.addEventListener('input', () => syncSelect(select));
    enhanced.set(select, { ui, trigger, text, observer });
    syncSelect(select);
  };

  // Keep trigger synced whenever JS sets select.value programmatically.
  if (selectProtoDesc?.set && selectProtoDesc.configurable) {
    Object.defineProperty(HTMLSelectElement.prototype, 'value', {
      configurable: true,
      enumerable: selectProtoDesc.enumerable,
      get: selectProtoDesc.get,
      set(val) {
        selectProtoDesc.set.call(this, val);
        if (enhanced.has(this)) syncSelect(this);
      }
    });
  }

  document.addEventListener(
    'click',
    event => {
      const label = event.target?.closest?.('label');
      if (!label || event.target.closest('.miu-select-ui, .miu-select-menu, .slot-picker-dropdown')) return;
      const ctrl = label.control;
      if (!(ctrl instanceof HTMLSelectElement)) return;
      if (enhanced.has(ctrl)) {
        event.preventDefault();
        openMenu(ctrl);
      } else if (ctrl.classList.contains('has-slot-picker')) {
        event.preventDefault();
        document.querySelector('#applicationSlotPicker .slot-picker-trigger')?.click();
      }
    },
    true
  );

  document.addEventListener(
    'pointerdown',
    event => {
      if (!openState) return;
      if (openState.menu.contains(event.target) || openState.ui.contains(event.target)) return;
      closeOpen();
    },
    true
  );
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openState) closeOpen();
  });
  window.addEventListener(
    'resize',
    () => {
      if (openState) positionMenu(openState.trigger, openState.menu);
    },
    { passive: true }
  );
  window.addEventListener(
    'scroll',
    event => {
      if (!openState) return;
      if (openState.menu.contains(event.target)) return;
      closeOpen();
    },
    { capture: true, passive: true }
  );

  const scan = () => {
    document.querySelectorAll('.miu-select-ui').forEach(ui => {
      const linked = ui._miuSelect;
      if (!linked || !linked.isConnected) {
        if (openState?.ui === ui) closeOpen();
        ui.remove();
      }
    });
    document.querySelectorAll('select').forEach(attach);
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
          records.some(r =>
            [...r.addedNodes, ...r.removedNodes].some(
              n => n.nodeType === 1 && !n.classList?.contains('miu-select-ui') && !n.classList?.contains('miu-select-menu')
            )
          )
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
