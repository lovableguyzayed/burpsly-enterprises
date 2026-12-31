import path from 'node:path';
import { Router } from 'express';
import { bearer, needAdmin, permissions } from '../auth.ts';
import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { bad, choose, hashPassword, inr, notFound, parse, realDay, sha, whole } from '../lib.ts';
import { dropAdmin, dropUser, emit } from '../live.ts';
import { id as idSchema, schemas } from '../schemas.ts';
import { broadcast, logActivity, notify, notifyOwner } from '../services/messages.ts';
import * as orders from '../services/orders.ts';
import { findPayment, sendRefund } from '../services/payments.ts';
import { flag, defaults, getSettings, saveSettings } from '../services/settings.ts';
import { saveCoupon } from './partner.ts';

export const admin = Router();
const pid = (v: any) => parse(idSchema, v);
const day = realDay;
const search = (v: any) => '%' + String(v || '').trim().slice(0, 60).replace(/[\\%_#]/g, '') + '%';
const PAGE = 25;
/** Adds paging to a list. Every list query has a column count(*) over() named "full". */
async function list(req: any, sql: string, values: any[]) {
  const page = Math.min(whole(req.query.page) ?? 1, 1_000_000);
  const rows = await many(`${sql} limit ${PAGE} offset ${(page - 1) * PAGE}`, values);
  return { rows: rows.map(({ full, ...r }) => r), total: rows[0]?.full ?? 0, page, pages: Math.max(1, Math.ceil((rows[0]?.full ?? 0) / PAGE)) };
}
const log = (req: any, kind: string, text: string) => logActivity(pool, kind, text, req.admin.id);

admin.get('/admin/me', needAdmin(null), async (req, res) => {
  const role = req.admin.role;
  res.json({ ...req.admin, sample: Boolean(await flag('sample_data')), areas: role === 'super_admin' ? null : (permissions as any)[role] });
});

// ---------- dashboard ----------
// In all of these $1 is the last day and $2 the city or null.
const shown = `o.status <> 'payment_pending' and ($2::text is null or o.address->>'city' = $2)`;
const span = (at: string, days: number) => `o.${at} >= $1::date - ${days} and o.${at} < $1::date + 1`;
/** Delivered later than promised, or open for too long. Used for the number on the dashboard and for the list behind it. */
const late = async () => `(o.status not in ('cancelled','payment_pending') and coalesce(o.delivered_at, now()) > coalesce(o.confirmed_at, o.created_at) + (o.eta_max + ${Number((await getSettings()).delay_minutes)}) * interval '1 minute')`;
/** Orders for each hour or day (k), read once. Counting them again for every hour or day made the page slow. */
const per = (k: string, at: string, days: number) => `select ${k} k, count(*)::int n, count(distinct o.rider_id)::int riders, coalesce(sum(o.total) filter (where o.status = 'delivered'),0)::float revenue from orders o where ${shown} and ${span(at, days)} group by 1`;
admin.get('/admin/dashboard', needAdmin('dashboard'), async (req, res) => {
  const d = day(req.query.date) ?? (await one('select current_date d')).d, city = String(req.query.city || '') || null;
  const base = `from orders o where ${shown}`;
  const on = (n: number) => `o.created_at >= $1::date - ${n} and o.created_at < $1::date - ${n} + 1`;
  const isLate = await late();
  const kpi = (n: number) => one(`select count(*)::int orders, count(distinct o.rider_id)::int riders, coalesce(sum(o.total) filter (where o.status = 'delivered'),0)::float revenue,
      count(*) filter (where o.status = 'confirmed')::int pending, count(*) filter (where ${isLate})::int delayed, count(*) filter (where o.status = 'cancelled')::int cancelled,
      (select count(distinct p.restaurant_id)::int from order_parts p join orders o on o.id = p.order_id where ${shown} and ${on(n)}) restaurants ${base} and ${on(n)}`, [d, city]);
  const tickets = (n: number) => one(`select count(*) filter (where role = 'customer' and kind <> 'feedback')::int complaints, count(*) filter (where role = 'rider')::int rider_issues from tickets t where t.created_at >= $1::date - ${n} and t.created_at < $1::date - ${n} + 1`, [d]);
  const [now, before, t0, t1, hours, live, cities, activity, week, counts, places] = await Promise.all([
    kpi(0), kpi(1), tickets(0), tickets(1),
    many(`select h, coalesce(t.n,0) total, coalesce(e.n,0) delivered, coalesce(c.n,0) cancelled, coalesce(e.revenue,0) revenue from generate_series(0,23) h
      left join (${per('extract(hour from o.created_at)::int', 'created_at', 0)}) t on t.k = h left join (${per('extract(hour from o.delivered_at)::int', 'delivered_at', 0)}) e on e.k = h left join (${per('extract(hour from o.cancelled_at)::int', 'cancelled_at', 0)}) c on c.k = h order by h`, [d, city]),
    many(`select o.id, o.no, o.status, o.total, o.created_at, o.rider_id, coalesce(nullif(u.name,''),'Customer') customer, (select count(*)::int from order_parts p where p.order_id = o.id) restaurants, exists (select 1 from order_parts p where p.order_id = o.id and p.status = 'accepted') accepted
      from orders o join users u on u.id = o.user_id where o.status not in ('payment_pending','delivered','cancelled') and ($1::text is null or o.address->>'city' = $1) order by o.id desc limit 5`, [city]),
    many(`select o.address->>'city' city, count(*)::int n ${base} and ${on(0)} group by 1 order by 2 desc`, [d, city]),
    many('select id, kind, text, created_at from activity order by id desc limit 5'),
    many(`select to_char(x,'YYYY-MM-DD') as day, coalesce(t.n,0) orders, coalesce(t.riders,0) riders, coalesce(r.n,0) restaurants, coalesce(t.revenue,0) revenue from generate_series($1::date - 6, $1::date, interval '1 day') x
      left join (${per('o.created_at::date', 'created_at', 6)}) t on t.k = x::date
      left join (select o.created_at::date k, count(distinct p.restaurant_id)::int n from order_parts p join orders o on o.id = p.order_id where ${shown} and ${span('created_at', 6)} group by 1) r on r.k = x::date order by x`, [d, city]),
    badges(),
    // Jumps from one city to the next in the index, instead of reading every order.
    many(`with recursive c as ((select address->>'city' city from orders order by 1 limit 1) union all select (select address->>'city' from orders where address->>'city' > c.city order by 1 limit 1) from c where c.city is not null) select city from c where city <> ''`),
  ]);
  res.json({ date: d, now: { ...now, ...t0 }, before: { ...before, ...t1 }, hours, live, cities, activity, week, counts, places: places.map((p) => p.city) });
});
/** The same charts for the last 7 or 30 days. */
admin.get('/admin/dashboard/range', needAdmin('dashboard'), async (req, res) => {
  const d = day(req.query.date) ?? (await one('select current_date d')).d, city = String(req.query.city || '') || null, n = Number(req.query.days) === 30 ? 29 : 6;
  const [days, cities] = await Promise.all([
    many(`select to_char(x,'YYYY-MM-DD') as day, coalesce(t.n,0) total, coalesce(e.n,0) delivered, coalesce(c.n,0) cancelled, coalesce(e.revenue,0) revenue from generate_series($1::date - ${n}, $1::date, interval '1 day') x
      left join (${per('o.created_at::date', 'created_at', n)}) t on t.k = x::date left join (${per('o.delivered_at::date', 'delivered_at', n)}) e on e.k = x::date left join (${per('o.cancelled_at::date', 'cancelled_at', n)}) c on c.k = x::date order by x`, [d, city]),
    many(`select o.address->>'city' city, count(*)::int n from orders o where ${shown} and ${span('created_at', n)} group by 1 order by 2 desc`, [d, city]),
  ]);
  res.json({ days, cities });
});
const badges = () => one(`select (select count(*)::int from orders where status in ('confirmed','preparing','on_the_way','out_for_delivery')) orders, (select count(*)::int from notifications where user_id is null and not read) notifications, (select count(*)::int from tickets where status = 'open') support,
  (select count(*)::int from payouts where status = 'pending') payments, (select count(*)::int from refunds where status <> 'done') wallet`);
admin.get('/admin/badges', needAdmin(null), async (_req, res) => { res.json(await badges()); });
admin.get('/admin/activity', needAdmin('dashboard'), async (req, res) => { res.json(await list(req, `select a.*, b.name admin_name, count(*) over()::int as "full" from activity a left join admins b on b.id = a.admin_id order by a.id desc`, [])); });

// ---------- orders ----------
admin.get('/admin/orders', needAdmin('orders'), async (req, res) => {
  const q = search(String(req.query.q || '').replace(/^#?ORD/i, '')), typed = q.slice(1, -1);
  const status: Record<string, string> = { active: `o.status in ('confirmed','preparing','on_the_way','out_for_delivery')`, delivered: `o.status = 'delivered'`, cancelled: `o.status = 'cancelled'`, payment_pending: `o.status = 'payment_pending'`, no_rider: `o.status in ('confirmed','preparing') and o.rider_id is null`, pending: `o.status = 'confirmed'`, delayed: await late() };
  // Who and where the words fit is looked up first. Asking that for every single order made the search slow.
  const [people, places] = typed ? await Promise.all([many(`select id from users where role = 'customer' and (name ilike $1 or phone ilike $1)`, [q]), many('select id from restaurants where name ilike $1', [q])]) : [[], []];
  const values = [q, day(req.query.date), String(req.query.city || ''), people.map((u) => u.id), places.map((r) => r.id), /^\d{1,9}$/.test(typed) ? Number(typed) : null];
  res.json(await list(req, `select o.id, o.no, o.customer_no, o.status, o.total, o.payment_type, o.created_at, o.address->>'city' city, coalesce(nullif(u.name,''),'Customer') customer, u.phone, (select name from users where id = o.rider_id) rider,
      (select string_agg(r.name, ', ' order by p.id) from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = o.id) restaurants, count(*) over()::int as "full"
    from orders o join users u on u.id = o.user_id where ${choose(status, req.query.status) ?? 'true'} and ($1 = '%%' or o.user_id = any($4::bigint[]) or o.no::text like $1 or o.customer_no ilike $1
        or o.id in (select p.order_id from order_parts p where p.no = $6) or exists (select 1 from order_parts p where p.order_id = o.id and p.restaurant_id = any($5::bigint[])))
      and ($2::date is null or (o.created_at >= $2::date and o.created_at < $2::date + 1)) and ($3 = '' or o.address->>'city' = $3) order by o.id desc`, values));
});
admin.get('/admin/orders/:id', needAdmin('orders'), async (req, res) => { res.json(await orders.orderView(pid(req.params.id), 'admin')); });
const ordNo = async (id: number) => `#ORD${(await one('select no from orders where id = $1', [id]))?.no}`;
admin.post('/admin/orders/:id/cancel', needAdmin('orders'), async (req, res) => { const { reason } = parse(schemas.reason, req.body), id = pid(req.params.id); await findPayment(id).catch((e) => console.error('Payment check', id, e.message)); await orders.cancelOrder(id, 'admin', reason); await log(req, 'admin', `Order ${await ordNo(id)} cancelled by admin: ${reason}`); res.json({ ok: true }); });
admin.post('/admin/orders/:id/rider', needAdmin('orders'), async (req, res) => { await orders.assignRider(pid(req.params.id), pid(req.body?.riderId)); res.json({ ok: true }); });
admin.post('/admin/orders/:id/deliver', needAdmin('orders'), async (req, res) => { const id = pid(req.params.id); await orders.adminDeliver(id); await log(req, 'admin', `Order ${await ordNo(id)} completed by admin without a code`); res.json({ ok: true }); });

// ---------- riders ----------
admin.get('/admin/riders', needAdmin('riders'), async (req, res) => {
  const f: Record<string, string> = { online: 'r.online', offline: 'not r.online', unverified: 'not r.verified', blocked: 'u.blocked', free: `r.online and r.verified and not u.blocked and not exists (select 1 from orders o where o.rider_id = u.id and o.status not in ('delivered','cancelled'))` };
  res.json(await list(req, `select u.id, u.name, u.phone, u.email, u.photo, u.blocked, r.vehicle, r.plate, r.city, r.online, r.verified, r.located_at, (select count(*)::int from orders o where o.rider_id = u.id and o.status = 'delivered') deliveries, (select round(avg(rider),1) from ratings where rider_id = u.id) rating,
      (select coalesce(sum(amount),0)::float from ledger l where l.rider_id = u.id and l.kind in ('cash_collected','cash_deposit')) cash, (select count(*)::int from rider_documents d where d.user_id = u.id and d.status = 'pending') pending_docs, count(*) over()::int as "full"
    from users u join riders r on r.user_id = u.id where ${choose(f, req.query.status) ?? 'true'} and ($1 = '%%' or u.name ilike $1 or u.phone ilike $1 or r.plate ilike $1 or r.city ilike $1) order by u.id desc`, [search(req.query.q)]));
});
admin.get('/admin/riders/:id', needAdmin('riders'), async (req, res) => {
  const id = pid(req.params.id);
  const r = await one(`select u.id, u.name, u.phone, u.email, u.photo, u.blocked, u.created_at, r.vehicle, r.plate, r.city, r.online, r.verified, r.lat, r.lng, r.located_at, (select coalesce(sum(amount) filter (where kind in ('delivery_earning','bonus','payout','payout_reversal')),0)::float from ledger where rider_id = u.id) balance, (select coalesce(sum(amount) filter (where kind in ('cash_collected','cash_deposit')),0)::float from ledger where rider_id = u.id) cash from users u join riders r on r.user_id = u.id where u.id = $1`, [id]);
  if (!r) throw notFound('Rider not found');
  res.json({ ...r, documents: await many('select id, type, status, created_at from rider_documents where user_id = $1 order by type', [id]), orders: await many('select id, no, status, total, rider_fee, created_at from orders where rider_id = $1 order by id desc limit 10', [id]) });
});
const taken = (e: any): never => { throw e.code === '23505' ? bad('This mobile number or email is already registered') : e; };
admin.post('/admin/riders', needAdmin('riders'), async (req, res) => {
  const b = parse(schemas.rider, req.body);
  const id = await transaction(async (tx) => {
    const u = await one(`insert into users (role, name, phone, email, blocked) values ('rider',$1,$2,$3,$4) returning id`, [b.name, b.phone, b.email ?? null, b.blocked], tx);
    await tx.query('insert into riders (user_id, vehicle, plate, city, verified) values ($1,$2,$3,$4,$5)', [u.id, b.vehicle, b.plate, b.city, b.verified]);
    return u.id;
  }).catch(taken);
  await log(req, 'rider', `New rider ${b.name} registered`);
  res.json({ id });
});
admin.put('/admin/riders/:id', needAdmin('riders'), async (req, res) => {
  const b = parse(schemas.rider, req.body), id = pid(req.params.id);
  // A delivered order does not count, also when the rider never tapped "done".
  if (b.blocked && (await one(`select 1 from orders where rider_id = $1 and status not in ('delivered','cancelled') limit 1`, [id]))) throw bad('This rider has an active order. Give it to another rider first.');
  await transaction(async (tx) => {
    const old = await one('select verified from riders where user_id = $1 for update', [id], tx);
    if (!(await one(`update users set name=$2, phone=$3, email=$4, blocked=$5 where id=$1 and role='rider' returning id`, [id, b.name, b.phone, b.email ?? null, b.blocked], tx))) throw notFound('Rider not found');
    await tx.query('update riders set vehicle=$2, plate=$3, city=$4, verified=$5, online = online and $5 and not $6 where user_id=$1', [id, b.vehicle, b.plate, b.city, b.verified, b.blocked]);
    if (b.blocked) { await tx.query('delete from sessions where user_id = $1', [id]); tx.after(() => dropUser(id)); }
    else if (b.verified !== old.verified) { await notify(tx, id, b.verified ? 'rider_verified' : 'rider_on_hold'); tx.after(() => emit(`user:${id}`, 'account')); }
  }).catch(taken);
  res.json({ id });
});
admin.get('/admin/documents/:id', needAdmin('riders'), async (req, res) => {
  const d = await one('select file from rider_documents where id = $1', [pid(req.params.id)]);
  if (!d) throw notFound();
  res.sendFile(path.join(config.uploadDir, 'private', d.file));
});
admin.post('/admin/documents/:id', needAdmin('riders'), async (req, res) => {
  if (!['approved', 'rejected'].includes(req.body?.status)) throw bad('Please choose approve or reject');
  await transaction(async (tx) => {
    const d = await one('update rider_documents set status = $2 where id = $1 returning user_id', [pid(req.params.id), req.body.status], tx);
    if (!d) throw notFound();
    if (req.body.status === 'rejected') await notify(tx, d.user_id, 'document_rejected', {}, { screen: 'documents' });
    tx.after(() => emit(`user:${d.user_id}`, 'account'));
  });
  res.json({ ok: true });
});
admin.post('/admin/riders/:id/cash', needAdmin('wallet'), async (req, res) => {
  const id = pid(req.params.id), amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount <= 0) throw bad('Please enter an amount');
  await transaction(async (tx) => {
    if (!(await one('select 1 from riders where user_id = $1 for update', [id], tx))) throw notFound('Rider not found');
    const { n } = await one(`select coalesce(sum(amount),0)::float n from ledger where rider_id = $1 and kind in ('cash_collected','cash_deposit')`, [id], tx);
    if (amount > n) throw bad(`This rider holds only ${inr(n)}`);
    await tx.query(`insert into ledger (rider_id, kind, amount, note) values ($1,'cash_deposit',$2,'Cash handed in')`, [id, -amount]);
  });
  await log(req, 'payout', `Cash of ${inr(amount)} received from a rider`);
  res.json({ ok: true });
});

// ---------- restaurants ----------
admin.get('/admin/restaurants', needAdmin('restaurants'), async (req, res) => {
  const f: Record<string, string> = { open: 'restaurant_open(r)', closed: 'not restaurant_open(r)', waiting: 'not r.approved' };
  res.json(await list(req, `select r.id, r.code, r.name, r.logo, r.phone, r.city, r.address, r.state, r.pincode, r.lat, r.lng, r.cuisines, r.approved, r.is_open, restaurant_open(r) open_now, r.commission_pct, r.gstin, r.fssai, u.name owner_name, u.phone owner_phone, (select round(avg(food),1) from restaurant_ratings x where x.restaurant_id = r.id) rating,
      (select count(*)::int from order_parts p where p.restaurant_id = r.id and p.status = 'delivered') orders, (select coalesce(sum(amount),0)::float from ledger l where l.restaurant_id = r.id) balance, count(*) over()::int as "full"
    from restaurants r join users u on u.id = r.owner_id where ${choose(f, req.query.status) ?? 'true'} and ($1 = '%%' or r.name ilike $1 or r.code ilike $1 or r.city ilike $1 or u.phone ilike $1 or u.name ilike $1) order by r.id desc`, [search(req.query.q)]));
});
const saveRestaurant = async (req: any, rid: number | null) => {
  const b = parse(schemas.restaurant, req.body);
  const old = rid ? await one('select approved, owner_id from restaurants where id = $1', [rid]) : null;
  if (rid && !old) throw notFound('Restaurant not found');
  const id = await transaction(async (tx) => {
    const owner = (await one(`select id from users where role = 'owner' and phone = $1`, [b.owner_phone], tx)) ?? (await one(`insert into users (role, name, phone) values ('owner',$1,$2) returning id`, [b.owner_name, b.owner_phone], tx));
    const v = [owner.id, b.name, b.phone, b.address, b.city, b.state, b.pincode, b.lat, b.lng, b.cuisines, b.approved, b.commission_pct ?? null];
    if (rid) {
      await tx.query('update restaurants set owner_id=$1,name=$2,phone=$3,address=$4,city=$5,state=$6,pincode=$7,lat=$8,lng=$9,cuisines=$10,approved=$11,commission_pct=$12 where id=$13', [...v, rid]);
      if (owner.id === old.owner_id) await tx.query('update users set name = $2 where id = $1', [owner.id, b.owner_name]);
      if (b.approved !== old.approved) await notify(tx, owner.id, b.approved ? 'restaurant_approved' : 'restaurant_on_hold', { name: b.name });
      tx.after(() => emit(`user:${owner.id}`, 'account'));
      return rid;
    }
    const r = await one(`insert into restaurants (owner_id,name,phone,address,city,state,pincode,lat,lng,cuisines,approved,commission_pct,code) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'REST' || (123456 + (select count(*) from restaurants) + floor(random()*800000))::int) returning id`, v, tx);
    await tx.query('insert into opening_hours (restaurant_id, day) select $1, d from generate_series(0,6) d', [r.id]);
    return r.id;
  });
  if (!rid) await log(req, 'restaurant', `New restaurant "${b.name}" registered`);
  else if (b.approved && !old.approved) await log(req, 'restaurant', `Restaurant "${b.name}" approved`);
  return { id };
};
admin.post('/admin/restaurants', needAdmin('restaurants'), async (req, res) => { res.json(await saveRestaurant(req, null)); });
admin.put('/admin/restaurants/:id', needAdmin('restaurants'), async (req, res) => { res.json(await saveRestaurant(req, pid(req.params.id))); });

// ---------- customers ----------
admin.get('/admin/customers', needAdmin('customers'), async (req, res) => {
  res.json(await list(req, `select u.id, u.name, u.phone, u.email, u.photo, u.blocked, u.created_at, (select count(*)::int from orders o where o.user_id = u.id and o.status = 'delivered') orders, (select coalesce(sum(total),0)::float from orders o where o.user_id = u.id and o.status = 'delivered') spent, (select coalesce(sum(points),0)::int from points_ledger p where p.user_id = u.id) points, count(*) over()::int as "full"
    from users u where u.role = 'customer' and ${req.query.status === 'blocked' ? 'u.blocked' : 'true'} and ($1 = '%%' or u.name ilike $1 or u.phone ilike $1 or u.email ilike $1) order by u.id desc`, [search(req.query.q)]));
});
admin.get('/admin/customers/:id', needAdmin('customers'), async (req, res) => {
  const id = pid(req.params.id), u = await one(`select id, name, phone, email, photo, blocked, created_at from users where id = $1 and role = 'customer'`, [id]);
  if (!u) throw notFound('Customer not found');
  res.json({ ...u, addresses: await many('select label, line, city, pincode from addresses where user_id = $1 and not deleted', [id]), orders: await many('select id, no, status, total, created_at from orders where user_id = $1 order by id desc limit 15', [id]) });
});
admin.post('/admin/customers/:id/block', needAdmin('customers'), async (req, res) => {
  const id = pid(req.params.id), blocked = Boolean(req.body?.blocked);
  const u = await one(`update users set blocked = $2 where id = $1 and role = 'customer' returning name, phone`, [id, blocked]);
  if (!u) throw notFound('Customer not found');
  if (blocked) { await pool.query('delete from sessions where user_id = $1', [id]); dropUser(id); }
  await log(req, 'user', `Customer ${u.name || u.phone} ${blocked ? 'blocked' : 'unblocked'}`);
  res.json({ ok: true });
});

// ---------- menu ----------
admin.get('/admin/menu', needAdmin('menu'), async (req, res) => {
  const f: Record<string, string> = { active: 'i.active', inactive: 'not i.active', veg: 'i.is_veg', nonveg: 'not i.is_veg' };
  res.json(await list(req, `select i.id, i.name, i.description, i.photos[1] photo, i.price, i.is_veg, i.active, i.highlighted, c.name category, r.name restaurant, count(*) over()::int as "full" from items i join categories c on c.id = i.category_id join restaurants r on r.id = i.restaurant_id
    where not i.deleted and ${choose(f, req.query.status) ?? 'true'} and ($1 = '%%' or i.name ilike $1 or c.name ilike $1 or r.name ilike $1) order by r.name, c.position, i.position`, [search(req.query.q)]));
});
admin.patch('/admin/menu/:id', needAdmin('menu'), async (req, res) => {
  const i = await one('update items set active = $2 where id = $1 and not deleted returning name, active', [pid(req.params.id), Boolean(req.body?.active)]);
  if (!i) throw notFound('Item not found');
  await log(req, 'restaurant', `Item "${i.name}" switched ${i.active ? 'on' : 'off'} by admin`);
  res.json(i);
});

// ---------- payments ----------
admin.get('/admin/payouts', needAdmin('payments'), async (req, res) => {
  const st = ['pending', 'paid', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : null;
  res.json(await list(req, `select p.id, p.amount, p.kind, p.status, p.reference, p.created_at, p.done_at, coalesce(r.name, u.name) name, case when r.id is null then 'Rider' else 'Restaurant' end as who, b.type, b.holder, b.account_no, b.ifsc, b.upi_id, count(*) over()::int as "full"
    from payouts p join bank_accounts b on b.id = p.bank_account_id left join restaurants r on r.id = p.restaurant_id left join users u on u.id = p.rider_id where ($2::text is null or p.status = $2) and ($1 = '%%' or coalesce(r.name, u.name) ilike $1 or p.reference ilike $1) order by p.status = 'pending' desc, p.id desc`, [search(req.query.q), st]));
});
admin.post('/admin/payouts/:id', needAdmin('payments'), async (req, res) => {
  const id = pid(req.params.id), paid = req.body?.status === 'paid', note = String(req.body?.reference || '').trim().slice(0, 100);
  if (!paid && req.body?.status !== 'rejected') throw bad('Please choose paid or rejected');
  if (note.length < 3) throw bad(paid ? 'Please enter the bank reference number' : 'Please enter a reason');
  await transaction(async (tx) => {
    const p = await one(`update payouts set status = $2, reference = $3, done_at = now() where id = $1 and status = 'pending' returning *`, [id, paid ? 'paid' : 'rejected', note], tx);
    if (!p) throw bad('This payout is already closed');
    if (!paid) await tx.query(`insert into ledger (restaurant_id, rider_id, payout_id, kind, amount, note) values ($1,$2,$3,'payout_reversal',$4,'Payout returned')`, [p.restaurant_id, p.rider_id, p.id, p.amount]);
    const about = [paid ? 'payout_paid' : 'payout_rejected', { amount: inr(p.amount), ref: note, reason: note }, { screen: 'payouts' }] as const;
    if (p.rider_id) await notify(tx, p.rider_id, ...about); else await notifyOwner(tx, p.restaurant_id, ...about);
    await logActivity(tx, 'payout', `Payout of ${inr(p.amount)} ${paid ? 'paid' : 'rejected'}`, req.admin.id);
  });
  res.json({ ok: true });
});
admin.post('/admin/settle', needAdmin('payments'), async (_req, res) => { res.json({ created: await orders.settle(true) }); });
admin.get('/admin/payments', needAdmin('payments'), async (req, res) => {
  res.json({ ...(await list(req, `select p.id, p.provider, p.amount, p.status, p.provider_payment_id, p.created_at, p.paid_at, o.id order_id, o.no, coalesce(nullif(u.name,''),'Customer') customer, count(*) over()::int as "full" from payments p join orders o on o.id = p.order_id join users u on u.id = o.user_id where ($1 = '%%' or o.no::text ilike $1 or u.name ilike $1 or p.provider_payment_id ilike $1) order by p.id desc`, [search(req.query.q)])),
    summary: await one(`select coalesce(sum(amount) filter (where status = 'paid'),0)::float online, coalesce(sum(amount) filter (where status = 'cod_collected'),0)::float cash, (select coalesce(-sum(amount),0)::float from ledger where kind = 'commission') commission, (select coalesce(sum(amount),0)::float from payouts where status = 'pending') pending from payments`) });
});

// ---------- wallet and refunds ----------
admin.get('/admin/refunds', needAdmin('wallet'), async (req, res) => {
  const st = ['pending', 'done', 'failed'].includes(String(req.query.status)) ? String(req.query.status) : null;
  res.json(await list(req, `select f.*, o.no, coalesce(nullif(u.name,''),'Customer') customer, count(*) over()::int as "full" from refunds f join orders o on o.id = f.order_id join users u on u.id = o.user_id where ($2::text is null or f.status = $2) and ($1 = '%%' or o.no::text ilike $1 or u.name ilike $1) order by f.id desc`, [search(req.query.q), st]));
});
admin.post('/admin/refunds/:id/retry', needAdmin('wallet'), async (req, res) => { await sendRefund(pid(req.params.id)); res.json({ ok: true }); });
admin.get('/admin/cash', needAdmin('wallet'), async (req, res) => {
  res.json(await list(req, `select * from (select u.id, u.name, u.phone, sum(l.amount)::float cash, count(*) over()::int as "full" from ledger l join users u on u.id = l.rider_id where l.kind in ('cash_collected','cash_deposit') and ($1 = '%%' or u.name ilike $1 or u.phone ilike $1) group by u.id having sum(l.amount) > 0) x order by cash desc`, [search(req.query.q)]));
});

// ---------- offers ----------
admin.get('/admin/offers', needAdmin('offers'), async (req, res) => {
  res.json(await list(req, `select c.*, r.name restaurant, (select count(*)::int from coupon_uses u where u.coupon_id = c.id) used, count(*) over()::int as "full" from coupons c left join restaurants r on r.id = c.restaurant_id where c.user_id is null and ($1 = '%%' or c.code ilike $1 or c.title ilike $1 or r.name ilike $1) order by c.id desc`, [search(req.query.q)]));
});
const rest = async (v: any) => { if (v && !(await one('select 1 from restaurants where id = $1', [v]))) throw bad('Restaurant not found'); return v ?? null; };
admin.post('/admin/offers', needAdmin('offers'), async (req, res) => { const b = parse(schemas.coupon, req.body); res.json(await saveCoupon(b, await rest(b.restaurant_id), null, false)); });
admin.put('/admin/offers/:id', needAdmin('offers'), async (req, res) => { const b = parse(schemas.coupon, req.body); res.json(await saveCoupon(b, await rest(b.restaurant_id), pid(req.params.id), false)); });
admin.delete('/admin/offers/:id', needAdmin('offers'), async (req, res) => {
  const id = pid(req.params.id);
  if (await one('select 1 from orders where coupon_id = $1', [id])) throw bad('This offer was already used. Switch it off instead.');
  await pool.query('delete from coupons where id = $1', [id]);
  res.json({ ok: true });
});

// ---------- notifications ----------
admin.get('/admin/inbox', needAdmin('notifications'), async (req, res) => { res.json(await list(req, `select *, count(*) over()::int as "full" from notifications where user_id is null order by id desc`, [])); });
admin.post('/admin/inbox/read', needAdmin(null), async (_req, res) => { await pool.query('update notifications set read = true where user_id is null and not read'); emit('admin', 'activity'); res.json({ ok: true }); });
admin.get('/admin/campaigns', needAdmin('notifications'), async (req, res) => { res.json(await list(req, `select c.*, a.name admin, count(*) over()::int as "full" from campaigns c left join admins a on a.id = c.admin_id order by c.id desc`, [])); });
admin.post('/admin/campaigns', needAdmin('notifications'), async (req, res) => {
  const b = parse(schemas.campaign, req.body);
  const sent = await transaction(async (tx) => { const n = await broadcast(tx, b.audience, b.title, b.body); await tx.query('insert into campaigns (audience, title, body, sent_to, admin_id) values ($1,$2,$3,$4,$5)', [b.audience, b.title, b.body, n, req.admin.id]); return n; });
  res.json({ sent });
});

// ---------- support ----------
admin.get('/admin/tickets', needAdmin('support'), async (req, res) => {
  const st: Record<string, string> = { open: `t.status = 'open'`, answered: `t.status = 'answered'`, resolved: `t.status = 'resolved'`, complaints: `t.role = 'customer' and t.kind <> 'feedback'`, rider_issues: `t.role = 'rider'` };
  res.json(await list(req, `select t.*, coalesce(nullif(u.name,''), '+91 ' || t.phone) name, o.no order_no, (select body from messages m where m.ticket_id = t.id order by id desc limit 1) last, count(*) over()::int as "full" from tickets t left join users u on u.id = t.user_id left join orders o on o.id = t.order_id
    where ${choose(st, req.query.status) ?? 'true'} and ($1 = '%%' or t.subject ilike $1 or u.name ilike $1 or t.phone ilike $1 or o.no::text ilike $1) order by t.status = 'open' desc, t.updated_at desc`, [search(req.query.q)]));
});
admin.get('/admin/tickets/:id', needAdmin('support'), async (req, res) => {
  const t = await one(`select t.*, coalesce(nullif(u.name,''), '+91 ' || t.phone) name, u.email, o.no order_no from tickets t left join users u on u.id = t.user_id left join orders o on o.id = t.order_id where t.id = $1`, [pid(req.params.id)]);
  if (!t) throw notFound('Request not found');
  res.json({ ...t, messages: await many('select id, sender, sender_name, body, created_at from messages where ticket_id = $1 order by id', [t.id]) });
});
admin.post('/admin/tickets/:id/reply', needAdmin('support'), async (req, res) => {
  const id = pid(req.params.id), { body } = parse(schemas.message, req.body);
  await transaction(async (tx) => {
    const t = await one(`update tickets set status = 'answered', updated_at = now() where id = $1 returning *`, [id], tx);
    if (!t) throw notFound('Request not found');
    if (!t.user_id) throw bad('This person is not signed in. Please call the number instead.');
    await tx.query(`insert into messages (ticket_id, sender, sender_name, body) values ($1,'admin','Burpsly Support',$2)`, [id, body]);
    await notify(tx, t.user_id, 'ticket_reply', { body }, { screen: 'ticket', id });
    tx.after(() => emit(`user:${t.user_id}`, 'ticket', { id }));
  });
  res.json({ ok: true });
});
admin.post('/admin/tickets/:id/status', needAdmin('support'), async (req, res) => {
  if (!['open', 'resolved'].includes(req.body?.status)) throw bad('Please choose a status');
  const t = await one('update tickets set status = $2, updated_at = now() where id = $1 returning user_id', [pid(req.params.id), req.body.status]);
  if (t?.user_id) emit(`user:${t.user_id}`, 'ticket', { id: Number(req.params.id) });
  res.json({ ok: true });
});

// ---------- reports ----------
admin.get('/admin/reports', needAdmin('reports'), async (req, res) => {
  const to = day(req.query.to) ?? (await one('select current_date d')).d, from = day(req.query.from) ?? (await one('select ($1::date - 29) d', [to])).d;
  if (from > to) throw bad('The start date must be before the end date');
  if ((await one('select $2::date - $1::date n', [from, to])).n > 366) throw bad('Please choose up to one year');
  const w = `o.created_at >= $1::date and o.created_at < $2::date + 1 and o.status <> 'payment_pending'`;
  const [sum, days, restaurants, items, customers] = await Promise.all([
    one(`select count(*)::int orders, count(*) filter (where status = 'delivered')::int delivered, count(*) filter (where status = 'cancelled')::int cancelled, coalesce(sum(total) filter (where status = 'delivered'),0)::float revenue, coalesce(sum(discount) filter (where status = 'delivered'),0)::float discounts, coalesce(sum(rider_fee) filter (where status = 'delivered'),0)::float rider_cost,
      (select coalesce(-sum(l.amount),0)::float from ledger l join orders o on o.id = l.order_id where l.kind = 'commission' and ${w}) commission from orders o where ${w}`, [from, to]),
    many(`select to_char(d,'YYYY-MM-DD') as day, count(o.id)::int orders, count(o.id) filter (where o.status = 'delivered')::int delivered, count(o.id) filter (where o.status = 'cancelled')::int cancelled, coalesce(sum(o.total) filter (where o.status = 'delivered'),0)::float revenue from generate_series($1::date, $2::date, interval '1 day') d left join orders o on o.created_at::date = d::date and o.status <> 'payment_pending' group by d order by d`, [from, to]),
    many(`select r.name, count(*)::int orders, sum(p.item_total)::float sales from order_parts p join orders o on o.id = p.order_id join restaurants r on r.id = p.restaurant_id where p.status = 'delivered' and ${w} group by r.id order by 3 desc limit 10`, [from, to]),
    many(`select i.name, r.name restaurant, sum(i.qty)::int qty, sum(i.qty * i.unit_price)::float sales from order_items i join order_parts p on p.id = i.part_id join orders o on o.id = p.order_id join restaurants r on r.id = p.restaurant_id where p.status = 'delivered' and ${w} group by 1, 2 order by 3 desc limit 10`, [from, to]),
    one(`select count(distinct user_id)::int active, count(distinct user_id) filter (where not exists (select 1 from orders x where x.user_id = o.user_id and x.created_at < $1::date))::int first_time from orders o where ${w}`, [from, to]),
  ]);
  res.json({ from, to, ...sum, days, restaurants, items, customers });
});

// ---------- settings and admins ----------
admin.get('/admin/settings', needAdmin('settings'), async (_req, res) => { res.json(await getSettings()); });
const limits: Record<string, [number, number]> = { commission_pct: [0, 50], delivery_fee_share_pct: [0, 100], accept_minutes: [1, 60], offer_seconds: [10, 120], rider_radius_km: [1, 50], settlement_hour: [0, 23], delay_minutes: [0, 120], reward_points: [1, 100000] };
admin.put('/admin/settings', needAdmin('settings'), async (req, res) => {
  const patch: any = {};
  for (const [k, v] of Object.entries(req.body ?? {})) {
    if (!(k in defaults)) continue;
    const n = Number(v), [lo, hi] = limits[k] ?? [0, 100_000_00];
    if (v === '' || !Number.isFinite(n) || n < lo || n > hi || (!k.endsWith('_pct') && !Number.isInteger(n))) throw bad(`Please check: ${k.replace(/_/g, ' ')} (${lo} to ${hi})`);
    patch[k] = n;
  }
  await saveSettings(patch);
  await log(req, 'admin', 'Platform settings changed');
  res.json(await getSettings());
});
admin.get('/admin/users', needAdmin('users'), async (req, res) => { res.json(await list(req, `select id, name, email, username, role, active, last_login_at, created_at, count(*) over()::int as "full" from admins where ($1 = '%%' or name ilike $1 or email ilike $1 or username ilike $1) order by id`, [search(req.query.q)])); });
const used = (e: any): never => { throw e.code === '23505' ? bad('This email or username is already in use') : e; };
admin.post('/admin/users', needAdmin('users'), async (req, res) => {
  const b = parse(schemas.admin, req.body);
  if (!b.password) throw bad('Please enter a password');
  const u = await one('insert into admins (name, email, username, role, active, password_hash) values ($1,$2,$3,$4,$5,$6) returning id', [b.name, b.email, b.username, b.role, b.active, await hashPassword(b.password)]).catch(used);
  await log(req, 'admin', `Admin user ${b.name} added`);
  res.json(u);
});
admin.put('/admin/users/:id', needAdmin('users'), async (req, res) => {
  const b = parse(schemas.admin, req.body), id = pid(req.params.id);
  if (id === req.admin.id && (!b.active || b.role !== 'super_admin')) throw bad('You cannot remove your own access');
  const u = await one('update admins set name=$2, email=$3, username=$4, role=$5, active=$6, password_hash=coalesce($7,password_hash) where id=$1 returning id', [id, b.name, b.email, b.username, b.role, b.active, b.password ? await hashPassword(b.password) : null]).catch(used);
  if (!u) throw notFound('User not found');
  // A new password ends every other login of this person. Only the one that is changing it stays.
  if (b.password || !b.active) { const mine = sha(bearer(req) ?? ''); await pool.query('delete from sessions where admin_id = $1 and token_hash <> $2', [id, mine]); dropAdmin(id, mine); }
  res.json(u);
});
admin.delete('/admin/users/:id', needAdmin('users'), async (req, res) => {
  const id = pid(req.params.id);
  if (id === req.admin.id) throw bad('You cannot remove your own access');
  await transaction(async (tx) => {
    await tx.query('update activity set admin_id = null where admin_id = $1', [id]);
    await tx.query('update campaigns set admin_id = null where admin_id = $1', [id]);
    if (!(await one('delete from admins where id = $1 returning id', [id], tx))) throw notFound('User not found');
    tx.after(() => dropAdmin(id));
  });
  res.json({ ok: true });
});
