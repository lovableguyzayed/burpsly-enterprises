import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import Icons from '@expo/vector-icons/MaterialCommunityIcons';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CommonActions, createNavigationContainerRef, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState, type ComponentType } from 'react';
import { Animated, Image, Platform, useWindowDimensions, View, type ImageSourcePropType } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, appId, online, serverIsFixed, session, start, updateUser } from './api';
import { finishGoogleOnWeb } from './device';
import { firstPage, followBrowserBack, goal } from './webBack';
import { useAppUpdates } from './updates';
import { toast, toastStore, unread, useLive, useLiveConnection } from './hooks';
import { language, t } from './i18n';
import { ServerAddress, sharedScreens } from './shared';
import { color, type, x, type Color } from './theme';
import { Icon, Overlays, Tap, Txt } from './ui';

SplashScreen.preventAutoHideAsync().catch(() => {});
const Stack = createNativeStackNavigator();
export const nav = createNavigationContainerRef<any>();
/** Clears the history and opens one page, for example after signing in. Somebody who came for a certain page gets that one. */
export const resetTo = (name: string, params?: object) => {
  if (!nav.isReady()) return;
  const page = name === 'Login' ? null : goal.take();
  nav.dispatch(CommonActions.reset(page && session.get().token ? { index: 1, routes: [{ name: 'Tabs' }, { name: page }] } : { index: 0, routes: [{ name, params }] }));
};
/** Goes back to a page that is already open below, or opens it. A plain navigate() would put a second copy on top each time, and all copies keep loading. */
export const backTo = (name: string, params?: object) => { if (nav.isReady()) nav.navigate(name, params, { pop: true }); };
/** Shows a page of the bottom bar. */
export const openTab = (screen: string, params?: object) => backTo('Tabs', { screen, params });

/** Splash page as drawn: brand green, logo, slogan and progress. */
function Splash({ logo, bg, segments }: { logo: ImageSourcePropType; bg: string; segments: boolean }) {
  const a = useRef(new Animated.Value(0)).current, { width, height } = useWindowDimensions();
  const size = Math.min(width, 430, height * 0.55);
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: 1500, useNativeDriver: false }).start(); }, []);
  const bar = (from: number, to: number, w: number) => <View key={from} style={{ width: w, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' }}><Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: '#fff', width: a.interpolate({ inputRange: [from, to], outputRange: [0, w], extrapolate: 'clamp' }) }} /></View>;
  return <View style={[x.center, { flex: 1, backgroundColor: bg }]}><StatusBar style="light" />
    <Image source={logo} style={{ width: size * 0.66, height: size * 0.84, marginBottom: size * 0.06 }} resizeMode="contain" accessibilityLabel="Burpsly" />
    <View style={[x.abs, x.center, { bottom: '11%', left: 0, right: 0, gap: 22 }]}><Txt v="big" c="white">Local Food Delivered Fast</Txt><View style={[x.row, x.g4]}>{segments ? [0, 1, 2].map((n) => bar(n / 3, (n + 1) / 3, 31)) : bar(0, 1, 98)}</View></View>
  </View>;
}

type Config = {
  id: 'customer' | 'restaurant' | 'rider'; role: 'customer' | 'owner' | 'rider'; logo: ImageSourcePropType; splashBg: string; segments?: boolean;
  screens: Record<string, ComponentType<any>>; /** First page for people who are signed in, and for those who are not. */ home: string; login: string; guest?: boolean;
  onLink: (link: any) => void; Watch?: ComponentType;
};
export let openLink: (link: any) => void = () => {};

function Root({ c }: { c: Config }) {
  const s = session.use(), connected = online.use();
  const inset = useSafeAreaInsets(), offline = type.small.lineHeight + 10; // height of the bar without internet: the page moves down by it, so the bar covers no title
  language.use();
  useLiveConnection();
  useAppUpdates();
  useLive('notification', (n) => { unread.set((v) => v + 1); if (toastStore.get()?.kind !== 'error') toast(n.title); }); // an error stays readable
  // Signing out anywhere (or a session that ended) returns to the login page.
  const had = useRef(s.token);
  useEffect(() => { if (had.current && !s.token) resetTo(c.login); had.current = s.token; }, [s.token]);
  useEffect(() => { if (s.token) api('GET', '/auth/me').then((u) => updateUser(u)).catch(() => {}); }, [s.token]);
  const stopBack = useRef<() => void>(undefined);
  useEffect(() => () => stopBack.current?.(), []);
  const home = s.token && s.user?.name ? c.home : c.login;
  const [open] = useState(() => { const page = firstPage(Boolean(s.token)); return page ? { index: 1, routes: [{ name: home }, { name: page }] } : undefined; });
  const retry = useRef<any>(null);
  useEffect(() => { clearInterval(retry.current); if (!connected) retry.current = setInterval(() => api('GET', '/config').catch(() => {}), 5000); return () => clearInterval(retry.current); }, [connected]);
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <SafeAreaInsetsContext.Provider value={connected ? inset : { ...inset, top: inset.top + offline }}><NavigationContainer ref={nav} initialState={open} onReady={() => { stopBack.current?.(); stopBack.current = followBrowserBack(nav as any); }} theme={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: color.bg, primary: color.primary } }} documentTitle={{ enabled: false }}>
        <Stack.Navigator initialRouteName={home} screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
          {Object.entries({ ...sharedScreens, ...c.screens }).map(([name, comp]) => <Stack.Screen key={name} name={name} component={comp} />)}
        </Stack.Navigator>
      </NavigationContainer></SafeAreaInsetsContext.Provider>
      {c.Watch && s.token ? <c.Watch /> : null}
      {!connected ? <View pointerEvents="none" style={[x.abs, x.row, x.center, x.g8, { top: 0, left: 0, right: 0, height: inset.top + offline, paddingTop: inset.top, backgroundColor: color.dark }]} accessibilityLiveRegion="polite"><Icon name="wifi-off" size={14} c="white" /><Txt v="small" c="white">No internet connection. Trying again…</Txt></View> : null}
      <Overlays />
    </View>
  );
}

export function createApp(c: Config) {
  appId.name = c.id; appId.role = c.role;
  if (process.env.EXPO_PUBLIC_TEST === '1') (globalThis as any).burpslyNav = nav; // only for automated screenshots
  openLink = c.onLink;
  return function App() {
    const [fonts, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, ...(Icons as any).font });
    const [shown, setShown] = useState(false), [ready, setReady] = useState(false);
    const s = session.use();
    const loaded = fonts || Boolean(fontError);
    // The first page depends on who is signed in, so it waits for that. On the web somebody may just come back from Google.
    useEffect(() => { start().then(finishGoogleOnWeb).finally(() => setReady(true)); }, []);
    useEffect(() => { if (!loaded) return; SplashScreen.hideAsync().catch(() => {}); const id = setTimeout(() => setShown(true), 1600); return () => clearTimeout(id); }, [loaded]);
    if (!loaded) return <View style={{ flex: 1, backgroundColor: c.splashBg }} />;
    return <SafeAreaProvider>{!shown || !ready ? <Splash logo={c.logo} bg={c.splashBg} segments={Boolean(c.segments)} /> : !s.server && !serverIsFixed ? <><ServerAddress /><Overlays /></> : <Root c={c} />}</SafeAreaProvider>;
  };
}

// ---------- bottom tabs ----------
type TabDef = { name: string; label: string; icon: string; activeIcon: string; component: ComponentType<any> };
const Tab = createBottomTabNavigator();
export function createTabs(tabs: TabDef[], rounded = false) {
  const Bar = ({ state, navigation }: BottomTabBarProps) => <TabBar tabs={tabs} active={state.routes[state.index].name} rounded={rounded} onPress={(n) => navigation.navigate(n)} />;
  return () => <Tab.Navigator tabBar={(p) => <Bar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg } }} backBehavior="firstRoute">{tabs.map((d) => <Tab.Screen key={d.name} name={d.name} component={d.component} />)}</Tab.Navigator>;
}
export function TabBar({ tabs, active, onPress, rounded }: { tabs: Omit<TabDef, 'component'>[]; active: string; onPress: (name: string) => void; rounded?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  return <View style={[{ backgroundColor: color.white, borderTopWidth: 1, borderColor: color.edge, paddingBottom: Math.max(bottom, 10), paddingTop: 8 }, rounded && { borderTopLeftRadius: 18, borderTopRightRadius: 18 }]} accessibilityRole="tablist"><View style={[x.row, x.limit]}>
    {tabs.map((d) => { const on = d.name === active, c: Color = on ? 'primary' : 'text2'; return <Tap key={d.name} role="tab" selected={on} label={d.label} onPress={() => onPress(d.name)} style={[x.center, { flex: 1, gap: 3, minHeight: 46 }]}>{d.icon === 'rupee' ? <View style={[x.center, { width: 22, height: 22, margin: 1.5, borderRadius: 11, borderWidth: 1.8, borderColor: color[c] }]}><Icon name="currency-inr" size={13} c={c} /></View> : <Icon name={on ? d.activeIcon : d.icon} size={24} c={c} />}<Txt v={on ? 't13S' : 't13'} c={c} n={1}>{d.label}</Txt></Tap>; })}
  </View></View>;
}
/** Bell with a dot when something is new. */
export const Bell = ({ c = 'text' }: { c?: Color }) => { const n = unread.use(); return <Tap label={n ? t('Notifications, {n} new', { n }) : 'Notifications'} onPress={() => nav.navigate('Notifications')}><Icon name="bell-outline" size={27} c={c} />{n ? <View style={{ position: 'absolute', right: 1, top: 1, width: 9, height: 9, borderRadius: 5, backgroundColor: c === 'white' ? color.orange : '#E5322D', borderWidth: 1, borderColor: c === 'white' ? color.header : '#fff' }} /> : null}</Tap>; };
export const Bar = ({ light }: { light?: boolean }) => <StatusBar style={light ? 'light' : 'dark'} />;
export const isWeb = Platform.OS === 'web';
