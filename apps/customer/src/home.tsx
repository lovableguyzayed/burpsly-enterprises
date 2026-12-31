import { Badge, Bar, Bell, Box, Btn, Card, Check, color, copy, day, del, Empty, Header, Icon, items as itemsText, language, LinkText, Load, MAX_WIDTH, mins, nav, openTab, Photo, Pic, Pill, rs, Screen, SearchBox, SectionHead, session, Sheet, Skel, t, Tag, Tap, toast, Txt, type, unread, useAction, useData, useDebounced, Veg, x, type Color } from '@burpsly/mobile';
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

/** The offers, one at a time. Text and picture have a side of their own, so they never meet, however narrow the phone is. */
function Promo({ offers, w }: { offers: any[]; w: number }) {
  const [page, setPage] = useState(0), [h, setH] = useState(176), ref = useRef<any>(null), list = offers.slice(0, 4), step = w + 14;
  if (!list.length) return null;
  return <View style={x.g8}><ScrollView ref={ref} horizontal scrollEnabled={list.length > 1} showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" scrollEventThrottle={50} onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / step))} style={{ marginHorizontal: -14 }} contentContainerStyle={{ gap: 14, paddingHorizontal: 14 }}>
    {list.map((c, i) => { const l = offerLines(c), k = look(c), food = c.type === 'PERCENT', side = w * 0.46, ph = h * 1.5, pw = ph * 1.625; return <View key={c.id} onLayout={i ? undefined : (e) => setH(Math.round(e.nativeEvent.layout.height))} style={[x.row, { width: w, minHeight: 176, borderRadius: 16, backgroundColor: color[k.tone], overflow: 'hidden', alignItems: 'stretch' }]}>
      <View style={{ width: '54%', padding: 14, paddingRight: 0 }}>{l.flat ? <Tag text={l.flat} c="white" bg="primary" /> : null}<Txt raw v="t25" c="primary" style={x.mt4}>{l.big}</Txt><Txt raw>{[l.upTo, l.rule].filter(Boolean).join(' ')}</Txt>
        <View style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.primary, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 4, marginTop: 9, alignSelf: 'flex-start' }}><Txt raw v="t14B" c="primary" style={{ fontSize: Math.max(9, Math.min(type.t14B.fontSize, (w * 0.54 - 38) / (c.code.length * 0.69))) }}>{c.code}</Txt></View></View>
      <View style={{ width: '46%', overflow: 'hidden' }}>{food ? <Pic name="promoBiryani" w={pw} h={ph} style={{ position: 'absolute', left: (side - pw) * 0.62, top: (h - ph) * 0.12 }} /> : <Pic name={k.art} w={84} h={84} style={{ position: 'absolute', right: side / 2 - 42, top: 22 }} />}</View>
      <Btn mid icon="arrow-right" title="Order Now" onPress={() => useOffer(c)} style={{ position: 'absolute', right: 10, bottom: 10 }} /></View>; })}
  </ScrollView>{list.length > 1 ? <View style={[x.row, x.center, x.g6]}>{list.map((c, i) => <Tap key={c.id} label={t('Offer {n}', { n: i + 1 })} onPress={() => ref.current?.scrollTo({ x: i * step })}><View style={{ width: i === page ? 12 : 5, height: 5, borderRadius: 3, backgroundColor: i === page ? color.bright : '#CBD2CF' }} /></Tap>)}</View> : null}</View>;
}
const OfferCard = ({ c }: { c: any }) => { const l = offerLines(c), k = look(c); return <Tap label={`${l.big} ${l.rule}`} onPress={() => useOffer(c)} style={[{ backgroundColor: color[k.tone], borderRadius: 10, borderWidth: 1, borderColor: k.line, padding: 11, minHeight: 84, gap: 2, overflow: 'hidden' }, x.full]}>
  <Pic name={k.art} w={k.w * 1.3} h={k.h * 1.3} style={{ position: 'absolute', right: 12, bottom: 8 }} />{l.flat ? <Txt v="smallB">{l.flat}</Txt> : null}<Txt v="title">{l.big}</Txt>{l.upTo ? <Txt v="tiny" c="text2">{l.upTo}</Txt> : null}<Txt v="tiny" c="text2" style={{ maxWidth: '78%' }}>{l.rule}</Txt><View style={x.mt4}><Code code={c.code} /></View></Tap>; };

export function OffersTab() {
  const { address } = choice.use(), d = useData<any[]>(`/offers?near=1&${nearQuery(address)}`);
  return <WithCart tab><Screen safeBottom={false} header={<Header title="Offers" back={false} />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }}><Bar /><Load from={d}>{() => d.data!.length ? <><Txt c="text2">Tap an offer to copy its code. Then paste it in your cart.</Txt>{d.data!.map((c) => <OfferCard key={c.id} c={c} />)}</> : <Empty icon="tag-outline" title="No offers right now" body="Please look again later." />}</Load></Screen></WithCart>;
}

// ---------- restaurants ----------
export const RestaurantCard = ({ r }: { r: any }) => <Tap label={r.name} onPress={() => nav.navigate('Restaurant', { id: r.id })} style={{ backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: color.line, overflow: 'hidden' }}>
  <View><Photo src={r.cover} name={r.name} w="100%" h={140} r={0} />{r.rating != null ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Badge rating={r.rating} dark /></View> : null}{!r.open_now ? <View style={[x.center, { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17,26,33,0.72)', paddingVertical: 3 }]}><Txt v="tiny" c="white">Closed now</Txt></View> : null}</View>
  <View style={{ padding: 12, paddingTop: 10, gap: 1 }}><Txt raw v="sub" n={1}>{r.name}</Txt><Txt raw v="small" c="text2" n={1}>{r.cuisines.join(', ')}</Txt><Txt raw v="small" n={2}>{`${mins(r.eta)}${r.cost_for_one ? ` • ${t('{amount} for one', { amount: rs(r.cost_for_one) })}` : ''}${r.distance_km != null ? ` • ${t('{km} km', { km: r.distance_km })}` : ''}`}</Txt>{r.free_above != null ? <Txt v="small" c="primary">{t('Free delivery on orders above {amount}', { amount: rs(r.free_above) })}</Txt> : null}</View>
</Tap>;
/** A restaurant on the home page: its own offer on the cover, below everything that helps to choose. */
const Place = ({ r, offer }: { r: any; offer?: any }) => { const l = offer && offerLines(offer), sign = !r.open_now ? t('Closed now') : l ? (offer.type === 'PERCENT' && offer.max_discount ? t('{n}% OFF up to {amount}', { n: offer.value, amount: rs(offer.max_discount) }) : l.big) : null;
  return <Tap label={r.name} onPress={() => nav.navigate('Restaurant', { id: r.id })} style={{ backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: color.edge, overflow: 'hidden' }}>
    <View><Photo src={r.cover} name={r.name} w="100%" h={128} r={0} />{sign ? <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}><View style={{ alignSelf: 'flex-start', backgroundColor: r.open_now ? color.primary : 'rgba(17,26,33,0.86)', borderRadius: 6, paddingHorizontal: 9, paddingVertical: 4 }}><Txt raw v="t13S" c="white">{sign}</Txt></View></View> : null}</View>
    <View style={{ paddingHorizontal: 14, paddingVertical: 12 }}><View style={[x.top, x.g10]}><Txt raw v="t17" n={2} style={x.flex}>{r.name}</Txt>{r.rating != null ? <View style={[x.row, { gap: 3, backgroundColor: '#0B7F3F', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }]}><Icon name="star" size={15} c="white" /><Txt raw v="bodyB" c="white">{r.rating.toFixed(1)}</Txt></View> : null}</View>
      <Txt raw c="text2" n={1}>{r.cuisines.join(', ')}</Txt><View style={[x.top, x.g4]}><Icon name="clock-outline" size={16} style={{ marginTop: 2 }} /><Txt raw style={x.flex}>{[mins(r.eta), r.distance_km != null ? t('{km} km', { km: r.distance_km }) : '', r.delivery_fee ? t('{amount} delivery', { amount: rs(r.delivery_fee) }) : t('Free delivery')].filter(Boolean).join(' • ')}</Txt></View></View></Tap>; };

const CATS: [string, string, string][] = [['Popular', 'catPopular', 'Popular'], ['Top Rated', 'catTop', 'Top Rated'], ['Pure Veg', 'catVeg', 'Pure Veg'], ['Biryani', 'catBiryani', 'Biryani'], ['Pizza', 'catPizza', 'Pizza'], ['Burger', 'catBurger', 'Burger'], ['Desserts', 'catDesserts', 'Desserts']];
const Head = ({ title, onPress }: { title: string; onPress: () => void }) => <View style={[x.between, x.g10, x.mt8]}><Txt v="t17" style={x.flex}>{title}</Txt><LinkText icon={null} v="bodyB" title="View all" onPress={onPress} /></View>;
export function HomeTab() {
  const { token, user } = session.use(), c = choice.use(), { top } = useSafeAreaInsets(), { width } = useWindowDimensions(), hi = language.use() === 'hi';
  const d = useData(`/home?${nearQuery(c.address)}${token ? '' : '&guest=1'}`, { live: ['order'] }), h = d.data, w = Math.min(width, MAX_WIDTH) - 28;
  const { busy, run } = useAction(), points = h?.user?.points ?? user?.points ?? 0;
  useEffect(() => { if (h) unread.set(h.unread); }, [h]);
  if (!h && !d.error) return <Screen safeBottom={false} style={{ padding: 14, paddingTop: top + 18, gap: 14 }}><Bar /><Skel w="60%" h={26} /><Skel h={50} /><Skel h={150} /><Skel h={84} /><Skel h={210} /></Screen>;
  return <WithCart tab><Screen safeBottom={false} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }} style={{ padding: 14, paddingTop: top + 18 }}><Bar />
    <View style={[x.between, x.g10]}><View style={x.flex}><Txt c="text2">{user?.name ? t('Hi {name}! 👋', { name: user.name.split(' ')[0] }) : 'Hi! 👋'}</Txt><Txt v="t22" style={[{ maxWidth: 230 }, hi ? null : { lineHeight: Math.round(type.t22.fontSize * 1.27) }]}>What would you like to eat today?</Txt></View>
      <View style={[x.row, x.g8]}>{token ? <><Bell /><Tap label={t('GreenPoints: {n}', { n: points })} onPress={() => nav.navigate('Points')} style={[x.row, x.g4, { backgroundColor: color.tint, borderRadius: 10, paddingHorizontal: 11, minHeight: 40 }]}><Icon name="leaf" size={18} c="primary" /><Txt raw v="t14B" c="primary">{String(points)}</Txt></Tap></> : <Btn mid title="Sign in" onPress={() => nav.navigate('Login')} />}</View></View>
    <Tap label="Search" onPress={() => openTab('Search', { focus: Date.now() })} style={[x.row, x.g10, { borderWidth: 1, borderColor: color.border, borderRadius: 12, paddingHorizontal: 14, minHeight: 50, backgroundColor: '#fff', marginTop: 2 }]}><Icon name="magnify" size={24} c="text2" /><Txt c="text2" n={1} style={x.flex}>Search food or restaurant</Txt></Tap>
    <Load from={d} page>{() => !h.restaurants.length ? <Empty page icon="store-off-outline" title="No restaurant delivers here yet" body="Try another address. New restaurants join every week." action="Change address" actionIcon="map-marker-outline" onAction={() => { if (needLogin()) nav.navigate('Addresses'); }} /> : <>
      <Promo offers={h.offers} w={w} />
      <Box style={{ padding: 0 }}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 6, paddingVertical: 12, gap: 4, flexGrow: 1, justifyContent: 'space-between' }}>{CATS.map(([k, art, label]) => <Tap key={k} label={label} onPress={() => nav.navigate('Browse', { category: k })} style={{ width: 70, alignItems: 'center', gap: 5 }}><Pic name={art} w={40} h={40} style={{ borderRadius: 20 }} /><Txt v="t13" n={1}>{label}</Txt></Tap>)}</ScrollView></Box>
      {h.recent.length ? <><Head title="Order again" onPress={() => openTab('Orders')} /><Box style={{ paddingVertical: 3 }}>{h.recent.map((o: any, i: number) => <View key={`${o.id}-${o.restaurant_id}`} style={[x.row, x.g10, { paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderColor: '#EEF2F0' }]}><Tap label={o.name} onPress={() => nav.navigate('OrderDetails', { id: o.id })} style={[x.row, x.g10, x.flex]}><Photo src={o.photo} w={56} r={10} /><View style={x.flex}><Txt raw v="t15B" n={2}>{o.name}</Txt><Txt raw v="t13" c="text2">{[itemsText(o.items), rs(o.total), day(o.delivered_at)].map((v) => v.replaceAll(' ', '\u00A0')).join(' • ')}</Txt></View></Tap><Btn mid kind="line" icon={w < 320 ? undefined : 'refresh'} title="Reorder" style={{ borderColor: color.cta, flexShrink: 0 }} busy={busy === `${o.id}`} onPress={() => run(`${o.id}`, () => reorder(o, o.restaurant_id))} /></View>)}</Box></> : null}
      <Head title="Popular near you" onPress={() => nav.navigate('Browse', {})} />
      {h.restaurants.map((r: any) => <Place key={r.id} r={r} offer={h.offers.find((o: any) => o.restaurant_id === r.id)} />)}
    </>}</Load>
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
    {d.data.restaurants.length ? <><Txt v="sub">Restaurants</Txt>{d.data.restaurants.map((r: any) => <RestaurantCard key={r.id} r={r} />)}</> : null}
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
