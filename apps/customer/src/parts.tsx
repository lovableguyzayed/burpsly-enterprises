import { backTo, Badge, Btn, cache, call, Card, color, createStore, dateTime, del, Icon, info, items as itemsText, Line, mins, nav, Note, openTab, Pair, patch, Photo, Pic, post, Round, rs, Seal, session, share, t, Tap, time, toast, Txt, useData, x, type Color, type IconName } from '@burpsly/mobile';
import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Address and payment method chosen for this order. Empty means the default ones. */
export const choice = createStore<{ address: any | null; methodId: number | null }>({ address: null, methodId: null });
export const nearQuery = (a: any) => (a ? `lat=${a.lat}&lng=${a.lng}` : '');
export const signedIn = () => Boolean(session.get().token);
/** Asks guests to sign in. Returns true when the person is signed in. */
export function needLogin(message = 'Please sign in to continue') { if (signedIn()) return true; toast(message); nav.navigate('Login'); return false; }

export const cartPath = (c = choice.get()) => `/cart?addressId=${c.address?.id ?? ''}&methodId=${c.methodId ?? ''}`;
export function useCart() {
  const c = choice.use(), { token } = session.use();
  return useData(token ? cartPath(c) : null);
}
const query = () => cartPath().slice(5);
export const cartApi = {
  add: (body: any) => post(`/cart/items${query()}`, body), qty: (id: number, qty: number) => patch(`/cart/items/${id}${query()}`, { qty }),
  coupon: (code: string) => post(`/cart/coupon${query()}`, { code }), noCoupon: () => del(`/cart/coupon${query()}`), clear: () => del(`/cart${query()}`),
};
export async function reorder(order: any, restaurantId?: number) {
  const r = await post(`/orders/${order.id}/reorder`, { restaurantId });
  cache.set(cartPath(), undefined);
  if (r.skipped.length) toast(t('Not available now: {names}', { names: r.skipped.join(', ') }), 'error');
  backTo('Cart');
}

export const METHOD: Record<string, string> = { upi: 'UPI', card: 'Card', wallet: 'Wallet', cod: 'Cash' };
export const methodName = (m: any) => (m.type === 'cod' ? t('Cash on Delivery') : `${t(METHOD[m.type])} – ${t(m.label)}`);
export const MethodIcon = ({ type: k }: { type: string }) => k === 'upi' ? <Pic name="upi" w={34} h={14} /> : <Icon name={k === 'card' ? 'credit-card-outline' : k === 'wallet' ? 'wallet-outline' : 'cash'} size={26} c="primary" />;

export const STATUS: Record<string, string> = { payment_pending: 'Payment pending', confirmed: 'Confirmed', preparing: 'Preparing', on_the_way: 'On the way', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
export const HEADLINE: Record<string, string> = { payment_pending: 'Waiting for payment', confirmed: 'Order confirmed', preparing: 'Order is being prepared', on_the_way: 'Rider is collecting your food', out_for_delivery: 'Your order is out for delivery', delivered: 'Order delivered', cancelled: 'Order cancelled' };
export const PART: Record<string, string> = { new: 'Waiting for the restaurant', accepted: 'Order accepted', preparing: 'Preparing your food', ready: 'Ready for pickup', picked_up: 'Collected by the rider', delivered: 'Delivered', rejected: 'Not accepted by the restaurant', cancelled: 'Cancelled' };
export const isOpen = (o: any) => !['delivered', 'cancelled'].includes(o.status);
export const liveParts = (o: any) => o.parts.filter((p: any) => p.status !== 'rejected');
export const count = (p: any) => p.items.reduce((n: number, i: any) => n + i.qty, 0);
/** Items that are coming. When every restaurant refused, the bill still shows what was ordered, so all items count. */
export const allCount = (o: any) => (liveParts(o).length ? liveParts(o) : o.parts).reduce((n: number, p: any) => n + count(p), 0);
export const restaurantsText = (n: number) => t(n === 1 ? '{n} Restaurant' : '{n} Restaurants', { n });

const STEPS: [string, IconName][] = [['confirmed', 'check'], ['preparing', 'chef-hat'], ['on_the_way', 'moped'], ['out_for_delivery', 'shopping-outline'], ['delivered', 'home-outline']];
export function Timeline({ order }: { order: any }) {
  const at = STEPS.findIndex(([k]) => k === order.status);
  return <View style={x.top}>{STEPS.map(([k, icon], i) => { const done = i <= at; return (
    <View key={k} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
      {i > 0 ? <View style={{ position: 'absolute', top: 14, left: '-28%', width: '56%', borderTopWidth: 1.6, borderStyle: 'dashed', borderColor: done ? color.success : '#D3D9DC' }} /> : null}
      <Round size={29} icon={i < at || (i === 0 && done) ? 'check-bold' : icon} iconSize={16} c={done ? 'white' : 'text2'} bg={done ? 'bright' : 'grey'} />
      <Txt v="tiny" fit={!STATUS[k].includes(' ')} c={done ? 'text' : 'text2'} style={x.textC}>{STATUS[k]}</Txt>{order.times[k] && done ? <Txt v="tiny" c={i === at ? 'primary' : 'text2'} style={{ fontSize: 11 }}>{time(order.times[k])}</Txt> : null}
    </View>); })}</View>;
}

export const Together = ({ n, tone = 'cream', plain }: { n: number; tone?: Color; plain?: boolean }) => {
  const text = n === 2 ? 'Your items from both restaurants will be delivered together' : 'Your items from all restaurants will be delivered together';
  return <Note icon="moped" c={tone === 'cream' ? 'orange' : 'primary'} tone={tone} title="Delivered together" body={text} right={plain ? undefined : <Icon name="information-outline" size={20} c="text2" />} onPress={plain ? undefined : () => info('Delivered together', 'One rider collects your food from every restaurant and brings it in one trip. You get one delivery code for the whole order.')} />;
};
export const PartRow = ({ p, status = true, last }: { p: any; status?: boolean; last?: boolean }) => (
  <Tap onPress={() => nav.navigate('Restaurant', { id: p.restaurant.id })} label={p.restaurant.name} style={[x.row, x.g12, { paddingVertical: 10 }, !last && x.bb]}><Photo src={p.restaurant.logo} name={p.restaurant.name} w={46} /><View style={x.flex}><Txt raw v="bodyB" n={1}>{p.restaurant.name}</Txt><Txt v="small" c="text2">{itemsText(count(p))}  •  {rs(p.itemTotal)}</Txt>{status ? <Txt v="small" c={['rejected', 'cancelled'].includes(p.status) ? 'error' : 'primary'}>{PART[p.status]}</Txt> : <Txt raw v="small" c="text2" n={1}>{p.items.map((i: any) => `${i.name} x${i.qty}`).join(', ')}</Txt>}</View><Photo src={p.items[0]?.photo} w={50} /></Tap>
);
export function PartnerCard({ order, title }: { order: any; title?: boolean }) {
  const r = order.rider, narrow = useWindowDimensions().width < 390;
  if (!r) return isOpen(order) ? <Card><View style={[x.row, x.g12]}><Round icon="moped" size={44} /><View style={x.flex}><Txt v="bodyB">Delivery Partner</Txt><Txt v="small" c="text2">A delivery partner is assigned after the restaurant accepts.</Txt></View></View></Card> : null;
  return <Card>{title ? <Txt v="sub" style={x.mb8}>Delivery Partner</Txt> : null}<View style={[x.row, x.g12, narrow && x.wrap]}>
    <Photo src={r.photo} name={r.name} w={52} r={26} /><View style={[x.flex, x.g2, narrow && { minWidth: 190 }]}><View style={[x.row, x.g8, x.wrap]}><Txt raw v="bodyB">{r.name}</Txt><Badge rating={r.rating} /></View><Txt v="small" c="text2">Your delivery partner</Txt>{r.phone ? <Tap onPress={() => call(r.phone)} label="Call" style={[x.row, x.g6, { paddingVertical: 4 }]}><Icon name="phone-outline" size={16} c="primary" /><Txt v="smallM" c="primary">Call</Txt></Tap> : null}</View>
    {narrow ? null : <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: color.line }} />}
    <View style={narrow ? [x.between, x.wrap, x.g8, { width: '100%' }] : [x.g8, { flexShrink: 1 }]}><View style={[x.row, x.g8]}><Icon name={r.vehicle === 'Bicycle' ? 'bicycle' : 'motorbike'} size={24} /><View><Txt raw v="smallM">{r.plate}</Txt><Txt v="small" c="text2">{r.vehicle}</Txt></View></View>{isOpen(order) ? <Btn small kind="white" icon="map-marker" title="Share live location" onPress={() => shareTracking(order)} /> : null}</View>
  </View></Card>;
}
export const shareTracking = (o: any) => share(`${t('Follow my Burpsly order live:')} ${session.get().server}/track/${o.shareToken}`);
export const feeInfo = {
  delivery: () => info('Delivery Fee', 'Every restaurant sets its own delivery fee. It is free when your items from that restaurant reach its free delivery amount.'),
  packaging: () => info('Packaging Fee', 'Restaurants charge this for boxes and bags.'),
};
export const Bill = ({ bill, n, total = 'To Pay', coupon, paid }: { bill: any; n: number; total?: string; coupon?: string | null; paid?: boolean }) => <View style={x.g8}>
  <Pair k={t(n === 1 ? 'Item Total ({n} item)' : 'Item Total ({n} items)', { n })} v={rs(bill.itemTotal)} /><Pair k="Delivery Fee" info={feeInfo.delivery} strike={bill.deliverySaving ? rs(bill.deliverySaving + bill.deliveryFee) : undefined} v={bill.deliveryFee ? rs(bill.deliveryFee) : t('FREE')} vc={bill.deliveryFee ? 'text' : 'primary'} />
  <Pair k="Packaging Fee" info={feeInfo.packaging} v={rs(bill.packagingFee)} />{bill.discount ? <Pair k={coupon ? t('Discount ({code})', { code: coupon }) : 'Discount'} v={`-${rs(bill.discount)}`} vc="primary" /> : null}
  <Line dashed style={{ marginVertical: 4 }} /><Pair bold k={total} v={rs(bill.total)} />{bill.saving ? <View style={[x.row, x.g8, { backgroundColor: color.tintSoft, borderRadius: 8, padding: 9 }]}><Seal size={18} icon="check" /><Txt v="small" c="primary">{t(paid ? 'You saved {amount} on this order' : 'You\'re saving {amount} on this order', { amount: rs(bill.saving) })}</Txt></View> : null}
</View>;
/** Order number, time and state, as on tracking and details. */
export const OrderTop = ({ order, button, onPress }: { order: any; button?: string; onPress?: () => void }) => <Card><View style={[x.row, x.g12]}><View style={[x.flex, x.g4]}><Txt v="bodyB">{t('Order ID: #{no}', { no: order.customerNo })}</Txt><Txt v="small" c="text2">{dateTime(order.createdAt)}</Txt><Txt v="bodyM" c={order.status === 'cancelled' ? 'error' : 'primary'} style={x.mt4}>{STATUS[order.status]}</Txt>
  {order.eta && order.status !== 'payment_pending' ? <Txt v="small">{t('Delivery in')} <Txt raw v="smallB" c="primary">{mins(order.eta)}</Txt></Txt> : null}{order.status === 'delivered' ? <Txt v="small" c="text2">{t('Delivered on {date}', { date: dateTime(order.times.delivered) })}</Txt> : null}{order.status === 'cancelled' ? <Txt v="small" c="text2">{order.cancelReason}</Txt> : null}</View>
  <View style={[x.center, x.g6]}><Pic name="scooter" w={54} h={58} />{button ? <Btn small kind="white" title={button} onPress={onPress} /> : null}</View></View></Card>;
/** The code the customer gives to the rider. */
export const CodeCard = ({ order }: { order: any }) => order.deliveryCode && order.status !== 'payment_pending' ? <Note icon="shield-key-outline" title={t('Delivery code: {code}', { code: order.deliveryCode })} body="Give this code to the rider only when you receive your food." /> : null;

export function openCustomerLink(l: any) {
  if (l.screen === 'order') nav.navigate('OrderDetails', { id: l.id });
  else if (l.screen === 'track') nav.navigate('Track', { id: l.id });
  else if (l.screen === 'rate') nav.navigate('Rate', { id: l.id });
  else if (l.screen === 'points') nav.navigate('Points');
  else if (l.screen === 'offers') openTab('Offers');
  else if (l.screen === 'ticket') nav.navigate('Ticket', { id: l.id });
}


/** Bottom bar. The order confirmation page shows it too, as in the design. */
export const TABS = [
  { name: 'Home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'Search', label: 'Search', icon: 'magnify', activeIcon: 'magnify' },
  { name: 'Orders', label: 'Orders', icon: 'shopping-outline', activeIcon: 'clipboard-text' },
  { name: 'Offers', label: 'Offers', icon: 'tag-outline', activeIcon: 'tag' },
  { name: 'Profile', label: 'Profile', icon: 'account-outline', activeIcon: 'account' },
];

/** The cart in one line, one tap away. */
export const CartBar = ({ cart }: { cart: any }) => !cart?.count ? null : <Tap label="View Cart" onPress={() => backTo('Cart')} style={[x.row, x.g10, { backgroundColor: color.cta, borderRadius: 9, paddingHorizontal: 14, minHeight: 48 }]}>
  <View style={[x.center, { minWidth: 22, height: 22, borderRadius: 4, backgroundColor: '#fff', paddingHorizontal: 4 }]}><Txt raw v="smallB" c="primary">{String(cart.count)}</Txt></View><Txt v="bodyM" c="white" style={x.flex}>{t(cart.count === 1 ? '{n} Item added' : '{n} Items added', { n: cart.count })}  |  {rs(cart.bill.itemTotal)}</Txt><View style={{ width: 1, height: 20, backgroundColor: 'rgba(255,255,255,0.5)' }} /><Txt v="bodyM" c="white" style={{ marginLeft: 10 }}>View Cart</Txt><Icon name="arrow-right" size={19} c="white" /></Tap>;
/** Pages where food is looked for keep the cart in sight, so a dish of a second restaurant can be added. tab: the tab bar follows below. */
export function WithCart({ children, tab }: { children: React.ReactNode; tab?: boolean }) {
  const { data } = useCart(), { bottom } = useSafeAreaInsets();
  return <View style={x.page}>{children}{data?.count ? <View style={[x.limit, { paddingHorizontal: 12, paddingTop: 8, paddingBottom: tab ? 8 : Math.max(bottom, 12) }]}><CartBar cart={data} /></View> : null}</View>;
}
