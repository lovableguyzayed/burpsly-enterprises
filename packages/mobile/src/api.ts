import AsyncStorage from '@react-native-async-storage/async-storage';
import { File as PhoneFile } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { language } from './i18n';
import { createStore } from './store';

const web = Platform.OS === 'web';
const secure = web
  ? { get: (k: string) => AsyncStorage.getItem(k), set: (k: string, v: string) => AsyncStorage.setItem(k, v), del: (k: string) => AsyncStorage.removeItem(k) }
  : { get: (k: string) => SecureStore.getItemAsync(k), set: (k: string, v: string) => SecureStore.setItemAsync(k, v), del: (k: string) => SecureStore.deleteItemAsync(k) };

export type User = { id: number; role: string; name: string; phone: string | null; email: string | null; photo: string | null; language: 'en' | 'hi'; notify: { orders: boolean; offers: boolean }; points: number; referred: boolean };
export type Session = { ready: boolean; token: string | null; user: User | null; server: string };
export const session = createStore<Session>({ ready: false, token: null, user: null, server: '' });
export const online = createStore(true);
export const appId = { role: 'customer' as 'customer' | 'owner' | 'rider', name: 'customer', prefix: 'burpsly' };

const BAKED = (process.env.EXPO_PUBLIC_API_URL || (web ? window.location.origin : '')).replace(/\/$/, '');
export const serverIsFixed = Boolean(BAKED);

export class ApiError extends Error {
  status: number; code?: string;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}

export async function api<T = any>(method: string, path: string, body?: unknown, server = session.get().server): Promise<T> {
  const { token } = session.get();
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  let res: Response;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 75_000); // a sleeping free server needs about a minute to wake up
  try {
    res = await fetch(`${server}/api${path}`, { method, signal: stop.signal, headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: form ? (body as FormData) : body === undefined ? undefined : JSON.stringify(body) });
  } catch (e: any) {
    if (stop.signal.aborted) throw new ApiError(0, 'The server is taking too long. Please try again.', 'SLOW');
    // No connection is a TypeError in a browser and "fetch failed" on a phone. Any other fault must not be called "no internet".
    if (!(e instanceof TypeError) && !String(e?.message).startsWith('fetch failed')) throw e;
    online.set(false); throw new ApiError(0, 'No internet connection. Please check and try again.', 'OFFLINE'); } finally { clearTimeout(timer); }
  if (!online.get()) online.set(true);
  const data = await res.json().catch(() => undefined);
  if (!res.ok) {
    if (res.status === 401 && token && session.get().token === token) await signOut(false);
    throw new ApiError(res.status, data?.error || 'Something went wrong. Please try again.', data?.code);
  }
  if (data === undefined) throw new ApiError(502, 'The server sent an unexpected answer.');
  return data as T;
}
export const get = <T = any>(path: string) => api<T>('GET', path);
export const post = <T = any>(path: string, body: unknown = {}) => api<T>('POST', path, body);
export const put = <T = any>(path: string, body: unknown = {}) => api<T>('PUT', path, body);
export const patch = <T = any>(path: string, body: unknown = {}) => api<T>('PATCH', path, body);
export const del = <T = any>(path: string) => api<T>('DELETE', path);

export const fileUrl = (p?: string | null) => (!p ? null : p.startsWith('http') || p.startsWith('data:') ? p : session.get().server + p);

/** Changes when people sign in or out, so saved answers of one account are never shown to another. */
const key = (k: string) => `${appId.prefix}.${k}`;
const caches = new Map<string, unknown>();
export const cache = { get: <T>(k: string) => caches.get(k) as T | undefined, set: (k: string, v: unknown) => { caches.set(k, v); }, clear: () => caches.clear() };

/** A choice that is still there after the app was closed. */
export const remember = { get: (k: string) => AsyncStorage.getItem(key(k)), set: (k: string, v: string) => AsyncStorage.setItem(key(k), v) };

export async function saveSession(token: string, user: User) {
  cache.clear();
  await secure.set(key('token'), token);
  await AsyncStorage.setItem(key('user'), JSON.stringify(user));
  session.set((s) => ({ ...s, token, user: { ...user, language: language.get() } }));
  if (user.language !== language.get()) patch('/me/preferences', { language: language.get() }).catch(() => {}); // after the line above: it needs the new token
}
export async function updateUser(user: User) {
  session.set((s) => ({ ...s, user }));
  await AsyncStorage.setItem(key('user'), JSON.stringify(user));
}
export async function signOut(tell = true) {
  const { token } = session.get();
  if (tell && token) await post('/auth/logout').catch(() => {});
  cache.clear();
  await secure.del(key('token'));
  await AsyncStorage.removeItem(key('user'));
  session.set((s) => ({ ...s, token: null, user: null }));
}
export async function setServer(url: string) {
  const clean = (/^https?:\/\//.test(url) ? url : `http://${url}`).trim().replace(/\/+$/, '');
  await api('GET', '/config', undefined, clean);
  await AsyncStorage.setItem(key('server'), clean);
  session.set((s) => ({ ...s, server: clean }));
}
export async function setLanguage(l: 'en' | 'hi') {
  language.set(l);
  await AsyncStorage.setItem(key('lang'), l);
  const { user, token } = session.get();
  if (user && token) { session.set((s) => ({ ...s, user: { ...user, language: l } })); await patch('/me/preferences', { language: l }).catch(() => {}); }
}
export async function start() {
  appId.prefix = `burpsly.${appId.name}`;
  const [lang, server, user] = await Promise.all(['lang', 'server', 'user'].map((k) => AsyncStorage.getItem(key(k))));
  if (lang === 'hi') language.set('hi');
  const token = await secure.get(key('token')).catch(() => null);
  session.set({ ready: true, server: BAKED || server || '', token: user ? token : null, user: user && token ? JSON.parse(user) : null });
}

/** A browser gives the original file. Made smaller it uploads quickly and stays under the limit, and it no longer says where it was taken. */
async function smaller(file: Blob): Promise<Blob> {
  try {
    const photo = await createImageBitmap(file), scale = Math.min(1, 1600 / Math.max(photo.width, photo.height)), c = document.createElement('canvas');
    c.width = Math.round(photo.width * scale); c.height = Math.round(photo.height * scale);
    c.getContext('2d')!.drawImage(photo, 0, 0, c.width, c.height);
    return (await new Promise<Blob | null>((done) => c.toBlob(done, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.8))) ?? file;
  } catch { return file; } // not a photo: the server says so
}
/** Sends a chosen photo and returns its address on the server. */
export async function upload(photo: { uri: string; file?: Blob }, path = '/uploads') {
  const form = new FormData();
  // In a browser the file itself is sent. Reading it back from its blob: address is not allowed by the server's own security rules.
  if (photo.file) form.append('file', await smaller(photo.file), 'photo');
  else {
    // On a phone fetch needs a real file. It refuses a part like { uri, name, type }, so no photo ever left the phone.
    const file = new PhoneFile(photo.uri);
    if (!file.exists) throw new ApiError(0, 'This photo could not be opened. Please choose another one.');
    form.append('file', file as Blob);
  }
  return (await api('POST', path, form)).url as string;
}
