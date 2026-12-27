import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { splitCategories } from '../../lib/helpers.js';

const store = createStore(null);

export function updateClubFilters(state, redraw) {
  store.set({
    state,
    redraw,
    revision: (store.get()?.revision ?? 0) + 1,
    categories: [...new Set(state.clubs.flatMap(club => splitCategories(club.category)))]
  });
}

export function ClubFilters() {
  const filters = useStore(store);
  const category = filters?.state.activeCategory;
  const state = filters?.state;
  const redraw = filters?.redraw;
  const container = document.getElementById('categoryChips');
  const search = document.getElementById('clubSearchInput');
  const clear = document.getElementById('clearFiltersBtn');
  const filter = document.getElementById('clubFilterToggleBtn');
  const scroller = container?.closest('.clubs-chips-scroller');

  useLayoutEffect(() => {
    if (!state) return;
    const onInput = () => {
      state.searchQuery = search.value.toLowerCase().trim();
      redraw();
    };
    const toggle = () => {
      state.activeCategory = state.activeCategory === '__recruiting__' ? 'All' : '__recruiting__';
      redraw();
    };
    const reset = () => {
      state.searchQuery = '';
      state.activeCategory = 'All';
      if (search) search.value = '';
      redraw();
    };

    for (const control of [search, filter, clear]) {
      if (control) control.dataset.initialized = 'true';
    }
    search?.addEventListener('input', onInput);
    filter?.addEventListener('click', toggle);
    clear?.addEventListener('click', reset);
    return () => {
      search?.removeEventListener('input', onInput);
      filter?.removeEventListener('click', toggle);
      clear?.removeEventListener('click', reset);
    };
  }, [state, redraw, search, filter, clear]);

  const ready = Boolean(state);
  useLayoutEffect(() => {
    if (!ready || !scroller) return;
    scroller.dataset.ready = 'true';
    const prev = scroller.querySelector('.is-prev');
    const next = scroller.querySelector('.is-next');
    const arrows = scroller.querySelectorAll('[data-chips-step]');
    const sync = () => {
      prev.hidden = container.scrollLeft <= 2;
      next.hidden = container.scrollLeft + container.clientWidth >= container.scrollWidth - 2;
    };
    const step = event => {
      container.scrollBy({ left: Number(event.currentTarget.dataset.chipsStep) * container.clientWidth * 0.7, behavior: 'smooth' });
    };
    const wheel = event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || container.scrollWidth <= container.clientWidth) return;
      event.preventDefault();
      container.scrollLeft += event.deltaY;
    };
    arrows.forEach(button => button.addEventListener('click', step));
    container.addEventListener('scroll', sync, { passive: true });
    container.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('resize', sync);
    const frame = requestAnimationFrame(sync);
    return () => {
      cancelAnimationFrame(frame);
      arrows.forEach(button => button.removeEventListener('click', step));
      container.removeEventListener('scroll', sync);
      container.removeEventListener('wheel', wheel);
      window.removeEventListener('resize', sync);
    };
  }, [ready, container, scroller]);

  useLayoutEffect(() => {
    if (!filters || !container) return;
    filter?.classList.toggle('is-active', category !== 'All');
    filter?.setAttribute('aria-pressed', String(category === '__recruiting__'));
    if (!scroller) return;
    const frame = requestAnimationFrame(() => {
      scroller.querySelector('.is-next').hidden = container.scrollLeft + container.clientWidth >= container.scrollWidth - 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [filters, category, container, scroller, filter]);

  if (!filters || !container) return null;
  const chips = [
    { value: 'All', label: 'All clubs' },
    { value: '__recruiting__', label: 'Open' },
    ...filters.categories.map(cat => ({ value: cat, label: cat }))
  ];
  return createPortal(
    chips.map(({ value, label }, index) => {
      const active = category === value;
      return (
        <button
          key={index}
          type="button"
          className={'category-chip' + (active ? ' active' : '')}
          data-cat={String(value)}
          aria-pressed={active}
          onClick={event => {
            state.activeCategory = event.currentTarget.dataset.cat;
            redraw();
          }}
        >
          {String(label)}
        </button>
      );
    }),
    container,
    String(filters.revision)
  );
}
