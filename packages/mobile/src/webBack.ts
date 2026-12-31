import type { NavigationState, PartialState } from '@react-navigation/native';
import { Platform } from 'react-native';

/** Pages with an own address, so that a link from outside can open them. Google Play asks for one where an account can be deleted. */
const PAGES: Record<string, string> = { 'delete-account': 'DeleteAccount' };
const address = () => { const [, base, last] = Platform.OS === 'web' ? window.location.pathname.match(/^(.*\/)([^/]+)\/?$/) ?? [] : []; return { base, page: PAGES[last ?? ''] }; };
const GOAL = 'burpsly.goal';
/** Somebody who opened such a page may have to sign in first. The browser remembers it until then, because the Google sign-in leaves the app for a moment. */
export const goal = {
  set: (page: string) => { if (Platform.OS === 'web') sessionStorage.setItem(GOAL, page); },
  take: () => { if (Platform.OS !== 'web') return null; const page = sessionStorage.getItem(GOAL); sessionStorage.removeItem(GOAL); return page; },
};
/** The page to open first, above the start page. */
export const firstPage = (signedIn: boolean) => address().page ?? (signedIn ? goal.take() : null);

type State = NavigationState | PartialState<NavigationState> | undefined;
/** How many times "Back" works from here: pages above the first one, plus one for a tab that is not the first. */
export const depthOf = (s: State): number => (s ? (s.index ?? 0) + s.routes.reduce((n, r) => n + (r.state?.index ? 1 : 0), 0) : 0);

/**
 * Web only. The browser's Back button (and the back swipe on a phone) goes to the page before, as in the installed app.
 * Every page of the app gets one entry in the browser history. The entry number is compared with the open page,
 * so both always find each other again, also after a reload.
 */
export function followBrowserBack(nav: { getRootState: () => NavigationState | undefined; canGoBack: () => boolean; goBack: () => void; addListener: (event: 'state', f: () => void) => () => void }) {
  if (Platform.OS !== 'web') return () => {};
  const at = () => Number(window.history.state?.page) || 0, depth = () => depthOf(nav.getRootState());
  let going: ReturnType<typeof setTimeout> | undefined;
  const arrived = () => { clearTimeout(going); going = undefined; sync(); };
  const sync = () => {
    if (going) return;
    const to = depth();
    for (let n = at() + 1; n <= to; n++) window.history.pushState({ page: n }, '');
    if (at() <= to) return;
    // The browser goes back a moment later and then reports "popstate". Asking a second time before that would leave the app.
    going = setTimeout(arrived, 1000);
    window.history.go(to - at());
  };
  const onBack = () => {
    if (going) return arrived();
    // An open sheet closes first, and the page stays.
    if (at() < depth() && document.querySelector('[aria-modal="true"]')) { document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' })); sync(); return; }
    for (let n = depth() - at(); n > 0 && nav.canGoBack(); n--) nav.goBack();
  };
  // A page with an own address keeps it. The page below gets the address of the app, so loading it again does not open the first one once more.
  const { base, page } = address(), own = window.location.pathname;
  if (page) window.history.replaceState(window.history.state, '', base);
  sync();
  if (page) window.history.replaceState(window.history.state, '', own);
  const off = nav.addListener('state', sync);
  window.addEventListener('popstate', onBack);
  return () => { off(); clearTimeout(going); window.removeEventListener('popstate', onBack); };
}
