import { Badge, Bar, Bell, Btn, Card, Check, color, copy, dateTime, del, Empty, Header, Icon, items as itemsText, Load, mins, nav, openTab, PAD, Photo, Pic, Pill, rs, Screen, Seal, SearchBox, SectionHead, session, Sheet, t, Tap, toast, Txt, unread, useAction, useData, useDebounced, Veg, x, type Color } from '@burpsly/mobile';
import { useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { choice, nearQuery, needLogin, reorder, WithCart } from './parts';

// ---------- offers ----------
export const offerLines = (c: any) => ({
  flat: c.type === 'PERCENT' ? t('FLAT') : null, big: c.type === 'PERCENT' ? t('{n}% OFF', { n: c.value }) : c.type === 'FLAT' ? t('{amount} OFF', { amount: rs(c.value) }) : t('FREE DELIVERY'),
  upTo: c.type === 'PERCENT' && c.max_discount ? t('Up to {amount}', { amount: rs(c.max_discount) }) : null,
  rule: c.first_order ? t(c.restaurant_name ? 'on your first order at {name}' : 'on your first order', { name: c.restaurant_name }) : c.min_order ? t(c.restaurant_name ? 'on orders above {amount} at {name}' : 'on orders above {amount}', { amount: rs(c.min_order), name: c.restaurant_name }) : c.restaurant_name ? t('at {name}', { name: c.restaurant_name }) : t('on every order'),
});
const LOOK: { tone: Color; line: string; art: string; w: number; h: number }[] = [{ tone: 'tint', line: '#BFE0CC', art: 'offerBag', w: 50, h: 54 }, { tone: 'cream', line: '#F5D9A0', art: 'offerCoin', w: 42, h: 44 }, { tone: 'violetSoft', line: '#D6C8F7', art: 'offerScooter', w: 56, h: 50 }];
const look = (c: any) => LOOK[c.type === 'PERCENT' ? 0 : c.type === 'FLAT' ? 1 : 2];
const useOffer = (c: any) => { copy(c.code, t('Code {code} copied. Paste it in your cart.', { code: c.code })); if (c.restaurant_id) nav.navigate('Restaurant', { id: c.restaurant_id }); else nav.navigate('Browse', {}); };
const Code = ({ code }: { code: string }) => <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: color.success, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' }}><Txt raw v="tiny" c="primary">{`${t('Code')}: ${code}`}</Txt></View>;

function Promo({ offers }: { offers: any[] }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const list = offers.slice(0, 4), w = Math.min(width, 680) - PAD * 2 - 12, h = 136 /* the picture has a button painted in it; at this size the real one covers it */;
  const ref = useRef<any>(null);
  if (!list.length) return null;
  return <View style={x.g8}><ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} snapToInterval={w + 10} decelerationRate="fast" scrollEventThrottle={50} onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / (w + 10)))} style={{ marginHorizontal: -PAD }} contentContainerStyle={{ gap: 10, paddingHorizontal: PAD }}>
    {list.map((c, i) => { const l = offerLines(c), k = look(c); return <View key={c.id} style={{ width: w, minHeight: h, borderRadius: 12, backgroundColor: i ? color[k.tone] : '#EAF4EE', padding: 14, gap: 3, overflow: 'hidden', justifyContent: 'center' }}>
      {i === 0 ? <Pic name="promoBiryani" w={h * 1.45} h={h * 0.9} style={{ position: 'absolute', right: 0, bottom: 0 }} /> : <Pic name={k.art} w={h * 0.62} h={h * 0.62} style={{ position: 'absolute', right: 18, top: 6 }} />}
      {l.flat ? <View style={{ backgroundColor: color.primary, borderRadius: 5, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' }}><Txt v="tiny" c="white">{l.flat}</Txt></View> : null}<Txt v="h2" c="cta">{l.big}</Txt>{l.upTo ? <Txt v="small">{l.upTo}</Txt> : null}<Txt v="small" style={{ maxWidth: '52%' }}>{l.rule}</Txt><View style={x.mt4}><Code code={c.code} /></View>
      <Btn small title="Order Now" right="arrow-right" onPress={() => useOffer(c)} style={{ position: 'absolute', right: 3, bottom: 5, minWidth: h * 0.62 }} /></View>; })}
  </ScrollView>{list.length > 1 ? <View style={[x.row, x.center, x.g6]}>{list.map((c, i) => <Tap key={c.id} label={t('Offer {n}', { n: i + 1 })} onPress={() => ref.current?.scrollTo({ x: i * (w + 10) })}><View style={{ width: i === page ? 12 : 5, height: 5, borderRadius: 3, backgroundColor: i === page ? color.bright : '#CBD2CF' }} /></Tap>)}</View> : null}</View>;
}
const OfferCard = ({ c, wide }: { c: any; wide?: boolean }) => { const l = offerLines(c), k = look(c); return <Tap label={`${l.big} ${l.rule}`} onPress={() => useOffer(c)} style={[{ backgroundColor: color[k.tone], borderRadius: 10, borderWidth: 1, borderColor: k.line, padding: 11, minHeight: 84, gap: 2, overflow: 'hidden' }, wide ? x.full : { width: 152 }]}>
  <Pic name={k.art} w={wide ? k.w * 1.3 : k.w * 0.72} h={wide ? k.h * 1.3 : k.h * 0.72} style={{ position: 'absolute', right: wide ? 12 : 5, bottom: 8 }} />{l.flat ? <Txt v="smallB">{l.flat}</Txt> : null}<Txt v={wide ? 'title' : 'bodyB'}>{l.big}</Txt>{l.upTo ? <Txt v="tiny" c="text2">{l.upTo}</Txt> : null}<Txt v="tiny" c="text2" style={{ maxWidth: '78%' }}>{l.rule}</Txt>{wide || c.type === 'FLAT' ? <View style={x.mt4}><Code code={c.code} /></View> : null}</Tap>; };

export function OffersTab() {
  const { address } = choice.use(), d = useData<any[]>(`/offers?near=1&${nearQuery(address)}`);
  return <WithCart tab><Screen safeBottom={false} header={<Header title="Offers" back={false} />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }}><Bar /><Load from={d}>{() => d.data!.length ? <><Txt c="text2">Tap an offer to copy its code. Then paste it in your cart.</Txt>{d.data!.map((c) => <OfferCard key={c.id} c={c} wide />)}</> : <Empty icon="tag-outline" title="No offers right now" body="Please look again later." />}</Load></Screen></WithCart>;
}

// ---------- restaurants ----------
export const RestaurantCard = ({ r, wide }: { r: any; wide?: boolean }) => <Tap label={r.name} onPress={() => nav.navigate('Restaurant', { id: r.id })} style={wide ? [{ backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: color.line, overflow: 'hidden' }] : { width: 134 }}>
  <View><Photo src={r.cover} name={r.name} w={wide ? '100%' : 134} h={wide ? 140 : 78} r={wide ? 0 : 9} />{r.rating != null ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Badge rating={r.rating} dark /></View> : null}{!r.open_now ? <View style={[x.center, { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17,26,33,0.72)', paddingVertical: 3 }]}><Txt v="tiny" c="white">Closed now</Txt></View> : null}</View>
  <View style={{ padding: wide ? 12 : 3, paddingTop: wide ? 10 : 6, gap: 1 }}><Txt raw v={wide ? 'sub' : 'bodyM'} n={1}>{r.name}</Txt><Txt raw v="small" c="text2" n={1}>{r.cuisines.join(', ')}</Txt><Txt raw v={wide ? 'small' : 'tiny'} n={2}>{`${mins(r.eta)}${r.cost_for_one ? ` • ${t('{amount} for one', { amount: rs(r.cost_for_one) })}` : ''}${wide && r.distance_km != null ? ` • ${r.distance_km} km` : ''}`}</Txt>{wide && r.free_above != null ? <Txt v="small" c="primary">{t('Free delivery on orders above {amount}', { amount: rs(r.free_above) })}</Txt> : null}</View>
</Tap>;

const CATS: [string, string, string][] = [['Popular', 'catPopular', 'Popular'], ['Top Rated', 'catTop', 'Top Rated'], ['Pure Veg', 'catVeg', 'Pure Veg'], ['Biryani', 'catBiryani', 'Biryani'], ['Pizza', 'catPizza', 'Pizza'], ['Burger', 'catBurger', 'Burger'], ['Desserts', 'catDesserts', 'Desserts']];
export function HomeTab() {
  const { token, user } = session.use(), c = choice.use(), { top } = useSafeAreaInsets();
  const d = useData(`/home?${nearQuery(c.address)}${token ? '' : '&guest=1'}`, { live: ['order'] });
  const [filter, setFilter] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { if (d.data) unread.set(d.data.unread); }, [d.data]);
  return <WithCart tab><Screen safeBottom={false} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }} style={{ paddingTop: top + 14, gap: 14 }}><Bar />
    <View style={x.between}><View style={x.flex}><Txt c="text2">{user?.name ? t('Hi {name}! 👋', { name: user.name.split(' ')[0] }) : 'Hi! 👋'}</Txt><Txt v="title">{t('What would you\nlike to eat today?')}</Txt></View>
      <View style={[x.row, x.g12]}>{token ? <><Bell /><Tap label="GreenPoints" onPress={() => nav.navigate('Points')} style={[x.row, x.g8, { backgroundColor: color.tint, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }]}><Seal size={26} /><View style={x.center}><Txt raw v="bodyB" c="primary">{String(d.data?.user?.points ?? user?.points ?? 0)}</Txt><Txt v="tiny" c="primary">GreenPoints</Txt></View></Tap></> : <Btn small title="Sign in" onPress={() => nav.navigate('Login')} />}</View></View>
    <View style={[x.row, x.g8]}><Tap label="Search" onPress={() => openTab('Search', { focus: Date.now() })} style={[x.row, x.g10, x.flex, { borderWidth: 1, borderColor: color.border, borderRadius: 9, paddingHorizontal: 12, minHeight: 42, backgroundColor: '#fff' }]}><Icon name="magnify" size={20} c="text2" /><Txt c="text2" n={1} style={x.flex}>Search for “Pizza”, “Biryani”, “Burger”...</Txt></Tap><Tap label="Filter" onPress={() => setFilter(true)} style={[x.center, { width: 42, height: 42, borderWidth: 1, borderColor: color.border, borderRadius: 9, backgroundColor: '#fff' }]}><Icon name="tune-variant" size={20} /></Tap></View>
    <Load from={d}>{() => { const h = d.data; return <>
      <Promo offers={h.offers} />
      <Card pad={0}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingVertical: 12, gap: 4, flexGrow: 1, justifyContent: 'space-between' }}>{CATS.map(([k, art, label], i) => <Tap key={k} label={label} onPress={() => nav.navigate('Browse', { category: k })} style={[x.center, x.g6, { width: 58 }]}><Pic name={art} w={30} h={30} /><Txt v="tiny" c={i ? 'text2' : 'text'} n={1}>{label}</Txt></Tap>)}</ScrollView></Card>
      {h.offers.length ? <><SectionHead title="Offers for you" v="bodyB" action="View all offers" onAction={() => openTab('Offers')} /><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -PAD }} contentContainerStyle={{ paddingHorizontal: PAD, gap: 9 }}>{h.offers.filter((o: any) => !o.first_order).map((o: any) => <OfferCard key={o.id} c={o} />)}</ScrollView></> : null}
      {h.recent.length ? <Card pad={12}><SectionHead title="Your recent orders" v="bodyB" action="View all orders" onAction={() => openTab('Orders')} />{h.recent.map((o: any) => <View key={`${o.id}-${o.restaurant_id}`} style={[x.row, x.g12, { paddingTop: 12 }]}><Tap label={o.name} onPress={() => nav.navigate('OrderDetails', { id: o.id })} style={[x.row, x.g12, x.flex]}><Photo src={o.photo} w={50} /><View style={x.flex}><Txt raw v="bodyM" n={1}>{o.name}</Txt><Txt raw v="small" c="text2">{`${itemsText(o.items)}  •  ${rs(o.total)}`}</Txt><Txt raw v="tiny" c="text2">{t('Delivered on {date}', { date: dateTime(o.delivered_at, false) })}</Txt></View></Tap><Btn small kind="white" icon="refresh" title="Reorder" busy={busy === `${o.id}`} onPress={() => run(`${o.id}`, () => reorder(o, o.restaurant_id))} /></View>)}</Card> : null}
      <SectionHead title="Popular restaurants near you" v="bodyB" action="View all" onAction={() => nav.navigate('Browse', {})} />
      {h.restaurants.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -PAD }} contentContainerStyle={{ paddingHorizontal: PAD, gap: 14 }}>{h.restaurants.map((r: any) => <RestaurantCard key={r.id} r={r} />)}</ScrollView> : <Empty icon="store-outline" title="No restaurants here yet" body="No restaurant delivers to this address. Try another address." action="Change address" onAction={() => { if (needLogin()) nav.navigate('Addresses'); }} />}
    </>; }}</Load>
    <Filter open={filter} onClose={() => setFilter(false)} value={{}} onApply={(f) => nav.navigate('Browse', { filter: f })} />
  </Screen></WithCart>;
}

// ---------- search and filter ----------
type F = { sort?: string; veg?: string; open?: string; free?: string; rating?: string; maxCost?: string };
function Filter({ open, onClose, value, onApply }: { open: boolean; onClose: () => void; value: F; onApply: (f: F) => void }) {
  const [f, setF] = useState<F>(value);
  useEffect(() => { if (open) setF(value); }, [open]);
  const pick = (k: keyof F, v: string) => () => setF({ ...f, [k]: f[k] === v ? undefined : v });
  const group = (k: keyof F, title: string, list: [string, string][]) => <View style={x.g8}><Txt v="bodyB">{title}</Txt><View style={[x.row, x.wrap, x.g8]}>{list.map(([v, l]) => <Pill key={v} text={l} on={f[k] === v} onPress={pick(k, v)} />)}</View></View>;
  return <Sheet open={open} onClose={onClose} title="Filter" footer={<View style={[x.row, x.g10]}><Btn title="Clear" kind="white" style={x.flex} onPress={() => setF({})} /><Btn title="Show restaurants" style={{ flex: 2 }} onPress={() => { onClose(); onApply(f); }} /></View>}>
    {group('sort', 'Sort by', [['rating', 'Rating'], ['time', 'Delivery time'], ['cost', 'Cost'], ['distance', 'Distance']])}{group('rating', 'Rating', [['4', '4.0 or more'], ['4.5', '4.5 or more']])}{group('maxCost', 'Cost for one', [['15000', 'Up to ₹150'], ['20000', 'Up to ₹200'], ['30000', 'Up to ₹300']])}
    {([['veg', 'Pure veg only'], ['open', 'Open now'], ['free', 'Free delivery']] as const).map(([k, l]) => <Tap key={k} role="checkbox" checked={f[k] === '1'} label={l} onPress={pick(k, '1')} style={[x.row, x.g12, { paddingVertical: 6 }]}><Check on={f[k] === '1'} /><Txt v="bodyM">{l}</Txt></Tap>)}
  </Sheet>;
}
const queryOf = (o: Record<string, any>) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
function Results({ q = '', category = '', filter }: { q?: string; category?: string; filter: F }) {
  const c = choice.use();
  const d = useData(`/restaurants?${queryOf({ q, category, ...filter })}&${nearQuery(c.address)}`);
  return <Load from={d}>{() => !d.data.restaurants.length && !d.data.dishes.length ? <Empty icon="magnify" title="Nothing found" body="Try another word or remove a filter." /> : <>
    {d.data.dishes.length ? <><Txt v="sub">Dishes</Txt><Card style={{ paddingVertical: 2 }}>{d.data.dishes.map((i: any, n: number) => <Tap key={i.id} label={i.name} onPress={() => nav.navigate('Item', { id: i.id })} style={[x.row, x.g12, { paddingVertical: 10 }, n < d.data.dishes.length - 1 && x.bb]}><Photo src={i.photo} w={48} /><View style={x.flex}><View style={[x.row, x.g6]}><Veg veg={i.is_veg} size={12} /><Txt raw v="bodyM" n={1} style={x.flex}>{i.name}</Txt></View><Txt raw v="small" c="text2" n={1}>{i.restaurant_name}</Txt></View><Txt raw v="bodyB" c="primary">{rs(i.price)}</Txt></Tap>)}</Card></> : null}
    {d.data.restaurants.length ? <><Txt v="sub">Restaurants</Txt>{d.data.restaurants.map((r: any) => <RestaurantCard key={r.id} r={r} wide />)}</> : null}
  </>}</Load>;
}
const FilterBtn = ({ f, onPress }: { f: F; onPress: () => void }) => { const n = Object.values(f).filter(Boolean).length; return <Tap onPress={onPress} label="Filter" style={[x.row, x.g6]}><Icon name="filter-variant" size={20} c="primary" /><Txt v="bodyM" c="primary">{n ? t('Filter ({n})', { n }) : 'Filter'}</Txt></Tap>; };
export function Browse() {
  const p = useRoute<any>().params ?? {};
  const [f, setF] = useState<F>(p.filter ?? {}), [open, setOpen] = useState(false);
  return <WithCart><Screen header={<Header title={p.category || 'All restaurants'} right={<FilterBtn f={f} onPress={() => setOpen(true)} />} />}><Bar /><Results category={p.category} filter={f} /><Filter open={open} onClose={() => setOpen(false)} value={f} onApply={setF} /></Screen></WithCart>;
}
export function SearchTab() {
  const p = useRoute<any>().params ?? {}, { token } = session.use();
  const [q, setQ] = useState(''), [f, setF] = useState<F>({}), [open, setOpen] = useState(false);
  const term = useDebounced(q.trim());
  useEffect(() => { if (p.term) setQ(p.term); }, [p.term, p.at]);
  const recent = useData<string[]>(token ? '/searches' : null);
  const active = Boolean(term) || Object.values(f).some(Boolean);
  return <WithCart tab><Screen safeBottom={false} header={<Header title="Search" back={false} right={<FilterBtn f={f} onPress={() => setOpen(true)} />} />}><Bar />
    <SearchBox value={q} onChange={setQ} placeholder="Search for “Pizza”, “Biryani”, “Burger”..." />
    {active ? <Results q={term} filter={f} /> : <>
      {recent.data?.length ? <><SectionHead title="Recent Searches" action="Clear" onAction={() => del('/searches').then(recent.reload, (e) => toast(e.message, 'error'))} /><View style={[x.row, x.wrap, x.g8]}>{recent.data.map((s) => <Pill key={s} text={s} onPress={() => setQ(s)} />)}</View></> : null}
      <Txt v="sub">Popular categories</Txt><View style={[x.row, x.wrap, x.g8]}>{CATS.map(([k, art, l]) => <Card key={k} pad={10} onPress={() => nav.navigate('Browse', { category: k })} style={[x.row, x.g8]}><Pic name={art} w={28} h={28} /><Txt v="bodyM">{l}</Txt></Card>)}</View></>}
    <Filter open={open} onClose={() => setOpen(false)} value={f} onApply={setF} />
  </Screen></WithCart>;
}
