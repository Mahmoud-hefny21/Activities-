// A tiny module-level store: old scripts call an update function, React components re-render.
// Shared by the home page islands.
import { useSyncExternalStore } from 'react';

export function createStore(initial) {
  let snapshot = initial;
  const listeners = new Set();
  const get = () => snapshot;
  const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  // notify lets a caller wrap the re-render (the calendar uses flushSync).
  const set = (next, notify = run => run()) => {
    snapshot = next;
    notify(() => listeners.forEach(listener => listener()));
  };
  return { get, set, subscribe };
}

export function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
