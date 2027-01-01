import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import { askStore, confirm } from './hooks';

const EVERY = 15 * 60_000;
let last = 0, busy = false, ready = false;

/** Gets a newer version of the app from the server. It starts at the next opening, or now if the person agrees. */
async function look() {
  if (busy || ready || Date.now() - last < EVERY) return;
  busy = true;
  try {
    await api('GET', '/config'); // a sleeping server needs longer to wake up than the update check waits
    last = Date.now();
    if (!(await Updates.checkForUpdateAsync()).isAvailable || !(await Updates.fetchUpdateAsync()).isNew) return;
    ready = true;
    while (askStore.get().ask) await new Promise((done) => setTimeout(done, 2000)); // never replace a question that is open
    if (await confirm({ title: 'New version is ready', body: 'Restart the app to use it. If you choose Later, it starts the next time you open the app.', ok: 'Restart now', cancel: 'Later' })) await Updates.reloadAsync();
  } catch { /* offline or no update: try again later */ } finally { busy = false; }
}

/** When this version of the app was made: the installed APK or the last update over the air. */
export const versionTime = Platform.OS === 'web' ? null : Updates.createdAt;

export function useAppUpdates() {
  useEffect(() => {
    if (Platform.OS === 'web' || !Updates.isEnabled) return;
    look();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    return () => sub.remove();
  }, []);
}
