import { useSyncExternalStore } from 'react';

/**
 * Tiny persisted store for demo workflow state (drafts, feedback). Data stays in this browser's localStorage.
 * It is not a backend and nothing leaves the browser.
 */
export interface LocalStore<T> {
  get(): T;
  set(update: (prev: T) => T): void;
  reset(): void;
  subscribe(listener: () => void): () => void;
}

export function createLocalStore<T>(key: string, initial: T, isValid: (v: unknown) => v is T): LocalStore<T> {
  const listeners = new Set<() => void>();
  const load = (): T => {
    try {
      const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValid(parsed)) return parsed;
      }
    } catch { /* unreadable storage: fall back to the empty state */ }
    return initial;
  };
  let state = load();
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* storage full or blocked: keep in memory */ } };
  return {
    get: () => state,
    set(update) { state = update(state); persist(); listeners.forEach(l => l()); },
    reset() { state = initial; persist(); listeners.forEach(l => l()); },
    subscribe(l) { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

export function useLocalStore<T>(store: LocalStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
