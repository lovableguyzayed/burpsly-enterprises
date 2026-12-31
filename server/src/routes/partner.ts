import { Router } from 'express';
import { need, ownOutlet } from '../auth.ts';
import { many, one, pool, transaction, type Db } from '../db/pool.ts';
import { bad, choose, inr, notFound, parse, realDay, whole } from '../lib.ts';
import { id as idSchema, schemas } from '../schemas.ts';
import { logActivity, notifyAdmin } from '../services/messages.ts';
import * as orders from '../services/orders.ts';
import { getSettings } from '../services/settings.ts';

export const partner = Router();
partner.use('/partner', need('owner'));
partner.get('/partner/outlets', async (req, res) => { res.json(await many('select r.id, r.name, r.code, r.logo, r.city, r.is_open, r.approved, restaurant_open(r) open_now from restaurants r where owner_id = $1 order by id', [req.user.id])); });

const at = Router({ mergeParams: true });
partner.use('/partner/:rid', ownOutlet, at);
const pid = (v: any) => parse(idSchema, v);
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 1000) / 10 : null);
const EARN = `('order_earning','commission','delivery_fee','bonus')`;

// ---------- home ----------
// Today is not over yet: it is compared with yesterday up to the same time, a running week with the week before up to the same time.
at.get('/dashboard', async (req, res) => {
  const id = req.outlet.id;
  const [o, e, rating, latest, hours, top, views, unread] = await Promise.all([
    one(`select count(*) filter (where p.created_at >= current_date)::int today, count(*) filter (where p.created_at >= current_date - 1 and p.created_at < now() - interval '1 day')::int yesterday, count(*) filter (where p.status = 'new')::int pending
      from order_parts p join orders o on o.id = p.order_id where p.restaurant_id = $1 and o.status <> 'payment_pending'`, [id]),
    one(`select coalesce(sum(amount) filter (where created_at >= current_date),0)::float today, coalesce(sum(amount) filter (where created_at >= current_date - 1 and created_at < now() - interval '1 day'),0)::float yesterday from ledger where restaurant_id = $1 and kind in ${EARN}`, [id]),
    one('select round(avg(food),1) rating, count(*)::int n from restaurant_ratings where restaurant_id = $1', [id]),
    many(`select p.id, p.no, p.status, p.created_at, (p.item_total + p.packaging_fee + p.delivery_fee - p.discount) total, (select sum(qty)::int from order_items i where i.part_id = p.id) items
      from order_parts p join orders o on o.id = p.order_id where p.restaurant_id = $1 and p.status in ('new','accepted','preparing','ready') and o.status <> 'payment_pending'
      order by p.status = 'new' desc, case when p.status = 'new' then p.expires_at end, p.id desc limit 3`, [id]), // first the new order with the least time left, like in Orders
    many(`select extract(hour from created_at)::int h, count(*)::int n from order_parts where restaurant_id = $1 and created_at > now() - interval '30 days' and status not in ('rejected','cancelled') group by 1`, [id]),
    one(`select i.name, i.photo, sum(i.qty)::int n from order_items i join order_parts p on p.id = i.part_id where p.restaurant_id = $1 and p.created_at > now() - interval '30 days' and p.status not in ('rejected','cancelled') group by 1,2 order by 3 desc limit 1`, [id]),
    many(`select d::date as day, coalesce(v.views,0)::int n from generate_series(current_date - 14, current_date, interval '1 day') d left join restaurant_views v on v.day = d::date and v.restaurant_id = $1 order by 1`, [id]),
    one('select count(*)::int n from notifications where user_id = $1 and not read', [req.user.id]),
  ]);
  // Busiest two-hour window of the last 30 days
  const byHour = Array.from({ length: 24 }, (_, h) => hours.find((x) => x.h === h)?.n ?? 0);
  let peak: number | null = null;
  for (let h = 0; h < 23; h++) if (byHour[h] + byHour[h + 1] > (peak == null ? 0 : byHour[peak] + byHour[peak + 1])) peak = h;
  // Views are counted per day, so only full days are compared: the seven before today with the seven before those
  const seen = (from: number) => views.slice(from, from + 7).reduce((n, x) => n + x.n, 0);
  res.json({
    outlet: { id, name: req.outlet.name, code: req.outlet.code, logo: req.outlet.logo, isOpen: req.outlet.is_open, openNow: req.outlet.open_now, approved: req.outlet.approved },
    orders: { today: o.today, diff: o.today - o.yesterday, pending: o.pending }, earnings: { today: e.today, change: change(e.today, e.yesterday) }, rating: rating.rating, ratingCount: rating.n,
    latest, unread: unread.n, insights: { peak, byHour, top: top ?? null, views: seen(8), viewsChange: change(seen(7), seen(0)), viewsByDay: views.slice(8).map((x) => x.n) },
  });
});
at.post('/open', async (req, res) => {
  const open = Boolean(req.body?.open);
  if (open && !req.outlet.approved) throw bad('Your restaurant is waiting for approval');
  await pool.query('update restaurants set is_open = $2 where id = $1', [req.outlet.id, open]);
  if (open !== req.outlet.is_open) await logActivity(pool, 'restaurant', `Restaurant ${req.outlet.name} went ${open ? 'online' : 'offline'}`);
  res.json(await one('select r.is_open, restaurant_open(r) open_now from restaurants r where id = $1', [req.outlet.id]));
});
at.get('/insights', async (req, res) => {
  const id = req.outlet.id;
  const [hours, items, views, rates] = await Promise.all([
    many(`select extract(hour from created_at)::int h, count(*)::int n from order_parts where restaurant_id = $1 and created_at > now() - interval '30 days' and status not in ('rejected','cancelled') group by 1 order by 1`, [id]),
    many(`select i.name, i.photo, sum(i.qty)::int n, sum(i.qty * i.unit_price)::float amount from order_items i join order_parts p on p.id = i.part_id where p.restaurant_id = $1 and p.created_at > now() - interval '30 days' and p.status not in ('rejected','cancelled') group by 1,2 order by 3 desc limit 10`, [id]),
    many(`select to_char(d,'DD Mon') as day, d::date as date, coalesce(v.views,0)::int n from generate_series(current_date - 6, current_date, interval '1 day') d left join restaurant_views v on v.day = d::date and v.restaurant_id = $1 order by d`, [id]),
    one(`select count(*)::int total, count(*) filter (where status = 'delivered')::int delivered, count(*) filter (where status in ('rejected','cancelled'))::int lost, coalesce(avg(item_total) filter (where status = 'delivered'),0)::int average from order_parts where restaurant_id = $1 and created_at > now() - interval '30 days'`, [id]),
  ]);
  res.json({ byHour: Array.from({ length: 24 }, (_, h) => hours.find((x) => x.h === h)?.n ?? 0), items, views, ...rates });
});

// ---------- orders ----------
const PART_TABS: Record<string, string> = { new: `p.status = 'new'`, preparing: `p.status in ('accepted','preparing')`, ready: `p.status = 'ready'`, completed: `p.status in ('picked_up','delivered','rejected','cancelled')` };
/** Open orders come in one list, the one with the least time left first: the last minute of an order must not pass on a second page. */
const URGENT: Record<string, string> = { new: 'p.expires_at', preparing: 'p.ready_by', ready: 'p.ready_at' };
at.get('/orders', async (req, res) => {
  const tab = choose(PART_TABS, req.query.tab) ?? 'true', before = whole(req.query.before), open = Object.hasOwn(URGENT, String(req.query.tab)) ? String(req.query.tab) : null;
  const q = '%' + String(req.query.q || '').trim().replace(/[\\%_#]/g, '') + '%';
  const rows = await many(`select p.id, p.no, p.status, p.created_at, p.expires_at, p.ready_by, p.distance_km, (p.item_total + p.packaging_fee + p.delivery_fee - p.discount) total, coalesce(nullif(u.name,''),'Customer') customer,
      case when p.status in ('new','accepted','preparing','ready') then u.phone end phone, o.address->>'line' line, o.address->>'city' city, (select sum(qty)::int from order_items i where i.part_id = p.id) items, o.rider_id is not null has_rider,
      p.order_id, round(extract(epoch from p.expires_at - coalesce(o.confirmed_at, o.created_at)))::int "window", p.arrived_at, p.pickup_verified_at is not null verified,
      (select json_agg(json_build_object('name', i.name, 'qty', i.qty, 'options', i.options, 'note', i.note) order by i.id) from order_items i where i.part_id = p.id) lines
    from order_parts p join orders o on o.id = p.order_id join users u on u.id = o.user_id where p.restaurant_id = $1 and o.status <> 'payment_pending' and ${tab} and ($2::bigint is null or p.id < $2) and ($3 = '%%' or p.no::text ilike $3 or u.name ilike $3)
    order by ${open ? URGENT[open] + ', ' : ''}p.id desc limit ${open ? 200 : 30}`, [req.outlet.id, before, q]);
  const c = await one(`select count(*) filter (where p.status = 'new')::int as new, count(*) filter (where p.status in ('accepted','preparing'))::int preparing, count(*) filter (where p.status = 'ready')::int ready,
      count(*) filter (where p.status in ('picked_up','delivered') and p.created_at >= current_date)::int completed, count(*) filter (where p.created_at >= current_date)::int today
    from order_parts p join orders o on o.id = p.order_id where p.restaurant_id = $1 and o.status <> 'payment_pending'`, [req.outlet.id]);
  // Who collects the food, and when: only while the restaurant still waits for it.
  const waiting = [...new Set(rows.filter((r) => r.has_rider && ['accepted', 'preparing', 'ready'].includes(r.status)).map((r) => r.order_id))];
  const [riders, stops] = waiting.length ? await Promise.all([
    many('select o.id, u.name, r.lat, r.lng from orders o join users u on u.id = o.rider_id join riders r on r.user_id = u.id where o.id = any($1)', [waiting]),
    many('select p.id, p.order_id, p.status, p.arrived_at, r.lat, r.lng from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = any($1)', [waiting]),
  ]) : [[], []];
  const list = rows.map(({ order_id, ...r }) => { const rider = riders.find((x) => x.id === order_id); return { ...r, rider: rider ? { name: rider.name, minutes: orders.minutesTo(rider, stops.filter((s) => s.order_id === order_id), r.id) } : null }; });
  res.json({ orders: list, counts: c, next: !open && rows.length === 30 ? rows[29].id : null });
});
at.get('/report', async (req, res) => {
  const rows = await many(`select to_char(d,'DD Mon') as day, d::date as date, count(p.id)::int orders, count(p.id) filter (where p.status = 'delivered')::int delivered, count(p.id) filter (where p.status in ('rejected','cancelled'))::int lost, coalesce(sum(p.item_total) filter (where p.status = 'delivered'),0)::int sales
    from generate_series(current_date - 6, current_date, interval '1 day') d left join order_parts p on p.restaurant_id = $1 and p.created_at::date = d::date group by d order by d desc`, [req.outlet.id]);
  res.json(rows);
});

/** One restaurant sees only its own part of a shared order. */
async function partView(partId: number, rid: number) {
  const ref = await one(`select p.order_id from order_parts p join orders o on o.id = p.order_id where p.id = $1 and p.restaurant_id = $2 and o.status <> 'payment_pending'`, [partId, rid]);
  if (!ref) throw notFound('Order not found');
  const o = await orders.orderView(ref.order_id, 'owner');
  const part = o.parts.find((p: any) => p.id === partId);
  const total = part.itemTotal + part.packagingFee + part.deliveryFee - part.discount;
  const { parts, bill, payment, ...rest } = o;
  // The order may go on at another restaurant. A phone number is there only while this restaurant cooks, the rider only while the food of this one is or was theirs.
  if (!['new', 'accepted', 'preparing', 'ready'].includes(part.status)) rest.customer = { ...rest.customer, phone: null };
  if (['rejected', 'cancelled'].includes(part.status)) Object.assign(rest, { rider: null, riderAssignedAt: null });
  return { ...rest, part, total, shared: parts.length > 1, payment: { type: payment.type } };
}
at.get('/orders/:id', async (req, res) => { res.json(await partView(pid(req.params.id), req.outlet.id)); });
const minutes = (v: any) => { const m = Number(v); if (!Number.isInteger(m) || m < 5 || m > 180) throw bad('Choose a ready time from 5 to 180 minutes'); return m; };
at.post('/orders/:id/:action', async (req, res) => {
  const id = pid(req.params.id), me = req.user.id;
  await partView(id, req.outlet.id);
  switch (req.params.action) {
    case 'accept': await orders.acceptPart(id, me, req.body?.minutes == null ? undefined : minutes(req.body.minutes)); break;
    case 'reject': await orders.rejectPart(id, me, parse(schemas.reason, req.body).reason); break;
    case 'preparing': await orders.startPreparing(id, me); break;
    case 'ready': await orders.markReady(id, me); break;
    case 'ready-time': await orders.setReadyTime(id, me, minutes(req.body?.minutes)); break;
    case 'verify-pickup': await orders.verifyPickup(id, me, parse(schemas.code4, req.body).code); break;
    default: throw notFound();
  }
  res.json(await partView(id, req.outlet.id));
});

// ---------- menu ----------
at.get('/menu', async (req, res) => {
  const id = req.outlet.id;
  res.json({
    categories: await many('select c.*, (select count(*)::int from items i where i.category_id = c.id and not i.deleted) count from categories c where restaurant_id = $1 order by position, id', [id]),
    items: await many('select id, category_id, name, description, photos[1] photo, price, is_veg, active, highlighted, prep_minutes from items where restaurant_id = $1 and not deleted order by position, id', [id]),
  });
});
const duplicate = (e: any, msg: string): never => { throw e.code === '23505' ? bad(msg) : e; };
at.post('/categories', async (req, res) => {
  const c = parse(schemas.category, req.body);
  res.json(await one('insert into categories (restaurant_id, name, description, photo, position) values ($1,$2,$3,$4,(select coalesce(max(position),0)+1 from categories where restaurant_id = $1)) returning *', [req.outlet.id, c.name, c.description, c.photo ?? null]).catch((e) => duplicate(e, 'This category already exists')));
});
at.put('/categories/order', async (req, res) => {
  const { ids } = parse(schemas.order, req.body);
  await pool.query('update categories c set position = x.n from unnest($2::bigint[]) with ordinality x(id, n) where c.id = x.id and c.restaurant_id = $1', [req.outlet.id, ids]);
  res.json({ ok: true });
});
at.put('/categories/:id', async (req, res) => {
  const c = parse(schemas.category, req.body);
  const row = await one('update categories set name = $3, description = $4, photo = coalesce($5, photo) where id = $1 and restaurant_id = $2 returning *', [pid(req.params.id), req.outlet.id, c.name, c.description, c.photo ?? null]).catch((e) => duplicate(e, 'This category already exists'));
  if (!row) throw notFound('Category not found');
  res.json(row);
});
at.delete('/categories/:id', async (req, res) => {
  const id = pid(req.params.id);
  if (await one('select 1 from items where category_id = $1 and restaurant_id = $2 and not deleted', [id, req.outlet.id])) throw bad('Move or delete the items of this category first');
  await transaction(async (tx) => {
    // Deleted items stay in the database for old orders, so they need another home.
    const other = await one('select id from categories where restaurant_id = $1 and id <> $2 limit 1', [req.outlet.id, id], tx);
    if (other) await tx.query('update items set category_id = $2 where category_id = $1 and restaurant_id = $3', [id, other.id, req.outlet.id]);
    else if (await one('select 1 from items where category_id = $1', [id], tx)) throw bad('Create another category first');
    if (!(await one('delete from categories where id = $1 and restaurant_id = $2 returning id', [id, req.outlet.id], tx))) throw notFound('Category not found');
  });
  res.json({ ok: true });
});

async function saveItem(req: any, itemId: number | null) {
  const b = parse(schemas.item, req.body), rid = req.outlet.id;
  if (!(await one('select 1 from categories where id = $1 and restaurant_id = $2', [b.category_id, rid]))) throw bad('Please choose a category');
  return transaction(async (tx) => {
    const v = [rid, b.category_id, b.name, b.description, b.subtitle, b.photos, b.price, b.prep_minutes, b.is_veg, b.active, b.highlighted];
    const row = itemId ? await one('update items set category_id=$2,name=$3,description=$4,subtitle=$5,photos=$6,price=$7,prep_minutes=$8,is_veg=$9,active=$10,highlighted=$11 where restaurant_id=$1 and id=$12 and not deleted returning id', [...v, itemId], tx)
      : await one('insert into items (restaurant_id,category_id,name,description,subtitle,photos,price,prep_minutes,is_veg,active,highlighted,position) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,(select coalesce(max(position),0)+1 from items where restaurant_id = $1)) returning id', v, tx);
    if (!row) throw notFound('Item not found');
    await saveGroups(tx, row.id, b.groups);
    return row;
  });
}
export async function saveGroups(tx: Db, itemId: number, groups: any[]) {
  const old = await many(`select g.name, g.required, g.multiple, (select json_agg(json_build_object('name',o.name,'price',o.price) order by o.position) from options o where o.group_id = g.id) options from option_groups g where item_id = $1 order by position`, [itemId], tx);
  if (JSON.stringify(old.map((g) => [g.name, g.required, g.multiple, (g.options ?? []).map((o: any) => [o.name, o.price])])) === JSON.stringify(groups.map((g) => [g.name, g.required, g.multiple, g.options.map((o: any) => [o.name, o.price])]))) return;
  await tx.query('delete from option_groups where item_id = $1', [itemId]);
  for (const [n, g] of groups.entries()) {
    const { id } = await one('insert into option_groups (item_id, name, required, multiple, position) values ($1,$2,$3,$4,$5) returning id', [itemId, g.name, g.required, g.multiple, n], tx);
    for (const [m, o] of g.options.entries()) await tx.query('insert into options (group_id, name, price, position) values ($1,$2,$3,$4)', [id, o.name, o.price, m]);
  }
}
at.get('/items/:id', async (req, res) => {
  const i = await one('select * from items where id = $1 and restaurant_id = $2 and not deleted', [pid(req.params.id), req.outlet.id]);
  if (!i) throw notFound('Item not found');
  res.json({ ...i, groups: await many(`select g.name, g.required, g.multiple, (select coalesce(json_agg(json_build_object('name',o.name,'price',o.price) order by o.position),'[]') from options o where o.group_id = g.id) options from option_groups g where item_id = $1 order by position`, [i.id]) });
});
at.post('/items', async (req, res) => { res.json(await saveItem(req, null)); });
at.put('/items/order', async (req, res) => {
  const { ids } = parse(schemas.order, req.body);
  await pool.query('update items i set position = x.n from unnest($2::bigint[]) with ordinality x(id, n) where i.id = x.id and i.restaurant_id = $1', [req.outlet.id, ids]);
  res.json({ ok: true });
});
at.put('/items/:id', async (req, res) => { res.json(await saveItem(req, pid(req.params.id))); });
at.patch('/items/:id', async (req, res) => {
  const { active, highlighted } = req.body ?? {};
  const row = await one('update items set active = coalesce($3, active), highlighted = coalesce($4, highlighted) where id = $1 and restaurant_id = $2 and not deleted returning id, active, highlighted', [pid(req.params.id), req.outlet.id, typeof active === 'boolean' ? active : null, typeof highlighted === 'boolean' ? highlighted : null]);
  if (!row) throw notFound('Item not found');
  res.json(row);
});
at.delete('/items/:id', async (req, res) => {
  if (!(await one('update items set deleted = true, active = false where id = $1 and restaurant_id = $2 and not deleted returning id', [pid(req.params.id), req.outlet.id]))) throw notFound('Item not found');
  res.json({ ok: true });
});

// ---------- offers and reviews ----------
at.get('/offers', async (req, res) => { res.json(await many('select c.*, (select count(*)::int from coupon_uses u where u.coupon_id = c.id) used from coupons c where restaurant_id = $1 order by id desc', [req.outlet.id])); });
export async function saveCoupon(b: any, rid: number | null, cid: number | null, onlyRestaurant: boolean) {
  const v = [b.code, b.title, b.type, b.value, b.max_discount || null, b.min_order, b.first_order, b.usage_limit ?? null, b.per_user_limit, b.ends_at ? b.ends_at.slice(0, 10) : null, b.active, rid];
  const row = await (cid
    ? one(`update coupons set code=$1,title=$2,type=$3,value=$4,max_discount=$5,min_order=$6,first_order=$7,usage_limit=$8,per_user_limit=$9,ends_at=$10::date + interval '1 day' - interval '1 second',active=$11,restaurant_id=$12 where id=$13 and ($14 = false or restaurant_id=$12) returning *`, [...v, cid, onlyRestaurant])
    : one(`insert into coupons (code,title,type,value,max_discount,min_order,first_order,usage_limit,per_user_limit,ends_at,active,restaurant_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date + interval '1 day' - interval '1 second',$11,$12) returning *`, v)
  ).catch((e) => duplicate(e, 'This code is already in use'));
  if (!row) throw notFound('Offer not found');
  return row;
}
at.post('/offers', async (req, res) => { res.json(await saveCoupon(parse(schemas.coupon, req.body), req.outlet.id, null, true)); });
at.put('/offers/:id', async (req, res) => { res.json(await saveCoupon(parse(schemas.coupon, req.body), req.outlet.id, pid(req.params.id), true)); });
at.delete('/offers/:id', async (req, res) => {
  const c = await one('select id, (select count(*)::int from orders o where o.coupon_id = c.id) used from coupons c where id = $1 and restaurant_id = $2', [pid(req.params.id), req.outlet.id]);
  if (!c) throw notFound('Offer not found');
  if (c.used) throw bad('This offer was already used. Switch it off instead.');
  await pool.query('delete from coupons where id = $1', [c.id]);
  res.json({ ok: true });
});

// ---------- earnings ----------
// Sums of money are float: an int ends at 2.14 crore rupees, which a busy restaurant earns in a year.
const TX = `select l.id, l.kind, l.amount, l.note, l.created_at, l.part_id from ledger l where l.restaurant_id = $1`;
at.get('/earnings', async (req, res) => {
  const id = req.outlet.id, s = await getSettings();
  const e = await one(`select coalesce(sum(amount) filter (where created_at >= current_date),0)::float today, coalesce(sum(amount) filter (where created_at >= current_date - 1 and created_at < now() - interval '1 day'),0)::float yesterday,
    coalesce(sum(amount) filter (where created_at >= date_trunc('week', now())),0)::float week, coalesce(sum(amount) filter (where created_at >= date_trunc('week', now()) - interval '7 days' and created_at < now() - interval '7 days'),0)::float last_week,
    coalesce(sum(amount) filter (where created_at >= current_date - 13 and created_at < now() - interval '7 days'),0)::float before7
    from ledger where restaurant_id = $1 and kind in ${EARN}`, [id]);
  const { balance } = await one('select coalesce(sum(amount),0)::float balance from ledger where restaurant_id = $1', [id]);
  const last = await one(`select p.amount, p.status, p.created_at, p.done_at, b.type from payouts p join bank_accounts b on b.id = p.bank_account_id where p.restaurant_id = $1 and p.status <> 'rejected' order by p.id desc limit 1`, [id]);
  const next = await one(`select case when extract(hour from now()) < $1 then current_date else current_date + 1 end as day`, [s.settlement_hour]);
  const days = await many(`select to_char(d, 'YYYY-MM-DD') as day, coalesce((select sum(amount) from ledger l where l.restaurant_id = $1 and l.kind in ${EARN} and l.created_at >= d and l.created_at < d + interval '1 day'), 0)::float amount
    from generate_series(current_date::timestamp - interval '6 days', current_date::timestamp, interval '1 day') d order by d`, [id]);
  const total = days.reduce((n, d) => n + d.amount, 0);
  // One line per order: item sales and delivery fee less commission. The page of all transactions shows them one by one.
  const recent = await many(`select max(l.id) id, case when l.part_id is null then max(l.kind) else 'order' end as kind, sum(l.amount)::float amount, max(l.note) note, max(l.created_at) created_at, l.part_id, max(p.no) no
    from (select * from ledger where restaurant_id = $1 order by created_at desc, id desc limit 60) l left join order_parts p on p.id = l.part_id group by l.part_id, case when l.part_id is null then l.id end order by max(l.created_at) desc, 1 desc limit 5`, [id]);
  res.json({ today: e.today, todayChange: change(e.today, e.yesterday), week: e.week, weekChange: change(e.week, e.last_week), balance, last: last ?? null, nextDay: next.day, nextIsToday: next.day === (await one('select current_date d')).d, settlementHour: s.settlement_hour, minWithdrawal: s.min_withdrawal, transactions: await many(`${TX} order by l.created_at desc, l.id desc limit 5`, [id]), week7: { total, change: change(total, e.before7), days }, recent });
});
at.get('/earnings/analysis', async (req, res) => {
  const id = req.outlet.id, by = ['daily', 'weekly', 'monthly', 'yearly'].includes(String(req.query.by)) ? String(req.query.by) : 'weekly';
  const day = realDay(req.query.date) ?? (await one('select current_date d')).d;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[by]!, step = { daily: '3 hours', weekly: '1 day', monthly: '1 week', yearly: '1 month' }[by]!;
  const bars = await many(`with r as (select date_trunc($2, $3::timestamp) a, date_trunc($2, $3::timestamp) + ('1 ' || $2)::interval b)
    select to_char(d, 'YYYY-MM-DD"T"HH24:MI') as at, coalesce((select sum(amount) from ledger l where l.restaurant_id = $1 and l.kind in ${EARN} and l.created_at >= d and l.created_at < least(d + $4::interval, r.b)),0)::float amount
    from r, generate_series(r.a, r.b - interval '1 second', $4::interval) d order by d`, [id, unit, day, step]);
  const now = await one(`select coalesce(sum(amount) filter (where kind in ('order_earning','commission')),0)::float orders, coalesce(sum(amount) filter (where kind = 'delivery_fee'),0)::float delivery, coalesce(sum(amount) filter (where kind = 'bonus'),0)::float other, coalesce(sum(amount) filter (where kind in ${EARN}),0)::float total
    from ledger where restaurant_id = $1 and created_at >= date_trunc($2, $3::timestamp) and created_at < date_trunc($2, $3::timestamp) + ('1 ' || $2)::interval`, [id, unit, day]);
  // The period before: all of it, or up to the same time while this period is still running
  const before = await one(`with r as (select date_trunc($2, $3::timestamp) a, ('1 ' || $2)::interval one) select coalesce(sum(l.amount),0)::float total from r join ledger l on l.restaurant_id = $1 and l.kind in ${EARN}
    and l.created_at >= r.a - r.one and l.created_at < case when now()::timestamp < r.a + r.one then least(r.a, r.a - r.one + (now()::timestamp - r.a)) else r.a end`, [id, unit, day]);
  const span = await one(`select to_char(date_trunc($1, $2::timestamp),'YYYY-MM-DD') a, to_char(date_trunc($1, $2::timestamp) + ('1 ' || $1)::interval - interval '1 day','YYYY-MM-DD') b, to_char(date_trunc($1, $2::timestamp) - ('1 ' || $1)::interval,'YYYY-MM-DD') prev, to_char(date_trunc($1, $2::timestamp) + ('1 ' || $1)::interval,'YYYY-MM-DD') next, date_trunc($1, $2::timestamp) + ('1 ' || $1)::interval <= now()::timestamp has_next`, [unit, day]);
  res.json({ by, from: span.a, to: span.b, prev: span.prev, next: span.has_next ? span.next : null, bars, ...now, change: change(now.total, before.total), transactions: await many(`${TX} and l.kind <> 'commission' order by l.created_at desc, l.id desc limit 5`, [id]) });
});
at.get('/transactions', async (req, res) => {
  const before = whole(req.query.before), kinds: Record<string, string> = { orders: `('order_earning')`, delivery: `('delivery_fee')`, charges: `('commission')`, payouts: `('payout','payout_reversal')`, other: `('bonus')` };
  const k = choose(kinds, req.query.kind);
  const rows = await many(`${TX} and ($2::bigint is null or (l.created_at, l.id) < (select created_at, id from ledger where id = $2)) ${k ? `and l.kind in ${k}` : ''} order by l.created_at desc, l.id desc limit 40`, [req.outlet.id, before]);
  res.json({ rows, next: rows.length === 40 ? rows[39].id : null });
});
at.get('/payouts', async (req, res) => {
  res.json({
    balance: (await one('select coalesce(sum(amount),0)::float n from ledger where restaurant_id = $1', [req.outlet.id])).n, min: (await getSettings()).min_withdrawal,
    payouts: await many('select p.id, p.amount, p.kind, p.status, p.reference, p.created_at, p.done_at, b.type, right(b.account_no,4) last4, b.upi_id from payouts p join bank_accounts b on b.id = p.bank_account_id where p.restaurant_id = $1 order by p.id desc limit 60', [req.outlet.id]),
  });
});
at.post('/withdraw', async (req, res) => {
  const b = parse(schemas.withdraw, req.body), s = await getSettings();
  if (b.amount < s.min_withdrawal) throw bad(`The smallest withdrawal is ${inr(s.min_withdrawal)}`);
  await transaction(async (tx) => {
    await tx.query('select id from restaurants where id = $1 for update', [req.outlet.id]);
    if (!(await one('select 1 from bank_accounts where id = $1 and user_id = $2 and not deleted', [b.bank_account_id, req.user.id], tx))) throw bad('Please choose a bank account');
    const { n } = await one('select coalesce(sum(amount),0)::float n from ledger where restaurant_id = $1', [req.outlet.id], tx);
    if (b.amount > n) throw bad('The amount is more than your balance');
    await orders.createPayout(tx, { restaurant_id: req.outlet.id }, b.bank_account_id, b.amount, 'withdrawal');
    await notifyAdmin(tx, 'Withdrawal request', `${req.outlet.name}: ${inr(b.amount)}`, { page: 'payments' });
  });
  res.json({ ok: true });
});

// ---------- settings under More ----------
at.get('/settings', async (req, res) => {
  const { owner_id, next_part_no, ...r } = req.outlet, s = await getSettings();
  res.json({ ...r, commission_pct: r.commission_pct ?? s.commission_pct, delivery_fee_share_pct: s.delivery_fee_share_pct, settlement_hour: s.settlement_hour, hours: await many(`select day, to_char(opens,'HH24:MI') opens, to_char(closes,'HH24:MI') closes, closed from opening_hours where restaurant_id = $1 order by day`, [r.id]) });
});
at.put('/settings/:part', async (req, res) => {
  const id = req.outlet.id, part = req.params.part;
  if (part === 'profile') { const b = parse(schemas.outletProfile, req.body); await pool.query('update restaurants set name=$2, phone=$3, description=$4, cuisines=$5, logo=coalesce($6,logo), cover=coalesce($7,cover), cost_for_one=$8, pure_veg=$9 where id=$1', [id, b.name, b.phone, b.description, b.cuisines, b.logo ?? null, b.cover ?? null, b.cost_for_one, b.pure_veg]); }
  else if (part === 'hours') { const b = parse(schemas.hours, req.body); await transaction(async (tx) => { for (const h of b.hours) await tx.query('insert into opening_hours (restaurant_id, day, opens, closes, closed) values ($1,$2,$3,$4,$5) on conflict (restaurant_id, day) do update set opens=$3, closes=$4, closed=$5', [id, h.day, h.opens, h.closes, h.closed]); }); }
  else if (part === 'delivery') { const b = parse(schemas.delivery, req.body); await pool.query('update restaurants set radius_km=$2, delivery_fee=$3, free_above=$4, packaging_fee=$5 where id=$1', [id, b.radius_km, b.delivery_fee, b.free_above, b.packaging_fee]); }
  else if (part === 'address') { const b = parse(schemas.outletAddress, req.body); await pool.query('update restaurants set address=$2, city=$3, state=$4, pincode=$5, lat=$6, lng=$7 where id=$1', [id, b.address, b.city, b.state, b.pincode, b.lat, b.lng]); }
  else if (part === 'tax') { const b = parse(schemas.tax, req.body); await pool.query('update restaurants set legal_name=$2, gstin=$3, pan=$4, fssai=$5 where id=$1', [id, b.legal_name, b.gstin || null, b.pan || null, b.fssai || null]); }
  else throw notFound();
  res.json({ ok: true });
});

// ---------- bank accounts: owners and riders ----------
export const bank = Router();
const people = need('owner', 'rider');
bank.get('/bank-accounts', people, async (req, res) => { res.json(await many('select id, type, holder, right(account_no,4) last4, ifsc, upi_id, is_default from bank_accounts where user_id = $1 and not deleted order by is_default desc, id', [req.user.id])); });
bank.post('/bank-accounts', people, async (req, res) => {
  const b: any = parse(schemas.bank as any, req.body);
  await transaction(async (tx) => {
    const { id } = await one('insert into bank_accounts (user_id, type, holder, account_no, ifsc, upi_id) values ($1,$2,$3,$4,$5,$6) returning id', [req.user.id, b.type, b.holder ?? '', b.account_no ?? '', b.ifsc ?? '', b.upi_id ?? ''], tx);
    if (b.is_default || !(await one('select 1 from bank_accounts where user_id = $1 and is_default and not deleted', [req.user.id], tx))) await tx.query('update bank_accounts set is_default = (id = $2) where user_id = $1', [req.user.id, id]);
  });
  res.json({ ok: true });
});
bank.post('/bank-accounts/:id/default', people, async (req, res) => {
  const id = pid(req.params.id);
  if (!(await one('select 1 from bank_accounts where id = $1 and user_id = $2 and not deleted', [id, req.user.id]))) throw notFound();
  await pool.query('update bank_accounts set is_default = (id = $2) where user_id = $1', [req.user.id, id]);
  res.json({ ok: true });
});
bank.delete('/bank-accounts/:id', people, async (req, res) => {
  const id = pid(req.params.id);
  if (await one(`select 1 from payouts p join bank_accounts b on b.id = p.bank_account_id where b.id = $1 and b.user_id = $2 and p.status = 'pending'`, [id, req.user.id])) throw bad('A payout to this account is still pending');
  if (!(await one('update bank_accounts set deleted = true, is_default = false where id = $1 and user_id = $2 returning id', [id, req.user.id]))) throw notFound();
  await pool.query('update bank_accounts set is_default = true where id = (select id from bank_accounts where user_id = $1 and not deleted order by id limit 1) and not exists (select 1 from bank_accounts where user_id = $1 and is_default and not deleted)', [req.user.id]);
  res.json({ ok: true });
});
