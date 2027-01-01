import { askReason, cache, Chip, color, createStore, dateTime, Empty, Header, Icon, Loader, logout, nav, openTab, PAD, post, remember, ring, rs, Screen, session, t, Tap, toast, Txt, useData, useLive, x, type Color } from '@burpsly/mobile';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Restaurant that is open in the app. Owners with more than one can change it on the home page. */
const chosen = createStore<number | null>(null);
export const choose = (id: number) => { chosen.set(id); remember.set('outlet', String(id)).catch(() => {}); };
const pickFrom = (list: any[] | undefined, id: number | null) => list?.find((o) => o.id === id) ?? list?.[0] ?? null;
export function useOutlets() {
  const { token } = session.use(), id = chosen.use();
  const d = useData<any[]>(token ? '/partner/outlets' : null, { live: ['account'] });
  const outlet = pickFrom(d.data, id);
  return { d, outlet, base: outlet ? `/partner/${outlet.id}` : null };
}
/** Data of the open restaurant. */
export function useOutlet(path: string, options?: { live?: string[]; every?: number }) { const { base } = useOutlets(); return { ...useData(base ? base + path : null, options), base: base! }; }

/** A new order rings three times, so it is noticed in a busy kitchen. */
export function Watch() {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => { remember.get('outlet').then((id) => { if (id && !chosen.get()) chosen.set(Number(id)); }).catch(() => {}); return () => timers.current.forEach(clearTimeout); }, []);
  useLive('notification', (n) => { if (n.kind !== 'new_order') return; timers.current.forEach(clearTimeout); timers.current = [0, 3000, 6000].map((ms) => setTimeout(ring, ms)); });
  return null;
}

/** Page with the green top and a first card that overlaps it, as drawn. */
export function GreenPage({ header, children, refresh, footer, style, cover = 38, onEnd, alone }: { header: ReactNode; children: ReactNode; refresh?: { refreshing: boolean; refresh: () => void }; footer?: ReactNode; style?: StyleProp<ViewStyle>; cover?: number; onEnd?: () => void; /** Without the tabs below it: the end stays above the phone's own buttons. */ alone?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  return <View style={x.page}>{header}<ScrollView style={x.flex} keyboardShouldPersistTaps="handled" refreshControl={refresh ? <RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.refresh} colors={[color.primary]} /> : undefined} scrollEventThrottle={200} onScroll={onEnd ? ({ nativeEvent: e }) => { if (e.layoutMeasurement.height + e.contentOffset.y > e.contentSize.height - 300) onEnd(); } : undefined}>
    <View style={[x.abs, { top: 0, left: 0, right: 0, height: cover, backgroundColor: color.header }]} /><View style={[x.limit, { paddingHorizontal: 10, paddingBottom: PAD + (alone && !footer ? bottom : 0), gap: 12 }, style]}>{children}</View></ScrollView>{footer}</View>;
}
/** Large page title in the green top. */
export const TopTitle = ({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) => <Header green back={false} v="t23" title={title} sub={sub} right={right} />;
/** White sheet with round corners under a green header, for forms. */
export const GreenForm = ({ title, children, footer, right }: { title: string; children: ReactNode; footer?: ReactNode; right?: ReactNode }) => {
  const { bottom } = useSafeAreaInsets(), [above, setAbove] = useState(0);
  return <View style={x.page}><View onLayout={(e) => setAbove(e.nativeEvent.layout.height)}><Header green title={title} right={right} /></View><View style={[x.abs, { top: 0, left: 0, right: 0, height: 130, backgroundColor: color.header, zIndex: -1 }]} /><View style={[x.flex, { backgroundColor: color.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' }]}><Screen header={null} above={above} style={{ padding: 20, gap: 14 }} footer={footer}>{children}</Screen>{!footer ? <View style={{ height: bottom }} /> : null}</View></View>;
};
export const NoOutlet = ({ d }: { d: { data?: any[] } }) => d.data ? <Screen><Empty icon="store-off-outline" title="No restaurant is linked to this number" body="Burpsly adds new restaurants. Please contact support." action="Contact Support" onAction={() => nav.navigate('NewTicket', { subject: t('New restaurant') })} /><Tap label="Log Out" onPress={logout} style={x.center}><Txt v="bodyM" c="error">Log Out</Txt></Tap></Screen> : <Loader />;

export const PSTATUS: Record<string, [string, Color, Color]> = { new: ['New Order', 'orangeDeep', 'yellowSoft'], accepted: ['Accepted', 'primary', 'tint'], preparing: ['Preparing', 'orangeDeep', 'yellowSoft'], ready: ['Ready', 'primary', 'tint'], picked_up: ['Picked up', 'blue', 'blueSoft'], delivered: ['Delivered', 'primary', 'tint'], rejected: ['Rejected', 'error', 'pinkSoft'], cancelled: ['Cancelled', 'error', 'pinkSoft'] };
export const StatusChip = ({ s, big }: { s: string; big?: boolean }) => { const [l, c, bg] = PSTATUS[s]; return <View style={{ backgroundColor: s === 'new' || s === 'preparing' ? '#FFEFD6' : color[bg], borderRadius: 20, paddingHorizontal: big ? 14 : 10, paddingVertical: big ? 6 : 4 }}><Txt v={big ? 'bodyM' : 'tiny'} c={c}>{l}</Txt></View>; };
export const REJECT = ['The restaurant is too busy', 'An item is not available', 'The restaurant is closing', 'Other'];
export async function rejectOrder(base: string, id: number): Promise<any> {
  const reason = await askReason({ title: 'Reject this order?', body: 'The customer will be told. Money that was already paid is returned.', ok: 'Reject Order', danger: true, reasons: REJECT });
  if (!reason) return null;
  const r = await post(`${base}/orders/${id}/reject`, { reason });
  toast('The order was rejected');
  return r;
}
export const Square = ({ icon, c = 'primary', bg = 'tint', size = 36 }: { icon: string; c?: Color; bg?: Color; size?: number }) => <View style={[x.center, { width: size, height: size, borderRadius: 8, backgroundColor: color[bg] }]}><Icon name={icon} size={size * 0.54} c={c} /></View>;
export const Change = ({ v, than }: { v: number | null; than: string }) => v == null ? <Txt v="tiny" c="text2">{t('No data {than}', { than: t(than) })}</Txt> : <View style={[x.row, x.g4, x.wrap]}><Icon name={v < 0 ? 'arrow-down' : 'arrow-up'} size={12} c={v < 0 ? 'error' : 'success'} /><Txt raw v="tiny" c={v < 0 ? 'error' : 'primary'}>{`${Math.abs(v)}%`}</Txt><Txt v="tiny" c="text2">{than}</Txt></View>;

/** kind: title, what happened, icon, colours. "order" is one order with everything that belongs to it. */
const TX: Record<string, [string, string, string, Color, Color]> = {
  order: ['Order', 'Added', 'shopping-outline', 'primary', 'tint'], order_earning: ['Order', 'Order Earning', 'shopping-outline', 'primary', 'tint'], delivery_fee: ['Delivery Fee', 'Added', 'moped', 'primary', 'tint'], commission: ['Platform Commission', 'Commission', 'file-percent', 'orangeDeep', 'creamSoft'],
  bonus: ['Bonus', 'Added', 'star', 'warning', 'yellowSoft'], payout: ['Settlement', 'Paid to you', 'bank-outline', 'primary', 'tint'], payout_reversal: ['Payout returned', 'Returned', 'bank-transfer-in', 'primary', 'tint'],
};
export const TxRow = ({ r, first }: { r: any; first: boolean }) => { const [name, sub, icon, c, bg] = TX[r.kind] ?? [r.note, '', 'cash', 'primary', 'tint'], no = r.no ?? (r.kind === 'order_earning' ? r.note.replace(/\D/g, '') : '');
  const title = no ? t('Order #{no}', { no }) : t(r.kind === 'payout' && r.note === 'Withdrawal' ? 'Withdrawal' : name);
  return <Tap onPress={r.part_id ? () => nav.navigate('Order', { id: r.part_id }) : undefined} label={title} style={[x.row, x.g12, { paddingVertical: 11 }, !first && { borderTopWidth: 1, borderColor: '#EEF2F0' }]}><View style={[x.center, { width: 42, height: 42, borderRadius: 11, backgroundColor: color[bg] }]}><Icon name={icon} size={22} c={c} /></View>
    <View style={x.flex}><Txt raw v="t15B">{title}</Txt><Txt raw v="t13" c="text2">{dateTime(r.created_at, false)}</Txt></View><View style={x.end}><Txt raw v="t15B">{`${r.amount < 0 ? '–' : '+'} ${rs(Math.abs(r.amount))}`}</Txt><Txt v="t13" c="text2">{sub}</Txt></View></Tap>; };
export const LiveNow = () => <Chip text="LIVE" dot />;
/** outlet: the restaurant that a message is about. Every page shows the restaurant that is open, so a change closes the pages of the one before. */
export function openOwnerLink(l: any) {
  if (l.outlet && l.outlet !== pickFrom(cache.get('/partner/outlets'), chosen.get())?.id) { choose(l.outlet); openTab(l.screen === 'payouts' ? 'Earnings' : 'Orders'); }
  if (l.screen === 'order') nav.navigate('Order', { id: l.id });
  else if (l.screen === 'payouts') nav.navigate('Payouts');
  else if (l.screen === 'chat') nav.navigate('OrderChat', { id: l.id, title: t('Chat with the rider') });
  else if (l.screen === 'ticket') nav.navigate('Ticket', { id: l.id });
}

/** Bottom bar. */
export const TABS = [
  { name: 'Home', label: 'Home', icon: 'home-outline', activeIcon: 'home' }, { name: 'Orders', label: 'Orders', icon: 'clipboard-text-outline', activeIcon: 'clipboard-text' }, { name: 'Menu', label: 'Menu', icon: 'map-outline', activeIcon: 'map' },
  { name: 'Earnings', label: 'Earnings', icon: 'wallet-outline', activeIcon: 'wallet' }, { name: 'More', label: 'More', icon: 'dots-horizontal', activeIcon: 'dots-horizontal' },
];
/** Straight distance times a road factor, for "2.1 km away". */
export function roadKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 1.3 * 10) / 10;
}
