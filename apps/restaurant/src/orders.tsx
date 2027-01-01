import { Bar, Box, Btn, call, Card, color, dateTime, day, Empty, get, Header, Icon, LinkText, Load, MapBox, nav, Otp, Photo, PickSheet, plainDay, post, Round, rs, Screen, SearchBox, Sheet, showOnMap, Skel, Stick, t, typed, Tag, Tap, time, toast, Txt, useAction, useData, useDebounced, useLive, useSecondsTo, x, type Color, type Marker } from '@burpsly/mobile';
import { useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GreenPage, NoOutlet, rejectOrder, roadKm, TopTitle, useOutlets } from './parts';

// ---------- small parts of both pages ----------
const LOOK: Record<string, [string, Color, Color]> = { new: ['New', 'primary', 'fresh'], accepted: ['Accepted', 'primary', 'fresh'], preparing: ['Preparing', 'brown', 'cook'], ready: ['Ready', 'primary', 'fresh'], picked_up: ['Picked up', 'blue', 'blueSoft'], delivered: ['Delivered', 'primary', 'fresh'], rejected: ['Rejected', 'error', 'pinkSoft'], cancelled: ['Cancelled', 'error', 'pinkSoft'] };
const StatusTag = ({ s, white }: { s: string; white?: boolean }) => <Tag text={LOOK[s][0]} c={LOOK[s][1]} bg={white ? 'white' : LOOK[s][2]} style={{ alignSelf: 'center' }} />;
const today = (d: any) => day(d, true) === day(Date.now(), true);
/** Only the time for today, with the date for older orders. */
const when = (d: any) => (today(d) ? time(d) : dateTime(d, false));
const two = (n: number) => String(n).padStart(2, '0');

/** One step after another. The next button stands where the last one was, so a second tap of an impatient finger must not press it. */
function useSteps() {
  const { busy, run } = useAction(), quiet = useRef(0);
  return { busy, run: (name: string, fn: () => Promise<unknown>) => { if (Date.now() >= quiet.current) run(name, async () => { await fn(); quiet.current = Date.now() + 800; }); } };
}
/** Time left to answer, as a clock and as a bar that turns red near the end. */
function TimeLeft({ until, all, track = 'line' }: { until: string; all: number | null; track?: Color }) {
  const s = useSecondsTo(until), part = all ? Math.min(1, s / all) : 1, hot = part < 0.25;
  return <View style={{ gap: 5 }}><View style={x.between}><Txt c={hot ? 'error' : 'text'}>Time left to accept</Txt><Txt raw v="t14B" c={hot ? 'error' : 'text'}>{`${s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)}`}</Txt></View>
    <View style={{ height: 7, borderRadius: 4, backgroundColor: color[track], overflow: 'hidden' }}><View style={{ height: 7, borderRadius: 4, width: `${part * 100}%`, backgroundColor: hot ? '#D92D20' : color.action }} /></View></View>;
}
/** "6 min left" until the food should be ready. It goes on by itself. */
function MinutesLeft({ by, v }: { by: string; v: 't14B' | 't22' }) {
  const [, again] = useState(0);
  useEffect(() => { const id = setInterval(() => again((n) => n + 1), 10_000); return () => clearInterval(id); }, []);
  const ms = new Date(by).getTime() - Date.now(), late = ms <= 0;
  const over = Math.max(1, Math.floor(-ms / 60_000));
  return <Txt v={v} c={late ? 'error' : 'amber'}>{!late ? t('{n} min left', { n: Math.ceil(ms / 60_000) }) : over < 60 ? t('{n} min late', { n: over }) : t('{n} h late', { n: Math.floor(over / 60) })}</Txt>;
}
/** The dishes, large enough to read while cooking. */
const extras = (l: { options: string[]; note: string }) => [l.options.join(', '), l.note].filter(Boolean).join(' • ');
const Ticket = ({ lines }: { lines: { name: string; qty: number; options: string[]; note: string }[] }) => <View style={{ backgroundColor: color.ticket, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 12, gap: 4 }}>{lines.slice(0, 8).map((l, i) => <View key={i} style={[x.top, { gap: 9 }]}><Txt raw v="t16B" style={{ minWidth: 28 }}>{`${l.qty} ×`}</Txt><View style={x.flex}><Txt raw v="t16">{l.name}</Txt>{extras(l) ? <Txt raw v="t13" c="text2">{extras(l)}</Txt> : null}</View></View>)}{lines.length > 8 ? <Txt v="t13S" c="primary">{t('{n} more items', { n: lines.length - 8 })}</Txt> : null}</View>;

/** The restaurant types the code that the rider reads out. */
function PickupCode({ part, base, onClose, onDone }: { part: { id: number; arrived: boolean } | null; base: string; onClose: () => void; onDone: (order: any) => void }) {
  const [code, setCode] = useState(''), [error, setError] = useState<string | null>(null), { busy, run } = useAction();
  useEffect(() => { setCode(''); setError(null); }, [part?.id]);
  const check = () => run('verify', async () => { try { onDone(await post(`${base}/orders/${part!.id}/verify-pickup`, { code })); toast('The rider is confirmed. Hand over the food.'); } catch (e: any) { setError(e.message); setCode(''); } }); // a sheet covers the messages of the page, so the error stands here
  return <Sheet open={Boolean(part)} onClose={onClose} title="Verify pickup code" footer={<Btn tall title="Verify" busy={Boolean(busy)} disabled={code.length < 4} onPress={check} />}>
    <Txt v="t15" c="text2">{part?.arrived ? 'Ask the rider for the 4-digit code and enter it here.' : 'The rider gets the 4-digit code after arriving here. Ask for it then.'}</Txt>
    <Otp length={4} value={code} onChange={(s) => { setError(null); setCode(s); }} onDone={check} error={Boolean(error)} />{error ? <Txt c="error">{error}</Txt> : null}</Sheet>;
}
const Confirmed = () => <View style={[x.row, x.g10, x.flex]}><Icon name="check-circle" size={26} c="success" /><Txt v="t14B" c="primary" style={x.flex}>The rider is confirmed. Hand over the food.</Txt></View>;

// ---------- all orders ----------
const TABS: [string, string][] = [['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['completed', 'Done']];
const NONE: Record<string, [string, string, string]> = {
  new: ['clipboard-text-clock-outline', 'No new orders right now', 'Keep the app open. Your phone rings when an order comes.'],
  preparing: ['silverware-fork-knife', 'No order is being prepared', 'Orders that you accept appear here.'],
  ready: ['clipboard-check-outline', 'No order is ready', 'Orders that wait for the rider appear here.'],
  completed: ['clipboard-check-outline', 'No completed orders today', 'Delivered orders appear here.'],
};
const Segments = ({ value, counts, onChange }: { value: string; counts: Record<string, number>; onChange: (k: string) => void }) => <View style={[x.row, { backgroundColor: color.white, borderWidth: 1, borderColor: color.edge, borderRadius: 12, padding: 4 }]} accessibilityRole="tablist">{TABS.map(([k, label]) => { const on = k === value, n = k === 'completed' ? 0 : counts[k]; return <Tap key={k} role="tab" selected={on} label={n ? `${t(label)}, ${n}` : label} onPress={() => onChange(k)} style={[x.row, x.center, { flexGrow: 1, height: 46, borderRadius: 9, gap: 4, paddingHorizontal: 4 }, on && { backgroundColor: color.tint }]}>
  <Txt v="bodyB" c={on ? 'primary' : 'text2'} n={1}>{label}</Txt>{n ? <View style={{ backgroundColor: color.primary, borderRadius: 9, paddingHorizontal: 6 }}><Txt raw v="tiny" c="white">{String(n)}</Txt></View> : null}</Tap>; })}</View>;
const Waiting = () => <>{[0, 1, 2].map((n) => <Box key={n} style={x.g10}><Skel w="45%" /><Skel w="70%" /><Skel h={52} /><Skel h={46} /></Box>)}</>;

export function OrdersTab() {
  const { d: outlets, outlet, base } = useOutlets(), p = useRoute<any>().params ?? {};
  const [picked, setPicked] = useState<{ tab: string; at?: number }>({ tab: 'new' }), [search, setSearch] = useState(false), [q, setQ] = useState(''), [verify, setVerify] = useState<any>(null);
  const tab = p.tab && p.at !== picked.at ? p.tab : picked.tab, setTab = (k: string) => setPicked({ tab: k, at: p.at });
  const term = useDebounced(q.trim()), path = base ? `${base}/orders?${term ? '' : `tab=${tab}&`}q=${encodeURIComponent(term)}` : null;
  const d = useData(path, { live: ['order'], every: 30_000 });
  const [more, setMore] = useState<{ path: string | null; list: any[]; next: number | null }>({ path: null, list: [], next: null });
  const extra = more.path === path ? more : { list: [], next: d.data?.next ?? null };
  const [counts, setCounts] = useState<Record<string, number> | null>(null); // stay while another tab loads
  useEffect(() => { if (d.data) setCounts(d.data.counts); }, [d.data]);
  useEffect(() => setCounts(null), [base]);
  const { busy, run } = useSteps(), older = useAction(); // older orders load on their own, the buttons of the orders stay ready
  if (!outlet) return <NoOutlet d={outlets} />;
  const load = () => { if (extra.next && !older.busy) older.run('more', async () => { const r = await get(`${path}&before=${extra.next}`); setMore({ path, list: [...extra.list, ...r.orders], next: r.next }); }); };
  const act = (o: any, k: string, done: string) => run(`${k}${o.id}`, async () => { await post(`${base}/orders/${o.id}/${k}`); toast(done); await d.reload(); });
  const reject = (o: any) => run(`reject${o.id}`, async () => { if (await rejectOrder(base!, o.id)) await d.reload(); });
  const next = (o: any) => {
    const off = Boolean(busy), main = (k: string, title: string, icon: string | undefined, done: string) => <Btn tall icon={icon} title={title} style={x.flex} busy={busy === `${k}${o.id}`} disabled={off} onPress={() => act(o, k, done)} />;
    if (o.status === 'new') return <>{o.expires_at ? <TimeLeft until={o.expires_at} all={o.window} /> : null}<View style={[x.row, x.g10]}><Btn tall title="Reject" kind="orangeLine" busy={busy === `reject${o.id}`} disabled={off} onPress={() => reject(o)} />{main('accept', 'Accept', undefined, t('Order #{no} accepted', { no: o.no }))}</View></>;
    if (o.status === 'accepted' || o.status === 'preparing') return <>{o.ready_by ? <View style={[x.between, x.g8]}><Txt c="text2">{t('Ready by {time}', { time: time(o.ready_by) })}</Txt><MinutesLeft by={o.ready_by} v="t14B" /></View> : null}<View style={x.row}>{o.status === 'accepted' ? main('preparing', 'Mark as Preparing', 'silverware-fork-knife', 'Marked as preparing') : main('ready', 'Mark as Ready', 'check', 'Marked as ready')}</View></>;
    if (o.status !== 'ready') return null;
    return <>{o.rider ? <View style={[x.between, x.g8]}><Txt raw c="text2" style={{ flexShrink: 1 }}>{t('Rider: {name}', { name: o.rider.name })}</Txt><Txt v="t14B" c={o.arrived_at ? 'primary' : 'text'}>{o.arrived_at ? 'is here' : o.rider.minutes ? t('arrives in {n} min', { n: o.rider.minutes }) : 'on the way'}</Txt></View> : <Txt c="text2">Looking for a rider near you…</Txt>}
      {o.verified ? <Confirmed /> : <Btn tall kind="line" icon="shield-check-outline" title="Verify pickup code" disabled={off} onPress={() => setVerify({ id: o.id, arrived: Boolean(o.arrived_at) })} />}</>;
  };
  const card = (o: any) => <Box key={o.id} style={x.g12}><Tap label={t('Order #{no}', { no: o.no })} onPress={() => nav.navigate('Order', { id: o.id })} style={x.g10}><View style={[x.between, x.g8]}><View style={[x.row, x.g8, x.wrap, { flexShrink: 1 }]}><StatusTag s={o.status} /><Txt raw v="t17">{`#${o.no}`}</Txt></View><Txt raw v="t13" c="text2">{when(o.created_at)}</Txt></View>
    <View style={[x.between, x.g10]}><View style={x.flex}><Txt raw v="t15B">{typed(o.customer)}</Txt><Txt raw v="t13" c="text2" n={2}>{`${t('{km} km', { km: o.distance_km })} • ${typed(o.line)}`}</Txt></View><Txt raw v="t17">{rs(o.total)}</Txt></View><Ticket lines={o.lines ?? []} /></Tap>{next(o)}</Box>;
  const closed = tab === 'new' && !outlet.is_open, none = term ? ['magnify', 'Nothing found', 'Try another word.'] : closed ? ['store-off-outline', 'Your restaurant is closed', 'Open it on the Home page to receive orders.'] : NONE[tab] ?? NONE.new;
  return <><GreenPage cover={32} header={<TopTitle title="Orders" right={<Tap label={search ? 'Close' : 'Search'} onPress={() => { setSearch(!search); setQ(''); }}><Icon name={search ? 'close' : 'magnify'} size={26} c="white" /></Tap>} />} refresh={d} onEnd={load} style={{ paddingHorizontal: 14, paddingTop: 4 }}><Bar light />
    {search ? <SearchBox value={q} onChange={setQ} placeholder="Order number or customer" autoFocus /> : counts ?? d.data ? <Segments value={tab} counts={counts ?? d.data.counts} onChange={setTab} /> : d.error ? null : <View style={{ backgroundColor: color.white, borderWidth: 1, borderColor: color.edge, borderRadius: 12, height: 56, padding: 4, justifyContent: 'center' }}><Skel h={22} /></View>}
    <Load from={d} page wait={<Waiting />} offline="Your orders are safe. Please check the connection and try again.">{() => { const list = [...d.data.orders, ...extra.list.filter((o) => !d.data.orders.some((y: any) => y.id === o.id))]; return <>
      {list.length ? list.map(card) : <Empty page icon={none[0]} title={none[1]} body={none[2]} />}
      {extra.next ? <Btn kind="plain" title="Show more" busy={Boolean(older.busy)} onPress={load} /> : null}
      {tab === 'completed' && !term ? <View style={x.center}><LinkText title="Report of the last 7 days" v="bodyB" onPress={() => nav.navigate('Report')} /></View> : null}</>; }}</Load>
  </GreenPage><PickupCode part={verify} base={base!} onClose={() => setVerify(null)} onDone={() => { setVerify(null); d.reload(); }} /></>;
}

export function Report() {
  const { base } = useOutlets(), d = useData<any[]>(base ? `${base}/report` : null);
  return <Screen header={<Header green title="Order report" sub="Last 7 days" />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }}><Bar light /><Load from={d}>{() => <Card style={{ paddingVertical: 4 }}><View style={[x.row, x.bb, { paddingVertical: 10 }]}>{['Day', 'Orders', 'Delivered', 'Lost', 'Sales'].map((h, i) => <Txt key={h} v="smallB" c="text2" style={[{ flex: i === 4 ? 1.4 : 1 }, i > 0 && x.textR]}>{h}</Txt>)}</View>{d.data!.map((r, i) => <View key={r.day} style={[x.row, { paddingVertical: 11 }, i < d.data!.length - 1 && x.bb]}>{[plainDay(r.date), r.orders, r.delivered, r.lost, rs(r.sales)].map((v, n) => <Txt key={n} raw v={n ? 'body' : 'bodyM'} style={[{ flex: n === 4 ? 1.4 : 1 }, n > 0 && x.textR]}>{String(v)}</Txt>)}</View>)}</Card>}</Load></Screen>;
}

// ---------- one order ----------
const TIMES = [10, 15, 20, 30, 45, 60, 90];
const Bill = ({ k, v }: { k: string; v: string }) => <View style={[x.between, x.g10, { paddingVertical: 5 }]}><Txt v="t15" c="text2">{k}</Txt><Txt raw v="t15B" c="text2">{v}</Txt></View>;
const Person = ({ icon, blue, name, sub, phone, line, children }: { icon: string; blue?: boolean; name: string; sub: string; phone?: string | null; line?: boolean; children?: React.ReactNode }) => <View style={[x.row, x.g12, { paddingVertical: 11 }, line && { borderTopWidth: 1, borderColor: '#EEF2F0' }]}><View style={[x.center, { width: 42, height: 42, borderRadius: 11, backgroundColor: blue ? color.blueSoft : color.tint }]}><Icon name={icon} size={22} c={blue ? 'blue' : 'primary'} /></View><View style={x.flex}><Txt raw v="t15B">{name}</Txt><Txt raw v="t13" c="text2">{sub}</Txt></View>{children}{phone ? <Tap label={t('Call {name}', { name })} onPress={() => call(phone)}><Round icon="phone" size={46} iconSize={22} /></Tap> : null}</View>;

export function Order() {
  const { id } = useRoute<any>().params, { base } = useOutlets();
  const d = useData(base ? `${base}/orders/${id}` : null, { live: ['order'], every: 20_000 }), { busy, run } = useSteps();
  const [pick, setPick] = useState(false), [minutes, setMinutes] = useState<number | null>(null), [verify, setVerify] = useState(false), [more, setMore] = useState(false), [at, setAt] = useState<any>(null);
  const o = d.data, p = o?.part;
  useLive('rider-location', (m) => { if (o && m.orderId === o.id) setAt(m); });
  useEffect(() => setAt(null), [o?.rider?.id]); // another rider took over: the last place belongs to the one before
  const act = (k: string, body?: object, done?: string) => run(k, async () => { d.setData(await post(`${base}/orders/${id}/${k}`, body)); if (done) toast(done); });
  const reject = () => run('reject', async () => { const r = await rejectOrder(base!, id); if (r) d.setData(r); });
  const isNew = p?.status === 'new', cooking = p?.status === 'accepted' || p?.status === 'preparing', ready = minutes ?? p?.prepMinutes ?? 20;
  const rider = o?.rider, pos = at ?? (rider?.lat != null ? rider : null);

  const head = () => { if (['rejected', 'cancelled'].includes(p.status)) return <Box tone="pinkSoft" style={{ borderColor: '#F4C2BC', gap: 4 }}><Txt v="t17" c="error">{p.status === 'rejected' ? 'You rejected this order' : 'This order was cancelled'}</Txt>{p.rejectReason || o.cancelReason ? <Txt raw c="text2">{t(p.rejectReason || o.cancelReason)}</Txt> : null}</Box>;
    const [label, value]: [string, any] = isNew ? ['Ready by', time(new Date(Date.now() + ready * 60_000))] : cooking ? ['Ready by', p.readyBy ? time(p.readyBy) : '–'] : p.status === 'ready' ? ['Ready since', time(p.readyAt)] : p.status === 'picked_up' ? ['Picked up at', time(p.pickedAt)] : ['Delivered at', when(o.times.delivered)];
    return <Box tone="tint" style={x.g12}><View style={[x.between, x.g10]}><View style={{ flexShrink: 1 }}><Txt c="text2">{label}</Txt><Txt raw v="t22">{value}</Txt></View>
      {isNew || cooking ? <View style={x.end}>{isNew ? <Txt v="t22" c="amber">{t('{n} min', { n: ready })}</Txt> : p.readyBy ? <MinutesLeft by={p.readyBy} v="t22" /> : null}<LinkText icon={null} v="bodyB" title="Change time" onPress={() => setPick(true)} /></View> : <Icon name={p.status === 'picked_up' ? 'moped' : 'check-circle'} size={34} c="primary" />}</View>
      {isNew && p.expiresAt ? <TimeLeft until={p.expiresAt} all={p.window} track="white" /> : null}</Box>; };

  const riderText = () => p.status === 'delivered' ? 'Rider' : p.pickedAt ? 'Rider, on the way to the customer' : p.arrivedAt ? 'Rider, at your restaurant' : p.riderMinutes ? t('Rider, arrives in {n} min', { n: p.riderMinutes }) : 'Rider, on the way to you';
  const steps = (): [string, string | null][] => [['Order received', o.createdAt], ['Order accepted', p.acceptedAt], ['Rider assigned', o.riderAssignedAt], ['Rider arrived at restaurant', p.arrivedAt], ['Order picked up', p.pickedAt], ['Order delivered', o.times.delivered]];
  const details = () => { const lost = ['rejected', 'cancelled'].includes(p.status), rows = steps().filter(([, v]) => v || !lost), live = !lost && p.status !== 'delivered';
    const marks: Marker[] = [{ id: 's', kind: 'store', lat: p.restaurant.lat, lng: p.restaurant.lng, label: t('Your Restaurant') }, { id: 'c', kind: 'drop', lat: o.address.lat, lng: o.address.lng }, ...(pos ? [{ id: 'r', kind: 'rider' as const, lat: pos.lat, lng: pos.lng }] : [])];
    const path = pos ? (p.status === 'picked_up' ? [pos, o.address] : [pos, p.restaurant, o.address]) : [p.restaurant, o.address], away = pos && live && !p.arrivedAt ? roadKm(pos, p.restaurant) : null, km = away != null && away <= 60 ? away : null;
    return <View style={[x.g12, { paddingTop: 12 }]}>
      <View style={[x.top, x.g10]}><View style={x.flex}><Txt v="t13" c="text2">Delivery Address</Txt><Txt raw v="t15">{`${typed(o.address.line)}, ${o.address.city}${o.address.state ? `, ${o.address.state}` : ''} - ${o.address.pincode}`}</Txt></View>{o.address.line !== 'Address removed' ? <Btn small kind="line" title="View on Map" style={{ minHeight: 44 }} onPress={() => showOnMap(o.address)} /> : null}</View>
      {live ? <MapBox markers={marks} path={path} style={{ height: 150, borderRadius: 10 }} /> : null}
      {rider ? <Txt raw v="t13" c="text2">{[`${t(rider.vehicle)} • ${rider.plate}`, rider.rating ? `★ ${rider.rating.toFixed(1)}` : '', km != null ? t('{km} km away', { km }) : ''].filter(Boolean).join(' • ')}</Txt> : null}
      <View style={x.g10}><Txt v="t13" c="text2">Order Status</Txt>{rows.map(([l, v]) => <View key={l} style={[x.row, x.g10]}><Icon name={v ? 'check-circle' : 'circle-outline'} size={18} c={v ? 'bright' : 'starOff'} /><Txt c={v ? 'text' : 'text2'} style={x.flex}>{l}</Txt>{v ? <Txt raw v="t13" c="text2">{when(v)}</Txt> : null}</View>)}</View></View>; };

  const body = () => <>{head()}
    <Box><Txt v="t17">Items</Txt>{p.items.map((i: any, n: number) => <View key={i.id} style={[x.row, x.g12, { paddingVertical: 11 }, n > 0 && { borderTopWidth: 1, borderColor: '#EEF2F0' }]}><Photo src={i.photo} name={i.name} w={48} /><View style={x.flex}><Txt raw v="t15B">{`${i.qty} × ${i.name}`}</Txt>{extras(i) ? <Txt raw v="t13" c="text2">{extras(i)}</Txt> : null}</View><Txt raw v="t15B">{rs(i.unitPrice * i.qty)}</Txt></View>)}
      {o.instructions ? <View style={[x.top, x.g8, { backgroundColor: color.creamSoft, borderRadius: 10, padding: 10, marginBottom: 6 }]}><Icon name="note-text-outline" size={20} c="amber" /><View style={x.flex}><Txt v="t13" c="text2">Order Note</Txt><Txt raw v="t15">{o.instructions}</Txt></View></View> : null}
      <Bill k="Packaging" v={rs(p.packagingFee)} /><Bill k="Delivery fee" v={rs(p.deliveryFee)} />{p.discount ? <Bill k="Your offer" v={`-${rs(p.discount)}`} /> : null}
      <View style={[x.between, x.g10, { borderTopWidth: 1, borderColor: color.edge, marginTop: 7, paddingTop: 11 }]}><Txt v="t18">Total</Txt><Txt raw v="t18">{rs(o.total)}</Txt></View>
      {o.shared ? <Txt v="t13" c="text2" style={x.mt8}>The customer also ordered from another restaurant. One rider brings everything together.</Txt> : null}</Box>
    <Box style={{ paddingVertical: 3 }}><Person icon="account-outline" name={typed(o.customer.name)} sub={`${t('{km} km', { km: p.distanceKm })} • ${typed(o.address.line)}, ${o.address.city}`} phone={o.customer.phone} />
      {rider ? <Person line blue icon="moped" name={typed(rider.name)} sub={t(riderText())} phone={rider.phone}><Tap label="Chat with the rider" onPress={() => nav.navigate('OrderChat', { id: p.id, title: rider.name })}><Round icon="message-text-outline" size={46} iconSize={22} /></Tap></Person> : cooking || p.status === 'ready' ? <View style={[x.row, x.g12, { paddingVertical: 11, borderTopWidth: 1, borderColor: '#EEF2F0' }]}><View style={[x.center, { width: 42, height: 42, borderRadius: 11, backgroundColor: color.blueSoft }]}><Icon name="moped" size={22} c="blue" /></View><Txt v="t15" c="text2" style={x.flex}>Looking for a rider near you…</Txt></View> : null}</Box>
    <Box style={{ paddingVertical: 4 }}><Tap label="Address and order status" onPress={() => setMore(!more)} style={[x.between, x.g10, { minHeight: 44 }]}><Txt v="t15B" style={x.flex}>Address and order status</Txt><Icon name={more ? 'chevron-up' : 'chevron-down'} size={22} c="text2" /></Tap>{more ? <View style={{ paddingBottom: 10 }}>{details()}</View> : null}</Box></>;

  const off = Boolean(busy), no = <Btn tall title="Reject" kind="orangeLine" busy={busy === 'reject'} disabled={off} onPress={reject} />;
  const main = (k: string, title: string, icon: string, done: string, more?: object) => <Btn tall icon={icon} title={title} style={x.flex} busy={busy === k} disabled={off} onPress={() => act(k, more, done)} />;
  const buttons = !p ? null : isNew ? <Stick>{no}{main('accept', 'Accept', 'check', t('Order #{no} accepted', { no: p.no }), { minutes: ready })}</Stick>
    : cooking ? <Stick>{p.arrivedAt ? null : no}{p.status === 'accepted' ? main('preparing', 'Mark as Preparing', 'silverware-fork-knife', 'Marked as preparing') : main('ready', 'Mark as Ready', 'check', 'Marked as ready')}</Stick>
    : p.status === 'ready' ? <Stick>{p.pickupVerified ? <Confirmed /> : <Btn tall icon="shield-check-outline" title="Verify pickup code" style={x.flex} disabled={off} onPress={() => setVerify(true)} />}</Stick> : null;
  return <><GreenPage alone cover={0} header={<Header green v="t23" title={p ? t('Order #{no}', { no: p.no }) : 'Order Details'} right={p ? <StatusTag white s={p.status} /> : undefined} />} refresh={d} footer={buttons} style={{ paddingHorizontal: 14, paddingTop: 14 }}><Bar light />
    <Load from={d} page offline="Your orders are safe. Please check the connection and try again." wait={<><Box><Skel w="50%" h={26} /></Box><Box style={x.g12}><Skel w="30%" /><Skel h={48} /><Skel h={48} /><Skel /></Box><Box style={x.g12}><Skel h={42} /><Skel h={42} /></Box></>}>{body}</Load></GreenPage>
    <PickSheet open={pick && (isNew || cooking)} onClose={() => setPick(false)} title="Ready in" value={isNew ? ready : undefined} options={[...new Set([...TIMES, ...(isNew ? [ready] : [])])].sort((a, b) => a - b).map((m) => ({ value: m, label: t('{n} minutes', { n: m }) }))} onPick={(m) => (isNew ? setMinutes(m) : act('ready-time', { minutes: m }, 'The ready time was changed'))} />
    <PickupCode part={verify && p?.status === 'ready' && !p.pickupVerified ? { id: p.id, arrived: Boolean(p.arrivedAt) } : null} base={base!} onClose={() => setVerify(false)} onDone={(r) => { setVerify(false); d.setData(r); }} /></>;
}
