import { backTo, Bar, Btn, call, Card, Check, Chip, color, copy, day, Empty, Field, Icon, Line, Load, mins, nav, PAD, phoneText, Photo, put, rs, Screen, share, showOnMap, Stars, Stepper, t, Tabs, Tap, toast, Txt, useAction, useData, Veg, weekday, x } from '@burpsly/mobile';
import { useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cartApi, choice, nearQuery, needLogin, useCart } from './parts';

const FloatBtn = ({ icon, onPress, label, on }: { icon: string; onPress: () => void; label: string; on?: boolean }) => <Tap onPress={onPress} label={label} selected={on} style={[x.center, { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff' }]}><Icon name={icon} size={23} c={on ? 'error' : 'text'} /></Tap>;
const back = () => (nav.canGoBack() ? nav.goBack() : nav.navigate('Tabs'));
export const shortCount = (n: number) => (n >= 1000 ? `${Math.floor(n / 100) / 10}K` : String(n));

function CartBar({ cart }: { cart: any }) {
  const { bottom } = useSafeAreaInsets();
  if (!cart?.count) return null;
  return <View style={[x.abs, x.limit, { left: 0, right: 0, bottom: 0, padding: 12, paddingBottom: Math.max(bottom, 12), marginHorizontal: 'auto' }]}><Tap label="View Cart" onPress={() => backTo('Cart')} style={[x.row, x.g10, { backgroundColor: color.cta, borderRadius: 9, paddingHorizontal: 14, minHeight: 48 }]}>
    <View style={[x.center, { minWidth: 22, height: 22, borderRadius: 4, backgroundColor: '#fff', paddingHorizontal: 4 }]}><Txt raw v="smallB" c="primary">{String(cart.count)}</Txt></View><Txt v="bodyM" c="white" style={x.flex}>{t(cart.count === 1 ? '{n} Item added' : '{n} Items added', { n: cart.count })}  |  {rs(cart.bill.itemTotal)}</Txt><View style={{ width: 1, height: 20, backgroundColor: 'rgba(255,255,255,0.5)' }} /><Txt v="bodyM" c="white" style={{ marginLeft: 10 }}>View Cart</Txt><Icon name="arrow-right" size={19} c="white" /></Tap></View>;
}

export function Restaurant() {
  const { id } = useRoute<any>().params, c = choice.use(), { top } = useSafeAreaInsets(), { width } = useWindowDimensions();
  const d = useData(`/restaurants/${id}?${nearQuery(c.address)}`), cart = useCart();
  const [tab, setTab] = useState('menu'), [vegOnly, setVeg] = useState(false);
  const { busy, run } = useAction();
  const r = d.data;
  const add = (i: any) => { if (i.needs_choice) return nav.navigate('Item', { id: i.id }); if (needLogin('Please sign in to order')) run(`i${i.id}`, async () => { cart.setData(await cartApi.add({ itemId: i.id, qty: 1 })); toast(t('{name} added', { name: i.name })); }); };
  const like = () => { if (needLogin()) run('like', async () => { d.setData({ ...r, favorite: !r.favorite }); try { await put('/favorites', { restaurantId: r.id, on: !r.favorite }); } catch (e) { d.setData(r); throw e; } }); };
  const row = (i: any, last: boolean) => <Tap key={i.id} label={i.name} onPress={() => nav.navigate('Item', { id: i.id })} style={[x.row, x.g12, { paddingVertical: 12, alignItems: 'stretch' }, !last && x.bb]}><Photo src={i.photos[0]} name={i.name} w={76} h={68} />
    <View style={[x.flex, x.g2]}><Txt raw v="bodyB">{i.name}</Txt><Txt raw v="small" c="text2" n={2} style={{ maxWidth: 200 }}>{i.description}</Txt><Txt raw v="bodyB" c="primary">{rs(i.price)}</Txt></View><View style={[x.end, { justifyContent: 'space-between', gap: 8 }]}><Veg veg={i.is_veg} /><Btn small kind="line" title="ADD" busy={busy === `i${i.id}`} disabled={!r.open_now} onPress={() => add(i)} style={{ minWidth: 54, minHeight: 30, borderColor: color.primary }} /></View></Tap>;
  const h = Math.min(width, 900) * 0.36 + top * 0.4;
  return <View style={x.page}><Bar light /><Load from={d}>{() => { const list = r.items.filter((i: any) => !vegOnly || i.is_veg), best = list.filter((i: any) => r.bestsellers.includes(i.id)); return <>
    <ScrollView contentContainerStyle={{ paddingBottom: 100 }}><Photo src={r.cover} name={r.name} w="100%" h={h} r={0} />
      <View style={{ backgroundColor: color.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, marginTop: -18 }}><View style={[x.limit, { padding: PAD, gap: 12 }]}>
        <View style={[x.top, x.g12]}><Photo src={r.logo} name={r.name} w={58} r={9} /><View style={[x.flex, x.g4]}><Txt raw v="h2">{r.name}</Txt><View style={[x.row, x.g4]}><Icon name="star" size={15} style={{ color: color.star }} /><Txt raw c="text2">{`${r.rating?.toFixed(1) ?? t('New')}  •  ${mins(r.eta)}${r.distance_km != null ? `  •  ${r.distance_km} km` : ''}`}</Txt></View><Txt raw c="text2">{r.cuisines.join(', ')}</Txt>{r.free_above != null ? <Txt c="primary">{t('Free delivery on orders above {amount}', { amount: rs(r.free_above) })}</Txt> : null}</View></View>
        {!r.open_now ? <Card tone="creamSoft"><Txt v="bodyM" c="orangeDeep">This restaurant is closed now. You can look at the menu.</Txt></Card> : !r.delivers ? <Card tone="creamSoft"><Txt v="bodyM" c="orangeDeep">This restaurant does not deliver to your address.</Txt></Card> : null}
        {r.coupon ? <Card tone="tint" style={[x.between, x.g12]}><View style={x.flex}><Txt v="bodyB" c="primary">{r.coupon.type === 'PERCENT' ? t(r.coupon.max_discount ? '{n}% OFF up to {amount}' : '{n}% OFF', { n: r.coupon.value, amount: rs(r.coupon.max_discount ?? 0) }) : r.coupon.title}</Txt><Txt c="text2">{t('Use code: {code}', { code: r.coupon.code })}</Txt></View><Btn small kind="white" title="COPY" onPress={() => copy(r.coupon.code, t('Code {code} copied. Paste it in your cart.', { code: r.coupon.code }))} style={{ borderColor: '#fff' }} /></Card> : null}
        <Tabs value={tab} onChange={setTab} tabs={[['menu', t('Menu')], ['reviews', t('Reviews ({n})', { n: shortCount(r.rating_count) })], ['info', t('Info')]]} style={{ marginHorizontal: -PAD, paddingHorizontal: PAD }} />
        {tab === 'menu' ? <><Tap role="checkbox" checked={vegOnly} label="Veg only" onPress={() => setVeg(!vegOnly)} style={[x.row, x.g8, { alignSelf: 'flex-end', marginBottom: -30, zIndex: 2 }]}><Check on={vegOnly} size={16} /><Txt v="small">Veg only</Txt></Tap>
          {r.categories.map((k: any) => { const l = list.filter((i: any) => i.category_id === k.id); return l.length ? <View key={k.id}><Txt v="bodyB">{k.name}</Txt>{l.map((i: any, n: number) => row(i, n === l.length - 1))}</View> : null; })}
          {best.length ? <View><Txt v="bodyB">Bestsellers</Txt>{best.map((i: any, n: number) => row(i, n === best.length - 1))}</View> : null}{!list.length ? <Empty icon="silverware" title="No items to show" /> : null}</> : tab === 'reviews' ? <Reviews id={r.id} /> : <Info r={r} />}
      </View></View></ScrollView>
    <View pointerEvents="box-none" style={[x.abs, x.between, { top: top + 8, left: 16, right: 16 }]}><FloatBtn icon="arrow-left" label="Back" onPress={back} /><FloatBtn icon={r.favorite ? 'heart' : 'heart-outline'} on={r.favorite} label="Favorite" onPress={like} /></View><CartBar cart={cart.data} /></>; }}</Load>
    {!r ? <View style={[x.abs, { top: top + 8, left: 16 }]}><FloatBtn icon="arrow-left" label="Back" onPress={back} /></View> : null}</View>;
}
function Reviews({ id }: { id: number }) {
  const d = useData(`/restaurants/${id}/reviews`);
  return <Load from={d}>{() => !d.data.total ? <Empty icon="star-outline" title="No reviews yet" /> : <View style={x.g12}><Card style={[x.row, x.g20]}><View style={x.center}><Txt raw v="hero">{d.data.food.toFixed(1)}</Txt><Stars value={Math.round(d.data.food)} size={14} gap={2} /><Txt v="small" c="text2" style={x.mt4}>{t('{n} ratings', { n: d.data.total })}</Txt></View><View style={[x.flex, x.g4]}>{d.data.stars.map((s: any) => <View key={s.star} style={[x.row, x.g8]}><Txt raw v="small" style={{ width: 10 }}>{String(s.star)}</Txt><View style={[x.flex, { height: 6, borderRadius: 3, backgroundColor: color.grey }]}><View style={{ height: 6, borderRadius: 3, width: `${(100 * s.count) / d.data.total}%`, backgroundColor: color.star }} /></View></View>)}</View></Card>
    {d.data.reviews.filter((r: any) => r.comment).map((r: any, i: number) => <View key={i} style={[x.g4, x.bb, { paddingBottom: 12 }]}><View style={x.between}><Txt raw v="bodyB">{r.name}</Txt><Txt raw v="small" c="text2">{day(r.created_at, true)}</Txt></View><Stars value={r.food} size={14} gap={2} /><Txt raw c="text2">{r.comment}</Txt></View>)}</View>}</Load>;
}
const Info = ({ r }: { r: any }) => <View style={x.g12}><Card style={x.g10}><Txt v="bodyB">Address</Txt><Txt raw c="text2">{`${r.address}, ${r.city}${r.state ? ', ' + r.state : ''} - ${r.pincode}`}</Txt><View style={[x.row, x.g10]}><Btn small kind="line" icon="map-marker-outline" title="View on Map" onPress={() => showOnMap(r)} />{r.phone ? <Btn small kind="line" icon="phone-outline" title={phoneText(r.phone)} onPress={() => call(r.phone)} /> : null}</View></Card>
  <Card style={x.g6}><Txt v="bodyB">Opening Hours</Txt>{r.hours.map((h: any) => <View key={h.day} style={x.between}><Txt raw c="text2">{weekday(h.day)}</Txt><Txt raw>{h.closed ? t('Closed') : h.opens === h.closes ? t('Open 24 hours') : `${h.opens} – ${h.closes}`}</Txt></View>)}</Card>
  {r.fssai || r.gstin ? <Card style={x.g4}>{r.fssai ? <Txt raw c="text2">{`FSSAI: ${r.fssai}`}</Txt> : null}{r.gstin ? <Txt raw c="text2">{`GSTIN: ${r.gstin}`}</Txt> : null}</Card> : null}</View>;

export function Item() {
  const { id } = useRoute<any>().params, { top } = useSafeAreaInsets(), { width } = useWindowDimensions();
  const d = useData(`/items/${id}`), cart = useCart();
  const [chosen, setChosen] = useState<number[] | null>(null), [shut, setShut] = useState<number[]>([]), [note, setNote] = useState(''), [qty, setQty] = useState(1), [page, setPage] = useState(0), [missing, setMissing] = useState<number | null>(null);
  const { busy, run } = useAction();
  const i = d.data;
  if (!i) return <Screen style={{ paddingTop: top + 60 }}><Load from={d}>{() => null}</Load><View style={[x.abs, { top: top + 8, left: 16 }]}><FloatBtn icon="arrow-left" label="Back" onPress={back} /></View></Screen>;
  // Like the design, the first choice of a required group is already selected.
  const picked = chosen ?? i.groups.filter((g: any) => g.required && !g.multiple && g.options.length).map((g: any) => g.options[0].id);
  const price = i.price + i.groups.flatMap((g: any) => g.options).filter((o: any) => picked.includes(o.id)).reduce((n: number, o: any) => n + o.price, 0);
  const toggle = (g: any, o: number) => { setMissing(null); const others = g.multiple ? picked : picked.filter((p: number) => !g.options.some((y: any) => y.id === p)); setChosen(picked.includes(o) ? (g.required && !g.multiple ? picked : picked.filter((p: number) => p !== o)) : [...others, o]); };
  const add = () => { const g = i.groups.find((y: any) => y.required && !y.options.some((o: any) => picked.includes(o.id))); if (g) { setMissing(g.id); setShut(shut.filter((s) => s !== g.id)); return toast(t('Please select: {name}', { name: g.name }), 'error'); } if (needLogin('Please sign in to order')) run('add', async () => { cart.setData(await cartApi.add({ itemId: i.id, qty, optionIds: picked, note: note.trim() })); toast(t('{name} added', { name: i.name })); back(); }); };
  const like = () => { if (needLogin()) run('like', async () => { d.setData({ ...i, favorite: !i.favorite }); try { await put('/favorites', { itemId: i.id, on: !i.favorite }); } catch (e) { d.setData(i); throw e; } }); };
  const h = Math.min(width * 0.58, 420), can = i.active && i.open_now;
  return <View style={x.page}><Bar light />
    <Screen style={{ padding: 0, maxWidth: undefined }} footer={<View style={[x.row, x.g16]}><Stepper big value={qty} min={1} onChange={setQty} /><Tap label="Add to Cart" disabled={!can || busy === 'add'} onPress={add} style={[x.row, x.flex, { backgroundColor: color.cta, borderRadius: 10, minHeight: 50, paddingHorizontal: 14, opacity: can && busy !== 'add' ? 1 : 0.5 }]}><Txt v="bigB" c="white" style={[x.flex, x.textC]}>{can ? 'Add to Cart' : i.active ? 'Closed now' : 'Not available'}</Txt><View style={{ width: 1, height: 18, backgroundColor: 'rgba(255,255,255,0.4)', marginRight: 14 }} /><Txt raw v="bigB" c="white">{rs(price * qty)}</Txt></Tap></View>}>
      <View><ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={50} onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>{(i.photos.length ? i.photos : [null]).map((p: string, n: number) => <Photo key={n} src={p} name={i.name} w={width as any} h={h} r={0} />)}</ScrollView>{i.photos.length > 1 ? <View style={[x.abs, x.row, x.center, x.g8, { bottom: 32, left: 0, right: 0 }]}>{i.photos.map((_: any, n: number) => <View key={n} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: n === page ? '#fff' : 'rgba(255,255,255,0.35)' }} />)}</View> : null}</View>
      <View style={[x.limit, { backgroundColor: color.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, marginTop: -30, padding: PAD, paddingTop: 20, gap: 12 }]}>
        <View style={x.g6}><View style={[x.row, x.g10]}><Veg veg={i.is_veg} size={18} /><Txt raw v="h2" style={x.flex}>{i.name}</Txt></View>{i.description ? <Txt raw c="text2" style={{ maxWidth: 300 }}>{i.description}</Txt> : null}
          <View style={[x.row, x.g8, x.wrap]}>{i.rating ? <><Icon name="star" size={17} style={{ color: color.star }} /><Txt raw v="bodyB">{i.rating.toFixed(1)}</Txt><Txt raw c="text2">{`(${shortCount(i.rating_count)})`}</Txt><View style={{ width: 1, height: 14, backgroundColor: color.border }} /><Icon name="thumb-up-outline" size={16} /><Txt c="text2">{t('{n}% recommend', { n: i.recommend })}</Txt></> : <Txt v="small" c="text2">No ratings yet</Txt>}</View>
          <Txt raw v="title" style={x.mt4}>{rs(i.price)}</Txt><Txt v="small" c="text2">Inclusive of all taxes</Txt></View>
        {i.groups.length ? <><Line /><Txt v="sub">{t('Customize your {name}', { name: i.name.toLowerCase().includes('burger') ? t('burger') : i.name })}</Txt></> : null}
        {i.groups.map((g: any) => { const open = !shut.includes(g.id); return <View key={g.id} style={[x.g10, x.bb, { paddingBottom: 12 }]}><Tap label={g.name} onPress={() => setShut(open ? [...shut, g.id] : shut.filter((s) => s !== g.id))} style={[x.row, x.g10]}><Txt v="bodyB" c={missing === g.id ? 'error' : 'text'}>{g.name}</Txt><Chip text={g.required ? 'Required' : 'Optional'} /><View style={x.flex} /><Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} /></Tap>
          {open ? g.options.map((o: any) => { const on = picked.includes(o.id); return <Tap key={o.id} role={g.multiple ? 'checkbox' : 'radio'} checked={on} label={o.name} onPress={() => toggle(g, o.id)} style={[x.row, x.g10, { paddingVertical: 3 }]}><Check radio={!g.multiple} on={on} /><Txt raw style={x.flex}>{o.name}</Txt><Txt raw c="primary">{rs(o.price)}</Txt></Tap>; }) : null}</View>; })}
        <View style={x.g8}><View style={[x.row, x.g10]}><Txt v="bodyB">Special Instructions</Txt><Chip text="Optional" /></View><Field value={note} onChangeText={setNote} count={150} placeholder="Add instructions (e.g., no onions, less spicy...)" /></View>
        <Tap label={i.restaurant_name} onPress={() => nav.navigate('Restaurant', { id: i.restaurant_id })}><Txt v="small" c="primary">{t('From {name}', { name: i.restaurant_name })}</Txt></Tap>
      </View></Screen>
    <View pointerEvents="box-none" style={[x.abs, x.row, x.g10, { top: top + 8, left: 16, right: 16 }]}><FloatBtn icon="arrow-left" label="Back" onPress={back} /><View style={x.flex} /><FloatBtn icon="export-variant" label="Share" onPress={() => share(t('{item} from {name} on Burpsly: {price}', { item: i.name, name: i.restaurant_name, price: rs(i.price) }))} /><FloatBtn icon={i.favorite ? 'heart' : 'heart-outline'} on={i.favorite} label="Favorite" onPress={like} /></View></View>;
}
