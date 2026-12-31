import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, Share, Vibration } from 'react-native';
import { appId, post, saveSession, session, upload } from './api';
import { toast } from './hooks';
import { t } from './i18n';

const web = Platform.OS === 'web';
/** Browsers only allow a new page right after a tap. So in a browser it opens empty at once, and gets its address when the server has answered. */
export async function openLater(address: () => Promise<string>) {
  if (!web) return openUrl(await address());
  const page = window.open('', '_blank');
  if (!page) throw new Error('Your browser blocked the new page. Please allow pop-ups and try again.');
  try { page.opener = null; page.location.href = await address(); } catch (e) { page.close(); throw e; }
}
export async function openUrl(url: string) {
  try {
    if (!web) await Linking.openURL(url);
    else if (/^https?:/.test(url)) await openLater(async () => url);
    else window.location.href = url; // a phone number or mail address: another program opens, this page stays
  } catch (e: any) { toast(web ? e.message : 'This could not be opened on your phone', 'error'); }
}
export const call = (phone?: string | null) => (phone ? openUrl(`tel:+91${phone}`) : toast('The phone number is not available', 'error'));
/** Opens Google Maps with directions. */
export const navigateTo = (p: { lat: number; lng: number }) => openUrl(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`);
export const showOnMap = (p: { lat: number; lng: number }) => openUrl(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`);
let audio: AudioContext | null = null;
/** Calls for attention: vibration on a phone, two short tones in a browser. A browser stays silent until the page was touched once. */
export function ring() {
  if (!web) return Vibration.vibrate([0, 500, 200, 500]);
  try {
    if ((navigator as any).userActivation?.hasBeenActive) (navigator as any).vibrate?.([500, 200, 500]);
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const now = audio.currentTime;
    for (const [at, hz] of [[0, 880], [0.25, 1175]] as const) {
      const tone = audio.createOscillator(), level = audio.createGain();
      tone.frequency.value = hz;
      level.gain.setValueAtTime(0.25, now + at); level.gain.exponentialRampToValueAtTime(0.001, now + at + 0.22);
      tone.connect(level).connect(audio.destination);
      tone.start(now + at); tone.stop(now + at + 0.23);
    }
  } catch { /* no sound on this device */ }
}
export async function copy(text: string, message = 'Copied') { await Clipboard.setStringAsync(text); toast(message); }
export async function share(message: string) {
  try {
    if (web && !(navigator as any).share) return void (await copy(message, 'Copied. You can paste it in any app.'));
    await Share.share({ message });
  } catch (e: any) { if (e?.name !== 'AbortError') toast('Sharing is not possible right now', 'error'); }
}
/** Lets the person choose a photo and sends it. Returns null when cancelled. */
export async function choosePhoto(aspect: [number, number] = [1, 1], camera = false, path?: string): Promise<string | null> {
  if (camera && !web) { const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) throw new Error('Please allow the camera in your phone settings'); }
  const opt: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.7 };
  const r = await (camera && !web ? ImagePicker.launchCameraAsync(opt) : ImagePicker.launchImageLibraryAsync(opt));
  if (r.canceled) return null;
  return upload(r.assets[0], path);
}
/** exact: uses GPS for a moving rider, and falls back to the quicker way when GPS finds nothing in 8 seconds. */
export async function whereAmI(ask = true, exact = false): Promise<{ lat: number; lng: number }> {
  const p = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (!p.granted) throw new Error('Please allow location in your phone settings');
  // Without maximumAge a browser keeps returning the first place it found.
  const at = (accuracy: Location.LocationAccuracy) => Location.getCurrentPositionAsync({ accuracy, ...(web ? { maximumAge: 5000 } : {}) });
  try {
    const gps = exact ? await Promise.race([at(Location.Accuracy.High).catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 8000))]) : null;
    const l = gps ?? await at(Location.Accuracy.Balanced);
    return { lat: l.coords.latitude, lng: l.coords.longitude };
  } catch { throw new Error('Your location could not be found. Please switch on GPS.'); }
}
/** Street, city and PIN code for a point, when the phone can look it up. */
export async function addressOf(p: { lat: number; lng: number }) {
  if (web) return null;
  try { const a = (await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng }))[0]; return a ? { line: [a.name, a.street, a.district].filter((s, i, l) => s && l.indexOf(s) === i).join(', '), city: a.city ?? a.subregion ?? '', state: a.region ?? '', pincode: a.postalCode ?? '' } : null; } catch { return null; }
}

// ---------- Google sign-in ----------
const KEY = 'burpsly.google';
async function finish(code: string, verifier: string) {
  const r = await post('/auth/google/finish', { code, verifier });
  await saveSession(r.token, r.user);
  return r.isNew as boolean;
}
export async function googleSignIn(): Promise<boolean | null> {
  const verifier = Array.from(await Crypto.getRandomBytesAsync(32), (b) => b.toString(16).padStart(2, '0')).join('');
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  const back = web ? window.location.origin + window.location.pathname : `burpsly-${appId.name}://auth`;
  const url = `${session.get().server}/api/auth/google/start?${new URLSearchParams({ app: appId.role, challenge, back })}`;
  // Ask first, so a missing setup shows a message here and not a blank browser page.
  const ready = await fetch(`${session.get().server}/api/config`).then((r) => r.json()).catch(() => { throw new Error('No internet connection. Please check and try again.'); });
  if (!ready.google) throw new Error('Google sign-in is not set up yet. Please use your mobile number.');
  if (web) { sessionStorage.setItem(KEY, verifier); window.location.href = url; return null; }
  const r = await WebBrowser.openAuthSessionAsync(url, back);
  if (r.type !== 'success') return null;
  const q = new URL(r.url).searchParams;
  if (!q.get('code')) throw new Error(q.get('error') || 'Google sign-in failed');
  return finish(q.get('code')!, verifier);
}
/** On the web Google returns to the start page with a code in the address. */
export async function finishGoogleOnWeb() {
  if (!web) return;
  const q = new URLSearchParams(window.location.search), verifier = sessionStorage.getItem(KEY);
  if (!verifier || !(q.get('code') || q.get('error'))) return;
  sessionStorage.removeItem(KEY);
  window.history.replaceState(null, '', window.location.pathname);
  try { if (q.get('error')) throw new Error(q.get('error')!); await finish(q.get('code')!, verifier); } catch (e: any) { toast(t(e.message), 'error'); }
}
