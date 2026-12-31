import type { NavigationState, PartialState } from '@react-navigation/native';
import { Platform } from 'react-native';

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
  const sync = () => {
    const to = depth();
    for (let n = at() + 1; n <= to; n++) window.history.pushState({ page: n }, '');
    if (at() > to) window.history.go(to - at());
  };
  const onBack = () => {
    // An open sheet closes first, and the page stays.
    if (at() < depth() && document.querySelector('[aria-modal="true"]')) { document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' })); sync(); return; }
    for (let n = depth() - at(); n > 0 && nav.canGoBack(); n--) nav.goBack();
  };
  sync();
  const off = nav.addListener('state', sync);
  window.addEventListener('popstate', onBack);
  return () => { off(); window.removeEventListener('popstate', onBack); };
}
