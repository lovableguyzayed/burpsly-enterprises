import { useSyncExternalStore } from 'react';

/** A tiny shared value that screens can listen to. */
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const get = () => value;
  return {
    get,
    set: (next: T | ((v: T) => T)) => { value = typeof next === 'function' ? (next as (v: T) => T)(value) : next; listeners.forEach((l) => l()); },
    use: () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, get, get),
  };
}
