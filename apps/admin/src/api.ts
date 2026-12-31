import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';

// ---------- small shared stores ----------
export function store<T>(value: T) {
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => { value = v; subs.forEach((f) => f()); },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => value),
  };
}
export type Me = { id: number; name: string; email: string; role: string; sample: boolean; areas: { read: string[]; write: string[] } | null };
export const me = store<Me | null>(null);
export const badges = store<Record<string, number>>({});
export type Toast = { id: number; text: string; bad?: boolean } | null;
export const toastStore = store<Toast>(null);
export function toast(text: string, bad = false) {
  const id = Date.now();
  toastStore.set({ id, text, bad });
  setTimeout(() => { if (toastStore.get()?.id === id) toastStore.set(null); }, bad ? 6000 : 3500);
}
export const can = (area: string, write = false) => { const m = me.get(); return Boolean(m && (!m.areas || m.areas[write ? 'write' : 'read'].includes(area))); };

// ---------- calls ----------
const KEY = 'burpsly.admin.token';
export const session = {
  get: () => localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY),
  save: (t: string, keep: boolean) => { session.clear(); (keep ? localStorage : sessionStorage).setItem(KEY, t); },
  clear: () => { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); },
};
export async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const token = session.get(), form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch('/api' + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: body ? (form ? body : JSON.stringify(body)) : undefined, signal: AbortSignal.timeout(20_000) });
  } catch (e: any) { throw new Error(e?.name === 'TimeoutError' ? 'The server is taking too long. Please try again.' : 'The server cannot be reached. Please check your internet and try again.'); }
  if (!res.ok) {
    const d = await res.json().catch(() => null);
    if (res.status === 401 && token) { session.clear(); me.set(null); disconnect(); }
    throw new Error(d?.error || 'Something went wrong. Please try again.');
  }
  return res;
}
export const api = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => (await request(method, path, body)).json();
export const get = <T = any>(path: string) => api<T>('GET', path);

// ---------- live updates ----------
let socket: Socket | null = null;
const live = new Set<() => void>();
export function connect() {
  disconnect();
  socket = io({ auth: { token: session.get() } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => { timer ??= setTimeout(() => { timer = undefined; live.forEach((f) => f()); }, 400); }; // at most every 400 ms, and never held back by the next event
  for (const e of ['connect', 'activity', 'order', 'notification', 'ticket']) socket.on(e, fire);
}
export function disconnect() { socket?.disconnect(); socket = null; }
export function useLive(f: () => void) { const r = useRef(f); r.current = f; useEffect(() => { const g = () => r.current(); live.add(g); return () => { live.delete(g); }; }, []); }

/** Loads one address and keeps it fresh. Old answers never replace newer ones. */
export function useData<T = any>(path: string | null, liveUpdates = true) {
  const [s, set] = useState<{ path: string | null; data?: T; error?: string }>({ path: null }), turn = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++turn.current;
    try { const data = await get<T>(path); if (n === turn.current) set({ path, data }); } catch (e: any) { if (n === turn.current) set((o) => ({ path, data: o.path === path ? o.data : undefined, error: e.message })); }
  }, [path]);
  useEffect(() => { load(); return () => { turn.current++; }; }, [load]);
  useLive(() => { if (liveUpdates) load(); });
  // While the next page of a list loads, the old one stays on the screen.
  return { data: s.data, error: s.error, stale: s.path !== path, reload: load };
}
/** Runs one action at a time and shows its error. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null), lock = useRef(false);
  const run = async (name: string, f: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true; setBusy(name);
    try { await f(); } catch (e: any) { toast(e.message, true); } finally { lock.current = false; setBusy(null); }
  };
  return { busy, run };
}

// ---------- text ----------
const TZ = 'Asia/Kolkata', part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o });
export const time = (d: any) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(d));
export const date = (d: any) => { const p = Object.fromEntries(part({ day: 'numeric', month: 'short', year: 'numeric' }).formatToParts(new Date(d)).map((x) => [x.type, x.value])); return `${p.day} ${p.month.slice(0, 3)}, ${p.year}`; };
export const dateTime = (d: any) => (d ? `${date(d)}, ${time(d)}` : '–');
export const plain = (s: string) => date(s.slice(0, 10) + 'T12:00:00+05:30');
export const today = () => part({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('/').reverse().join('-');
export const ago = (d: any) => { const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60_000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
export const rs = (p: number) => `${p < 0 ? '-' : ''}₹${new Intl.NumberFormat('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(p) / 100)}`;
export const num = (n: number) => new Intl.NumberFormat('en-IN').format(n);
export const paise = (s: string | number) => Math.round(Number(s || 0) * 100);
export const phone = (p?: string | null) => (p ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : '–');
