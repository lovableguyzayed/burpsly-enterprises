import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { ApiError, cache, get, online, session } from './api';
import { createStore } from './store';

let socket: Socket | null = null;
const listeners = new Map<string, Set<(d: any) => void>>();
export const unread = createStore(0);
/** Opens one live connection for the signed-in user. */
export function useLiveConnection() {
  const { token, server } = session.use();
  useEffect(() => {
    if (!token) return;
    const s = io(server, { auth: { token }, transports: ['websocket', 'polling'] });
    socket = s;
    s.onAny((event, data) => listeners.get(event)?.forEach((f) => f(data)));
    s.on('connect', () => { online.set(true); listeners.get('connect')?.forEach((f) => f(null)); });
    // Without the live connection no order arrives. A small request finds out whether the internet is gone too. Then the bar at the top says so, also on pages that load nothing by themselves.
    // Not in the background: phones cut the network there, and the bar would show up for a moment when the app comes back.
    const look = () => { if (online.get() && AppState.currentState !== 'background') get('/config').catch(() => {}); };
    s.on('connect_error', look);
    s.on('disconnect', (why) => { if (why === 'io server disconnect') get('/auth/me').catch(() => {}); else if (why !== 'io client disconnect') look(); });
    if (Platform.OS === 'web') window.addEventListener('offline', look);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active' && !s.connected) s.connect(); });
    return () => { if (Platform.OS === 'web') window.removeEventListener('offline', look); sub.remove(); s.close(); socket = null; };
  }, [token, server]);
}
export const isLive = () => Boolean(socket?.connected);
export function useLive(events: string | string[], fn: (data: any) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  const list = Array.isArray(events) ? events.join() : events;
  useEffect(() => {
    const call = (d: any) => ref.current(d), names = list.split(',').filter(Boolean);
    for (const n of names) { if (!listeners.has(n)) listeners.set(n, new Set()); listeners.get(n)!.add(call); }
    return () => { for (const n of names) listeners.get(n)!.delete(call); };
  }, [list]);
}

type Options = { live?: string[]; every?: number; skip?: boolean };
/** Loads data for a screen: shows the last answer at once, refreshes on focus, on live events and on a timer. */
export function useData<T = any>(path: string | null, { live = [], every = 0, skip = false }: Options = {}) {
  const [state, set] = useState<{ path: string | null; data?: T; error?: ApiError }>(() => ({ path, data: path ? cache.get<T>(path) : undefined }));
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0);
  const now = useRef(path);
  now.current = path;
  const load = useCallback(async () => {
    if (!path || skip) return;
    const mine = ++turn.current;
    try {
      const data = await get<T>(path);
      cache.set(path, data);
      if (mine === turn.current && now.current === path) set({ path, data });
    } catch (e: any) { if (mine === turn.current && now.current === path) set((s) => ({ path, data: s.path === path ? s.data : cache.get<T>(path), error: e })); }
  }, [path, skip]);
  useFocusEffect(useCallback(() => {
    load();
    if (!every) return;
    const timer = setInterval(load, every);
    return () => clearInterval(timer);
  }, [load, every]));
  useLive(live.length ? [...live, 'connect'] : ['connect'], load);
  const current = state.path === path ? state : { path, data: path ? cache.get<T>(path) : undefined, error: undefined };
  const refresh = useCallback(async () => { setRefreshing(true); await load(); setRefreshing(false); }, [load]);
  const setData = useCallback((data: T) => { turn.current++; if (path) cache.set(path, data); set({ path, data }); }, [path]);
  return { data: current.data, error: current.error, loading: !current.data && !current.error, reload: load, refresh, refreshing, setData };
}

/** Runs an action once at a time and shows its error. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const run = useCallback(async (name: string, fn: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(name);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { lock.current = false; setBusy(null); }
  }, []);
  return { busy, run };
}

/** Seconds left until a moment, updated every second. */
export function useSecondsTo(at: string | number | null | undefined) {
  const left = () => (at ? Math.max(0, Math.ceil((new Date(at).getTime() - Date.now()) / 1000)) : 0);
  const [n, set] = useState(left);
  useEffect(() => { set(left()); if (!at) return; const id = setInterval(() => set(left()), 1000); return () => clearInterval(id); }, [at]);
  return n;
}
export function useDebounced<T>(value: T, ms = 350) {
  const [v, set] = useState(value);
  useEffect(() => { const id = setTimeout(() => set(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export type Toast = { id: number; text: string; kind: 'ok' | 'error' } | null;
export const toastStore = createStore<Toast>(null);
let n = 0;
export function toast(text: string, kind: 'ok' | 'error' = 'ok') {
  const id = ++n;
  toastStore.set({ id, text, kind });
  setTimeout(() => { if (toastStore.get()?.id === id) toastStore.set(null); }, 3500);
}
export type Ask = { title: string; body?: string; ok?: string; cancel?: string; danger?: boolean; reasons?: string[]; note?: string } | null;
/** n counts the questions, so that each one opens above everything that is open already. */
export const askStore = createStore<{ ask: Ask; n: number; done?: (v: any) => void }>({ ask: null, n: 0 });
const openAsk = (ask: Ask) => new Promise<any>((done) => { askStore.get().done?.(null); const n = askStore.get().n + 1; askStore.set({ ask, n, done: (v) => { askStore.set({ ask: null, n }); done(v); } }); });
/** Yes or no question. */
export const confirm = (ask: NonNullable<Ask>): Promise<boolean> => openAsk(ask).then(Boolean);
/** Question that needs a reason. Returns the text, or null when closed. */
export const askReason = (ask: NonNullable<Ask> & { reasons: string[] }): Promise<string | null> => openAsk(ask);
export const info = (title: string, body: string) => openAsk({ title, body, ok: 'OK', cancel: '' });
