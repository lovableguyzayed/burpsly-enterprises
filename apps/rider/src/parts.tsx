import { Bar, color, createStore, get, Icon, nav, openTab, post, resetTo, ring, t, Tap, Txt, useLive, whereAmI, x, type Color } from '@burpsly/mobile';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

export const TABS = [
  { name: 'Home', label: 'Home', icon: 'home-outline', activeIcon: 'home' }, { name: 'Earnings', label: 'Earnings', icon: 'rupee', activeIcon: 'rupee' }, { name: 'Orders', label: 'Orders', icon: 'text-box-outline', activeIcon: 'text-box' },
  { name: 'Wallet', label: 'Wallet', icon: 'wallet-outline', activeIcon: 'wallet' }, { name: 'Profile', label: 'Profile', icon: 'account-outline', activeIcon: 'account' },
];
/** The rider is online: the phone's place is sent every 10 seconds and new orders open by themselves. */
export const onDuty = createStore(false);
export async function sendPlace(ask = false) { const l = await whereAmI(ask, true); await post('/rider/location', l); return l; }
let shown = 0;
/** Opens the page for a new order offer once. */
export function showOffer(o: any) { if (o && o.id !== shown && nav.isReady()) { shown = o.id; nav.navigate('Offer'); } }
export function Watch() {
  const on = onDuty.use(), check = () => { get('/rider/home').then((h) => { onDuty.set(h.online); if (h.active?.step !== undefined) return; showOffer(h.offer); }).catch(() => {}); };
  useEffect(check, []);
  useLive(['offer', 'connect'], check);
  // An order that the admin gives to this rider rings three times. An offer rings on its own page.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useLive('notification', (n) => { if (n.kind !== 'rider_order') return; timers.current.forEach(clearTimeout); timers.current = [0, 3000, 6000].map((ms) => setTimeout(ring, ms)); });
  useEffect(() => {
    if (!on) return;
    const send = () => { sendPlace().catch(() => {}); };
    send(); const id = setInterval(send, 10_000);
    return () => clearInterval(id);
  }, [on]);
  return null;
}
export const Back = ({ c = 'text' }: { c?: Color }) => <Tap label="Back" onPress={() => (nav.canGoBack() ? nav.goBack() : resetTo('Tabs'))} style={{ padding: 4 }}><Icon name="chevron-left" size={34} c={c} /></Tap>;
export const CallRound = ({ dark, onPress }: { dark?: boolean; onPress: () => void }) => <Tap label="Call" onPress={onPress} style={[x.center, { width: 46, height: 46, borderRadius: 23, backgroundColor: dark ? '#26323C' : '#fff', borderWidth: dark ? 0 : 1, borderColor: color.line }]}><Icon name="phone" size={22} c={dark ? 'white' : 'text'} /></Tap>;
/** Dark top with order number and step; the page below is a white sheet. */
export function DarkPage({ title, sub, onCall, children, sheet = true }: { title: string; sub: string; onCall: () => void; children: ReactNode; sheet?: boolean }) {
  const { top, bottom } = useSafeAreaInsets();
  return <View style={x.page}><Bar light /><View style={{ paddingTop: top + 8, paddingBottom: sheet ? 34 : 44, backgroundColor: color.dark }}><View style={[x.row, x.limit, x.g16, { paddingHorizontal: 12 }]}><Back c="white" /><View style={x.flex}><Txt raw v="title" c="white">{title}</Txt><Txt c="white">{sub}</Txt></View><CallRound dark onPress={onCall} /></View></View>
    <View style={[x.flex, x.limit, { marginTop: sheet ? -20 : -30, borderTopLeftRadius: sheet ? 26 : 0, borderTopRightRadius: sheet ? 26 : 0, backgroundColor: sheet ? color.bg : 'transparent', overflow: 'hidden' }]}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom + 16 }}>{children}</ScrollView></View></View>;
}
export function LightPage({ title, sub, onCall, children }: { title: string; sub: string; onCall?: () => void; children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  return <View style={x.page}><Bar /><View style={[x.bb, { paddingTop: top + 8, paddingBottom: 12 }]}><View style={[x.row, x.limit, { paddingHorizontal: 12 }]}><View style={{ width: 48 }}><Back /></View><View style={[x.flex, x.center]}><Txt raw v="title">{title}</Txt><Txt c="text2">{sub}</Txt></View><View style={{ width: 48 }}>{onCall ? <CallRound onPress={onCall} /> : null}</View></View></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[x.limit, { padding: 20, gap: 16, paddingBottom: bottom + 20 }]}>{children}</ScrollView></View>;
}
/** Pickup and drop joined by a dashed line. */
export function Stops({ pickups, drop, pickupKm, dropKm, dark, colors, notes }: { pickups: string[]; drop: string; pickupKm: number; dropKm: number; dark?: boolean; colors: [string, string]; notes?: [string, string] }) {
  const [h, setH] = useState(0), c: Color = dark ? 'white' : 'text', km = (n: number) => (dark ? `${n} km` : t('{km} km away', { km: n }));
  const row = (label: string, names: string[], n: number, colour: string, note?: string) => <View style={[x.top, x.g16]}><Icon name="map-marker" size={28} style={{ color: colour, marginLeft: -4, marginTop: 4 }} /><View style={[x.flex, x.g2]}><Txt c={dark ? 'white' : 'text2'}>{label}</Txt>{names.map((s) => <Txt raw key={s} v="big" c={c} style={{ fontSize: 16 }}>{s}</Txt>)}{note ? <Txt raw c={c} style={{ lineHeight: 21 }}>{note}</Txt> : null}</View><Txt raw v={dark ? 'bodyM' : 'body'} c={dark ? 'white' : 'text2'} style={{ marginTop: dark ? 10 : 20 }}>{km(n)}</Txt></View>;
  return <View><View style={{ position: 'absolute', left: 9.5, top: 36, height: Math.max(0, h - 32), borderLeftWidth: 1, borderStyle: 'dashed', borderColor: dark ? '#7E8A93' : '#B9BDC9' }} /><View onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ paddingBottom: dark ? 30 : 20 }}>{row('Pickup', pickups, pickupKm, colors[0], notes?.[0])}</View>{row('Drop', [drop], dropKm, colors[1], notes?.[1])}</View>;
}
/** The way of a new order: every restaurant with its own address, then the customer. */
export function Way({ pickups, drop, address, pickupKm, dropKm }: { pickups: { name: string; address: string }[]; drop: string; address: string; pickupKm: number; dropKm: number }) {
  const stops = [...pickups.map((p, i) => ({ ...p, label: pickups.length > 1 ? t('Pickup {n}', { n: i + 1 }) : t('Pickup'), km: i ? null : pickupKm, c: '#F9A51A' })), { name: drop, address, label: t('Drop'), km: dropKm, c: '#EF4A2F' }];
  return <View>{stops.map((s, i) => <View key={i} style={[x.top, x.g16, { paddingBottom: i < stops.length - 1 ? 16 : 0 }]}>
    {i < stops.length - 1 ? <View style={{ position: 'absolute', left: 9.5, top: 34, bottom: -2, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: '#7E8A93' }} /> : null}
    <Icon name="map-marker" size={28} style={{ color: s.c, marginLeft: -4, marginTop: 4 }} />
    <View style={[x.flex, x.g2]}><View style={x.between}><Txt raw c="darkText">{s.label}</Txt>{s.km != null ? <Txt raw v="bodyM" c="white">{`${s.km} km`}</Txt> : null}</View><Txt raw v="big" c="white" n={1} style={{ fontSize: 16 }}>{s.name}</Txt><Txt raw c="white" n={2} style={{ lineHeight: 20 }}>{s.address}</Txt></View></View>)}</View>;
}
export const TwoFacts = ({ km }: { km: number }) => <View style={x.row}>{[[`${km} km`, 'Distance'], [t('{n} mins', { n: Math.max(1, Math.round(km * 3 + 1)) }), 'ETA']].map(([a, b], i) => <View key={b} style={[x.center, x.g6, { flex: 1 }, i > 0 && { borderLeftWidth: 1, borderColor: color.border }]}><Txt raw v="bigB">{a}</Txt><Txt c="text2">{b}</Txt></View>)}</View>;
export function openRiderLink(l: any) {
  if (l.screen === 'order' && l.id) nav.navigate('OrderInfo', { id: l.id });
  else if (l.screen === 'chat') nav.navigate('OrderChat', { id: l.id, title: t('Chat with the restaurant') });
  else if (l.screen === 'ticket') nav.navigate('Ticket', { id: l.id });
  else if (l.screen === 'documents') nav.navigate('Documents');
  else if (l.screen === 'wallet' || l.screen === 'payouts') openTab('Wallet');
  else openTab('Home');
}
