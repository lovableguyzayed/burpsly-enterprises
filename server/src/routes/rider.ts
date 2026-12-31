import path from 'node:path';
import { Router } from 'express';
import { need } from '../auth.ts';
import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { airKm, bad, countTry, inr, notFound, parse, whole } from '../lib.ts';
import { emit } from '../live.ts';
import { id as idSchema, schemas } from '../schemas.ts';
import { notifyAdmin } from '../services/messages.ts';
import * as orders from '../services/orders.ts';
import { getSettings } from '../services/settings.ts';
import { receive, store } from './common.ts';

export const rider = Router();
rider.use('/rider', need('rider'));
const pid = (v: any) => parse(idSchema, v);

rider.get('/rider/home', async (req, res) => {
  const me = req.user.id;
  const r = await one('select online, verified, lat, lng from riders where user_id = $1', [me]);
  const s = await one(`select coalesce(sum(amount) filter (where created_at >= current_date),0)::int today from ledger where rider_id = $1 and kind = 'delivery_earning'`, [me]);
  const d = await one(`select count(*)::int total, count(*) filter (where delivered_at >= current_date)::int today from orders where rider_id = $1 and status = 'delivered'`, [me]);
  const f = await one(`select f.id, f.order_id, f.pickup_km, f.drop_km, f.fee, f.expires_at, greatest(0, extract(epoch from f.expires_at - now()))::float left_seconds from rider_offers f where f.rider_id = $1 and f.status = 'offered' and f.expires_at > now()`, [me]);
  let offer: any = null;
  if (f) {
    const v = await orders.orderView(f.order_id, 'public');
    const from = { lat: r.lat, lng: r.lng };
    const parts = orders.route(from, v.parts.filter((p: any) => orders.LIVE_PART.includes(p.status)).map((p: any) => ({ ...p, ...p.restaurant })));
    const full = await one(`select address, payment_type, total, (select name from users where id = o.user_id) customer from orders o where id = $1`, [f.order_id]);
    offer = { id: f.id, no: v.no, leftSeconds: f.left_seconds, totalSeconds: (await getSettings()).offer_seconds, pickupKm: f.pickup_km, dropKm: f.drop_km, fee: f.fee, cod: full.payment_type === 'cod', pickups: parts.map((p) => ({ name: p.name, address: p.address })), customer: full.customer || 'Customer', address: `${full.address.line}, ${full.address.city} - ${full.address.pincode}` };
  }
  res.json({ online: r.online, verified: r.verified, name: req.user.name, today: s.today, deliveries: d.total, deliveriesToday: d.today, active: await orders.riderActive(me), offer, unread: (await one('select count(*)::int n from notifications where user_id = $1 and not read', [me])).n });
});
rider.post('/rider/online', async (req, res) => {
  const { online } = parse(schemas.online, req.body);
  const r = await one('select verified, lat from riders where user_id = $1', [req.user.id]);
  if (online && !r.verified) throw bad('Your documents are being checked. You can go online after approval.');
  if (online && r.lat == null) throw bad('Please allow location to go online', 'NEED_LOCATION');
  if (!online && (await orders.riderActive(req.user.id))) throw bad('Please finish your active order first');
  await pool.query('update riders set online = $2 where user_id = $1', [req.user.id, online]);
  if (!online) await transaction(async (tx) => { const o = await one(`select id from rider_offers where rider_id = $1 and status = 'offered'`, [req.user.id], tx); if (o) tx.after(() => { orders.answerOffer(o.id, req.user.id, false).catch(() => {}); }); });
  emit('admin', 'activity');
  res.json({ online });
});
rider.post('/rider/location', async (req, res) => {
  const { lat, lng } = parse(schemas.location, req.body);
  // On a trial server the sample rider stays near the sample restaurants until a restaurant is set up near the tester.
  if (config.demo && !(await many('select lat, lng from restaurants where approved')).some((r) => airKm({ lat, lng }, r) <= 30)) return void res.json({ ok: true });
  await pool.query('update riders set lat = $2, lng = $3, located_at = now() where user_id = $1', [req.user.id, lat, lng]);
  const o = await one(`select o.id, o.user_id, o.share_token, array(select r.owner_id from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = o.id and p.status not in ('rejected','cancelled')) owners from orders o where rider_id = $1 and status not in ('delivered','cancelled')`, [req.user.id]);
  if (o) emit([`user:${o.user_id}`, `track:${o.share_token}`, ...o.owners.map((x: number) => `user:${x}`)], 'rider-location', { orderId: o.id, lat, lng });
  res.json({ ok: true });
});
rider.post('/rider/offers/:id/:answer', async (req, res) => {
  if (!['accept', 'reject'].includes(String(req.params.answer))) throw notFound();
  await orders.answerOffer(pid(req.params.id), req.user.id, req.params.answer === 'accept');
  res.json(await orders.riderActive(req.user.id));
});
rider.post('/rider/orders/:id/:action', async (req, res) => {
  const id = pid(req.params.id), me = req.user.id;
  switch (req.params.action) {
    case 'arrived': await orders.riderArrived(id, me, pid(req.body?.partId)); break;
    case 'picked': await orders.riderPicked(id, me, pid(req.body?.partId)); break;
    case 'reached': await orders.riderReached(id, me); break;
    case 'resend': await orders.resendDeliveryCode(id, me); break;
    case 'deliver': await orders.deliver(id, me, parse(schemas.code4, req.body).code); break;
    case 'done': await pool.query(`update orders set rider_done = true where id = $1 and rider_id = $2 and status = 'delivered'`, [id, me]); break;
    default: throw notFound();
  }
  res.json(await orders.riderActive(me));
});

rider.get('/rider/earnings', async (req, res) => {
  const by = ['day', 'week', 'month'].includes(String(req.query.by)) ? String(req.query.by) : 'week';
  const step = { day: '3 hours', week: '1 day', month: '1 week' }[by];
  const bars = await many(`with r as (select date_trunc($2, now()::timestamp) a, date_trunc($2, now()::timestamp) + ('1 ' || $2)::interval b)
    select to_char(d,'YYYY-MM-DD"T"HH24:MI') as at, coalesce((select sum(amount) from ledger l where l.rider_id = $1 and l.kind = 'delivery_earning' and l.created_at >= d and l.created_at < least(d + $3::interval, r.b)),0)::int amount from r, generate_series(r.a, r.b - interval '1 second', $3::interval) d order by d`, [req.user.id, by, step]);
  const s = await one(`select coalesce(sum(amount),0)::int total, count(*)::int deliveries from ledger where rider_id = $1 and kind = 'delivery_earning' and created_at >= date_trunc($2, now())`, [req.user.id, by]);
  res.json({ by, bars, ...s, rows: await many(`select l.id, l.amount, l.note, l.created_at, o.distance_km from ledger l left join orders o on o.id = l.order_id where l.rider_id = $1 and l.kind = 'delivery_earning' order by l.id desc limit 30`, [req.user.id]) });
});
rider.get('/rider/orders', async (req, res) => {
  const before = whole(req.query.before);
  const rows = await many(`select o.id, o.no, o.status, o.created_at, o.delivered_at, case when o.status = 'cancelled' then 0 else o.rider_fee end rider_fee, o.total, o.payment_type, coalesce(nullif(u.name,''),'Customer') customer, o.address->>'city' city,
      (select string_agg(r.name, ', ' order by p.id) from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = o.id and p.status <> 'rejected') restaurants
    from orders o join users u on u.id = o.user_id where o.rider_id = $1 and ($2::bigint is null or o.id < $2) order by o.id desc limit 30`, [req.user.id, before]);
  res.json({ rows, next: rows.length === 30 ? rows[29].id : null });
});
rider.get('/rider/orders/:id', async (req, res) => {
  if (!(await one('select 1 from orders where id = $1 and rider_id = $2', [pid(req.params.id), req.user.id]))) throw notFound('Order not found');
  res.json(await orders.orderView(Number(req.params.id), 'rider'));
});

const wallet = (id: number, db?: any) => one(`select coalesce(sum(amount) filter (where kind in ('delivery_earning','bonus','payout','payout_reversal')),0)::float balance, coalesce(sum(amount) filter (where kind in ('cash_collected','cash_deposit')),0)::float cash from ledger where rider_id = $1`, [id], db);
rider.get('/rider/wallet', async (req, res) => {
  res.json({ ...(await wallet(req.user.id)), min: (await getSettings()).min_withdrawal,
    rows: await many('select id, kind, amount, note, created_at from ledger where rider_id = $1 order by id desc limit 60', [req.user.id]),
    payouts: await many('select id, amount, status, reference, created_at from payouts where rider_id = $1 order by id desc limit 20', [req.user.id]) });
});
rider.post('/rider/withdraw', async (req, res) => {
  const b = parse(schemas.withdraw, req.body), s = await getSettings();
  if (b.amount < s.min_withdrawal) throw bad(`The smallest withdrawal is ${inr(s.min_withdrawal)}`);
  await transaction(async (tx) => {
    await tx.query('select user_id from riders where user_id = $1 for update', [req.user.id]);
    if (!(await one('select 1 from bank_accounts where id = $1 and user_id = $2 and not deleted', [b.bank_account_id, req.user.id], tx))) throw bad('Please choose a bank account');
    const w = await wallet(req.user.id, tx);
    if (b.amount > w.balance) throw bad('The amount is more than your balance');
    // Customer cash that is not handed in yet stays covered by the balance.
    if (b.amount > w.balance - w.cash) throw bad('Please hand in the collected cash first');
    await orders.createPayout(tx, { rider_id: req.user.id }, b.bank_account_id, b.amount, 'withdrawal');
    await notifyAdmin(tx, 'Withdrawal request', `Rider ${req.user.name}: ${inr(b.amount)}`, { page: 'payments' });
  });
  res.json({ ok: true });
});
rider.get('/rider/profile', async (req, res) => {
  res.json({ ...(await one(`select u.id, u.name, u.phone, u.email, u.photo, u.language, r.vehicle, r.plate, r.city, r.verified, (select round(avg(rider),1) from ratings where rider_id = u.id) rating, (select count(rider)::int from ratings where rider_id = u.id) rating_count from users u join riders r on r.user_id = u.id where u.id = $1`, [req.user.id])), documents: await many('select type, status, created_at from rider_documents where user_id = $1', [req.user.id]) });
});
rider.put('/rider/vehicle', async (req, res) => {
  const v = parse(schemas.vehicle, req.body);
  await pool.query('update riders set vehicle = $2, plate = $3, city = $4 where user_id = $1', [req.user.id, v.vehicle, v.plate, v.city]);
  res.json({ ok: true });
});
/** Identity papers are private: they are stored outside the public folder and only admins and the rider can open them. */
rider.post('/rider/documents/:type', async (req, res) => {
  const type = String(req.params.type);
  if (!['licence', 'rc', 'aadhaar', 'insurance'].includes(type)) throw notFound();
  countTry(`upload:${req.user.id}`, 200, 60 * 60_000, 'Too many photos. Please try again after one hour.');
  await receive(req, res);
  const name = await store(req.file?.buffer, 'private');
  await pool.query(`insert into rider_documents (user_id, type, file) values ($1,$2,$3) on conflict (user_id, type) do update set file = $3, status = 'pending', created_at = now()`, [req.user.id, type, name]);
  await transaction((tx) => notifyAdmin(tx, 'Rider document uploaded', `${req.user.name}: ${type}`, { page: 'riders', id: req.user.id }));
  res.json({ ok: true });
});
rider.get('/rider/documents/:type', async (req, res) => {
  const d = await one('select file from rider_documents where user_id = $1 and type = $2', [req.user.id, String(req.params.type)]);
  if (!d) throw notFound();
  res.sendFile(path.join(config.uploadDir, 'private', d.file));
});
