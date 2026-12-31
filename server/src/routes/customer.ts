import { Router } from 'express';
import { need, optional } from '../auth.ts';
import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { airKm, bad, choose, digits, notFound, parse, roadKm, token, whole } from '../lib.ts';
import { id as idSchema, schemas } from '../schemas.ts';
import { checkOptions, couponProblem, loadCart } from '../services/cart.ts';
import { DELETED } from '../services/closing.ts';
import { cancelOrder, orderView, placeOrder } from '../services/orders.ts';
import { findPayment, onlineEnabled, startPayment } from '../services/payments.ts';
import { eta } from '../services/pricing.ts';
import { getSettings } from '../services/settings.ts';
import { me } from './auth.ts';

export const customer = Router();
const only = need('customer');
const pid = (v: any) => parse(idSchema, v);

// ---------- discovery (guests allowed) ----------
const RATING = `(select round(avg(food),1) from restaurant_ratings x where x.restaurant_id = r.id) rating, (select count(*)::int from restaurant_ratings x where x.restaurant_id = r.id) rating_count`;
async function place(req: any): Promise<{ lat: number; lng: number } | null> {
  const q = req.query;
  if (q.lat && q.lng) return { lat: Number(q.lat) || 0, lng: Number(q.lng) || 0 };
  return req.user ? (await one('select lat, lng from addresses where user_id = $1 and not deleted order by is_default desc, id desc limit 1', [req.user.id])) ?? null : null;
}
async function restaurantCards(req: any, where = 'true', values: any[] = []) {
  const at = await place(req);
  const rows = await many(`select r.id, r.name, r.logo, r.cover, r.cuisines, r.cost_for_one, r.prep_minutes, r.pure_veg, r.lat, r.lng, r.radius_km, r.free_above, r.delivery_fee, r.city, restaurant_open(r) open_now, ${RATING},
    (select count(*)::int from order_parts p where p.restaurant_id = r.id and p.created_at > now() - interval '30 days') orders from restaurants r where r.approved and ${where}`, values);
  return rows.map((r) => {
    const km = at ? roadKm(at, r) : null;
    return { ...r, distance_km: km, eta: eta(r.prep_minutes, km ?? 2), delivers: !at || airKm(at, r) <= r.radius_km };
  }).filter((r) => r.delivers);
}
const byPopular = (a: any, b: any) => Number(b.open_now) - Number(a.open_now) || b.orders - a.orders || (b.rating ?? 0) - (a.rating ?? 0);

/** Restaurants that deliver to this place. Null: the place is not known, so nothing is left out. */
async function inReach(req: any): Promise<number[] | null> {
  const at = await place(req);
  return at && (await many('select id, lat, lng, radius_km from restaurants where approved')).filter((r) => airKm(at, r) <= r.radius_km).map((r) => r.id);
}

/** Only offers this person can use now. reach: the restaurants of inReach. */
const visibleCoupons = (userId: number | null, restaurantId: number | null = null, reach: number[] | null = null) => many(`select c.id, c.code, c.title, c.type, c.value, c.max_discount, c.min_order, c.first_order, c.restaurant_id, c.ends_at, c.user_id is not null personal, r.name restaurant_name from coupons c left join restaurants r on r.id = c.restaurant_id
  where c.active and c.starts_at <= now() and (c.ends_at is null or c.ends_at > now()) and (c.user_id is null or c.user_id = $1) and ($2::bigint is null or c.restaurant_id = $2)
    and (r.id is null or r.approved) and (r.id is null or $3::bigint[] is null or r.id = any($3)) and (select count(*) from coupon_uses u where u.coupon_id = c.id and u.user_id = $1) < c.per_user_limit
    and (c.usage_limit is null or (select count(*) from coupon_uses u where u.coupon_id = c.id) < c.usage_limit)
    and (not c.first_order or $1::bigint is null or not exists (select 1 from orders o where o.user_id = $1 and o.status not in ('cancelled','payment_pending')))
  order by c.user_id is not null desc, c.first_order desc, c.id`, [userId, restaurantId, reach]);

customer.get('/home', optional, async (req, res) => {
  const uid = req.user?.id ?? null;
  const [restaurants, offers, recent, unread] = await Promise.all([
    restaurantCards(req), inReach(req).then((reach) => visibleCoupons(uid, null, reach)),
    uid ? many(`select o.id, o.delivered_at, p.restaurant_id, r.name, (p.item_total + p.packaging_fee + p.delivery_fee - p.discount) total, (select sum(qty)::int from order_items i where i.part_id = p.id) items, (select photo from order_items i where i.part_id = p.id and photo is not null order by id limit 1) photo
      from orders o join order_parts p on p.order_id = o.id join restaurants r on r.id = p.restaurant_id where o.user_id = $1 and p.status = 'delivered' order by o.delivered_at desc, p.id limit 2`, [uid]) : [],
    uid ? one('select count(*)::int n from notifications where user_id = $1 and not read', [uid]) : { n: 0 },
  ]);
  res.json({ user: uid ? await me(uid) : null, unread: unread.n, offers, recent, restaurants: restaurants.sort(byPopular).slice(0, 10) });
});

/** Search, category and filter in one place. */
customer.get('/restaurants', optional, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60), cat = String(req.query.category || '');
  const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
  const word = ['Popular', 'Top Rated', 'Pure Veg', ''].includes(cat) ? null : `%${cat.replace(/[\\%_]/g, '\\$&').replace(/s$/, '')}%`;
  const match = (n: number) => `(r.name ilike $${n} or array_to_string(r.cuisines, ',') ilike $${n} or exists (select 1 from items i join categories c on c.id = i.category_id where i.restaurant_id = r.id and i.active and not i.deleted and (i.name ilike $${n} or c.name ilike $${n})))`;
  let list = await restaurantCards(req, `($1 = '%%' or ${match(1)}) and ($2::text is null or ${match(2)})`, [like, word]);
  if (cat === 'Pure Veg' || req.query.veg === '1') list = list.filter((r) => r.pure_veg);
  if (cat === 'Top Rated') list = list.filter((r) => r.rating >= 4);
  if (req.query.open === '1') list = list.filter((r) => r.open_now);
  if (req.query.free === '1') list = list.filter((r) => r.free_above != null || r.delivery_fee === 0);
  if (Number(req.query.rating)) list = list.filter((r) => r.rating >= Number(req.query.rating));
  if (Number(req.query.maxCost)) list = list.filter((r) => r.cost_for_one <= Number(req.query.maxCost));
  const sorts: Record<string, (a: any, b: any) => number> = { rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0), time: (a, b) => a.eta.min - b.eta.min, cost: (a, b) => a.cost_for_one - b.cost_for_one, distance: (a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0) };
  list.sort(choose(sorts, req.query.sort) ?? (cat === 'Top Rated' ? sorts.rating : byPopular));
  const dishes = q ? await many(`select i.id, i.name, i.price, i.photos[1] photo, i.is_veg, r.id restaurant_id, r.name restaurant_name from items i join restaurants r on r.id = i.restaurant_id
    where i.active and not i.deleted and i.name ilike $1 and r.id = any($2) and ($3 or i.is_veg) order by i.name limit 20`, [like, list.map((r) => r.id), req.query.veg !== '1']) : [];
  if (req.user && q.length > 1) await pool.query('insert into recent_searches (user_id, term) values ($1,$2) on conflict (user_id, term) do update set searched_at = now()', [req.user.id, q]);
  res.json({ restaurants: list, dishes });
});

customer.get('/restaurants/:id', optional, async (req, res) => {
  const rid = pid(req.params.id), uid = req.user?.id ?? null;
  const at = await place(req);
  const r = await one(`select r.id, r.name, r.phone, r.description, r.logo, r.cover, r.cuisines, r.address, r.city, r.state, r.pincode, r.lat, r.lng, r.prep_minutes, r.radius_km, r.free_above, r.delivery_fee, r.pure_veg, r.gstin, r.fssai, restaurant_open(r) open_now, ${RATING},
    exists(select 1 from favorites f where f.user_id = $2 and f.restaurant_id = r.id) favorite from restaurants r where r.id = $1 and r.approved`, [rid, uid]);
  if (!r) throw notFound('Restaurant not found');
  const [categories, items, hours, coupons] = await Promise.all([
    many('select id, name, description from categories where restaurant_id = $1 order by position, id', [rid]),
    many(`select i.id, i.category_id, i.name, i.description, i.photos, i.price, i.is_veg, i.highlighted, exists (select 1 from option_groups g where g.item_id = i.id) customizable,
      exists (select 1 from option_groups g where g.item_id = i.id and g.required) needs_choice,
      (select coalesce(sum(oi.qty),0)::int from order_items oi join order_parts p on p.id = oi.part_id where oi.item_id = i.id and p.status = 'delivered') sold
      from items i where i.restaurant_id = $1 and i.active and not i.deleted order by i.position, i.id`, [rid]),
    many('select day, to_char(opens,\'HH24:MI\') opens, to_char(closes,\'HH24:MI\') closes, closed from opening_hours where restaurant_id = $1 order by day', [rid]),
    visibleCoupons(uid, rid),
  ]);
  const best = items.filter((i) => i.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 5).map((i) => i.id);
  if (req.user) await pool.query('insert into restaurant_views (restaurant_id, day, views) values ($1, current_date, 1) on conflict (restaurant_id, day) do update set views = restaurant_views.views + 1', [rid]);
  const km = at ? roadKm(at, r) : null;
  res.json({ ...r, distance_km: km, eta: eta(r.prep_minutes, km ?? 2), delivers: !at || airKm(at, r) <= r.radius_km, categories, items, bestsellers: best, hours, coupon: coupons[0] ?? null });
});

customer.get('/restaurants/:id/reviews', async (req, res) => {
  const rid = pid(req.params.id);
  const rows = await many(`select x.food, x.packaging, t.comment, t.created_at, case when ${DELETED} then 'Customer' else coalesce(nullif(split_part(u.name,' ',1),''),'Customer') end name from restaurant_ratings x join ratings t on t.order_id = x.order_id join users u on u.id = t.user_id
    where x.restaurant_id = $1 order by t.created_at desc limit 50`, [rid]);
  const s = await one(`select round(avg(food),1) food, round(avg(packaging),1) packaging, count(*)::int total from restaurant_ratings where restaurant_id = $1`, [rid]);
  const stars = await many('select food star, count(*)::int n from restaurant_ratings where restaurant_id = $1 group by food', [rid]);
  res.json({ ...s, stars: [5, 4, 3, 2, 1].map((n) => ({ star: n, count: stars.find((x) => x.star === n)?.n ?? 0 })), reviews: rows });
});

customer.get('/items/:id', optional, async (req, res) => {
  const i = await one(`select i.*, r.name restaurant_name, r.approved, restaurant_open(r) open_now, c.name category, exists(select 1 from favorites f where f.user_id = $2 and f.item_id = i.id) favorite,
      (select round(avg(x.food),1) from order_items oi join order_parts p on p.id = oi.part_id join restaurant_ratings x on x.order_id = p.order_id and x.restaurant_id = p.restaurant_id where oi.item_id = i.id) rating,
      (select count(*)::int from order_items oi join order_parts p on p.id = oi.part_id join restaurant_ratings x on x.order_id = p.order_id and x.restaurant_id = p.restaurant_id where oi.item_id = i.id) rating_count,
      (select round(100.0 * avg((x.food >= 4)::int))::int from order_items oi join order_parts p on p.id = oi.part_id join restaurant_ratings x on x.order_id = p.order_id and x.restaurant_id = p.restaurant_id where oi.item_id = i.id) recommend
    from items i join restaurants r on r.id = i.restaurant_id join categories c on c.id = i.category_id where i.id = $1 and not i.deleted`, [pid(req.params.id), req.user?.id ?? null]);
  if (!i || !i.approved) throw notFound('Item not found');
  const groups = await many(`select g.id, g.name, g.required, g.multiple, (select coalesce(json_agg(json_build_object('id',o.id,'name',o.name,'price',o.price) order by o.position, o.id),'[]') from options o where o.group_id = g.id) options from option_groups g where g.item_id = $1 order by g.position, g.id`, [i.id]);
  res.json({ ...i, groups });
});
/** The Offers page asks with near=1. Without it every offer is sent: the cart picks those of its own restaurants. */
customer.get('/offers', optional, async (req, res) => { res.json(await visibleCoupons(req.user?.id ?? null, null, req.query.near ? await inReach(req) : null)); });

// ---------- cart ----------
const cartFor = async (req: any) => {
  const aid = Number(req.query.addressId) || null;
  const addresses = await many('select id, label, line, city, state, pincode, lat, lng, is_default from addresses where user_id = $1 and not deleted order by is_default desc, id desc', [req.user.id]);
  const methods = await many('select id, type, label, is_default from payment_methods where user_id = $1 order by is_default desc, id', [req.user.id]);
  const address = addresses.find((a) => a.id === aid) ?? addresses[0] ?? null;
  return { ...(await loadCart(req.user.id, address)), address, method: methods.find((m) => m.id === Number(req.query.methodId)) ?? methods[0] ?? null, onlinePayment: onlineEnabled() };
};
customer.get('/cart', only, async (req, res) => { res.json(await cartFor(req)); });
customer.delete('/cart', only, async (req, res) => {
  await pool.query('delete from cart_items where user_id = $1', [req.user.id]);
  await pool.query('delete from carts where user_id = $1', [req.user.id]);
  res.json(await cartFor(req));
});
customer.post('/cart/items', only, async (req, res) => {
  const b = parse(schemas.cartItem, req.body);
  await transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [req.user.id]);
    const i = await one(`select i.id from items i join restaurants r on r.id = i.restaurant_id where i.id = $1 and i.active and not i.deleted and r.approved`, [b.itemId], tx);
    if (!i) throw bad('This item is not available now');
    const ids = await checkOptions(b.itemId, b.optionIds, tx);
    const same = await one('select id, qty from cart_items where user_id = $1 and item_id = $2 and option_ids = $3 and note = $4', [req.user.id, b.itemId, ids, b.note], tx);
    if (same) {
      if (same.qty + b.qty > 20) throw bad('You can add up to 20');
      await tx.query('update cart_items set qty = qty + $2 where id = $1', [same.id, b.qty]);
    } else await tx.query('insert into cart_items (user_id, item_id, option_ids, note, qty) values ($1,$2,$3,$4,$5)', [req.user.id, b.itemId, ids, b.note, b.qty]);
  });
  res.json(await cartFor(req));
});
customer.patch('/cart/items/:id', only, async (req, res) => {
  const { qty } = parse(schemas.qty, req.body);
  const where = [pid(req.params.id), req.user.id];
  const r = qty ? await one('update cart_items set qty = $3 where id = $1 and user_id = $2 returning id', [...where, qty]) : await one('delete from cart_items where id = $1 and user_id = $2 returning id', where);
  if (!r) throw notFound('This item is not in your cart');
  res.json(await cartFor(req));
});
customer.post('/cart/coupon', only, async (req, res) => {
  const c = await one('select * from coupons where upper(code) = upper($1)', [String(req.body?.code || '').trim()]);
  if (!c) throw bad('This code is not valid');
  const cart = await loadCart(req.user.id, null);
  if (!cart.groups.length) throw bad('Your cart is empty');
  const problem = await couponProblem(c, req.user.id, cart.bill.parts);
  if (problem) throw bad(problem);
  await pool.query('insert into carts (user_id, coupon_id) values ($1,$2) on conflict (user_id) do update set coupon_id = $2', [req.user.id, c.id]);
  res.json(await cartFor(req));
});
customer.delete('/cart/coupon', only, async (req, res) => { await pool.query('delete from carts where user_id = $1', [req.user.id]); res.json(await cartFor(req)); });

// ---------- orders ----------
customer.post('/orders', only, async (req, res) => { res.json(await placeOrder(req.user.id, parse(schemas.place, req.body))); });
const own = async (req: any) => {
  const o = await one('select * from orders where id = $1 and user_id = $2', [pid(req.params.id), req.user.id]);
  if (!o) throw notFound('Order not found');
  return o;
};
const TABS: Record<string, string> = {
  all: 'true', ongoing: `o.status in ('payment_pending','confirmed','preparing','on_the_way','out_for_delivery')`, completed: `o.status = 'delivered'`, cancelled: `o.status = 'cancelled'`,
  preparing: `o.status in ('confirmed','preparing')`, on_the_way: `o.status in ('on_the_way','out_for_delivery')`,
};
customer.get('/orders', only, async (req, res) => {
  const tab = choose(TABS, req.query.tab) ?? 'true';
  const days = Math.min(whole(req.query.days) ?? 0, 36_500) || null, before = whole(req.query.before);
  const q = '%' + String(req.query.q || '').trim().replace(/[\\%_#]/g, '') + '%';
  const rows = await many(`select o.id from orders o where o.user_id = $1 and ${tab} and ($2::int is null or o.created_at > now() - $2 * interval '1 day') and ($3::bigint is null or o.id < $3)
    and ($4 = '%%' or o.customer_no ilike $4 or exists (select 1 from order_parts p join restaurants r on r.id = p.restaurant_id left join order_items i on i.part_id = p.id where p.order_id = o.id and (r.name ilike $4 or i.name ilike $4)))
    order by o.id desc limit 15`, [req.user.id, days, before, q]);
  res.json({ orders: await Promise.all(rows.map((r) => orderView(r.id, 'customer'))), next: rows.length === 15 ? rows[14].id : null });
});
customer.get('/orders/counts', only, async (req, res) => {
  res.json(await one(`select count(*) filter (where o.status = 'delivered')::int delivered, count(*) filter (where ${TABS.on_the_way})::int on_the_way, count(*) filter (where ${TABS.preparing})::int preparing, count(*) filter (where o.status = 'cancelled')::int cancelled from orders o where o.user_id = $1`, [req.user.id]));
});
customer.get('/orders/:id', only, async (req, res) => { res.json(await orderView((await own(req)).id, 'customer')); });
customer.post('/orders/:id/pay', only, async (req, res) => { res.json(await startPayment(req.user.id, pid(req.params.id))); });
customer.post('/orders/:id/cancel', only, async (req, res) => {
  const o = await own(req);
  // Paid a moment ago, but not reported yet? Then the money is booked first, so that it is given back.
  if (o.status === 'payment_pending') await findPayment(o.id).catch((e) => console.error('Payment check', o.id, e.message));
  await cancelOrder(o.id, 'customer', parse(schemas.reason, req.body).reason, req.user.id);
  res.json(await orderView(o.id, 'customer'));
});
customer.post('/orders/:id/reorder', only, async (req, res) => {
  const o = await own(req);
  const part = Number(req.body?.restaurantId) || null;
  const items = await many('select i.* from order_items i join order_parts p on p.id = i.part_id where p.order_id = $1 and ($2::bigint is null or p.restaurant_id = $2) order by i.id', [o.id, part]);
  const skipped: string[] = [];
  let added = 0;
  await transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [req.user.id]); // two taps at once must not add every item twice as a new line
    for (const i of items) {
      const live = i.item_id && (await one('select i.id from items i join restaurants r on r.id = i.restaurant_id where i.id = $1 and i.active and not i.deleted and r.approved', [i.item_id], tx));
      const ids = live ? await checkOptions(i.item_id, i.option_ids, tx).catch(() => null) : null;
      if (!ids) { skipped.push(i.name); continue; }
      const same = await one('select id from cart_items where user_id = $1 and item_id = $2 and option_ids = $3 and note = $4', [req.user.id, i.item_id, ids, i.note], tx);
      if (same) await tx.query('update cart_items set qty = least(20, qty + $2) where id = $1', [same.id, i.qty]);
      else await tx.query('insert into cart_items (user_id, item_id, option_ids, note, qty) values ($1,$2,$3,$4,$5)', [req.user.id, i.item_id, ids, i.note, i.qty]);
      added++;
    }
  });
  if (!added) throw bad('These items are not available now');
  res.json({ added, skipped });
});
customer.post('/orders/:id/rating', only, async (req, res) => {
  const o = await own(req), b = parse(schemas.rating, req.body);
  if (o.status !== 'delivered') throw bad('You can rate an order after it is delivered');
  const s = await getSettings();
  const earned = await transaction(async (tx) => {
    const r = await one('insert into ratings (order_id, user_id, rider_id, overall, rider, comment) values ($1,$2,$3,$4,$5,$6) on conflict do nothing returning order_id', [o.id, req.user.id, o.rider_id, b.overall, b.rider ?? null, b.comment], tx);
    if (!r) throw bad('You have already rated this order');
    const parts = await many(`select restaurant_id from order_parts where order_id = $1 and status = 'delivered'`, [o.id], tx);
    for (const x of b.restaurants) if (x.food && parts.some((p) => p.restaurant_id === x.restaurantId)) await tx.query('insert into restaurant_ratings (order_id, restaurant_id, food, packaging) values ($1,$2,$3,$4) on conflict do nothing', [o.id, x.restaurantId, x.food, x.packaging ?? null]);
    const complete = Boolean(b.rider) && parts.every((p) => b.restaurants.some((x) => x.restaurantId === p.restaurant_id && x.food && x.packaging));
    await tx.query(`insert into points_ledger (user_id, points, reason, order_id) values ($1,$2,'Rating your order',$3)`, [req.user.id, s.points_rating, o.id]);
    if (complete) await tx.query(`insert into points_ledger (user_id, points, reason, order_id) values ($1,$2,'Complete rating bonus',$3)`, [req.user.id, s.points_complete, o.id]);
    return { rating: s.points_rating, bonus: complete ? s.points_complete : 0 };
  });
  res.json(earned);
});
customer.post('/orders/:id/invoice', only, async (req, res) => {
  const o = await own(req);
  if (o.status !== 'delivered') throw bad('The invoice is ready after delivery');
  const t = token();
  invoiceTokens.set(t, { orderId: o.id, until: Date.now() + 10 * 60_000 });
  res.json({ url: `${config.publicUrl}/invoice/${t}` });
});
export const invoiceTokens = new Map<string, { orderId: number; until: number }>();

// ---------- account ----------
customer.get('/addresses', only, async (req, res) => { res.json(await many('select * from addresses where user_id = $1 and not deleted order by is_default desc, id desc', [req.user.id])); });
const saveAddress = async (req: any, aid: number | null) => transaction(async (tx) => {
  const a = parse(schemas.address, req.body), v = [req.user.id, a.label, a.line, a.city, a.state, a.pincode, a.lat, a.lng];
  const row = aid ? await one('update addresses set label=$2, line=$3, city=$4, state=$5, pincode=$6, lat=$7, lng=$8 where user_id=$1 and id=$9 and not deleted returning *', [...v, aid], tx)
    : await one('insert into addresses (user_id, label, line, city, state, pincode, lat, lng) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *', v, tx);
  if (!row) throw notFound('Address not found');
  if (a.is_default || !(await one('select 1 from addresses where user_id = $1 and is_default and not deleted', [req.user.id], tx))) await tx.query('update addresses set is_default = (id = $2) where user_id = $1', [req.user.id, row.id]);
  return row;
});
customer.post('/addresses', only, async (req, res) => { res.json(await saveAddress(req, null)); });
customer.put('/addresses/:id', only, async (req, res) => { res.json(await saveAddress(req, pid(req.params.id))); });
customer.delete('/addresses/:id', only, async (req, res) => {
  if (!(await one('update addresses set deleted = true, is_default = false where id = $1 and user_id = $2 returning id', [pid(req.params.id), req.user.id]))) throw notFound('Address not found');
  await pool.query('update addresses set is_default = true where id = (select id from addresses where user_id = $1 and not deleted order by id desc limit 1) and not exists (select 1 from addresses where user_id = $1 and is_default and not deleted)', [req.user.id]);
  res.json({ ok: true });
});

customer.get('/payment-methods', only, async (req, res) => { res.json({ methods: await many('select id, type, label, is_default from payment_methods where user_id = $1 order by is_default desc, id', [req.user.id]), onlinePayment: onlineEnabled() }); });
customer.post('/payment-methods', only, async (req, res) => {
  const m = parse(schemas.method, req.body);
  res.json(await one('insert into payment_methods (user_id, type, label) values ($1,$2,$3) on conflict (user_id, type, label) do update set label = excluded.label returning id, type, label, is_default', [req.user.id, m.type, m.label]));
});
customer.post('/payment-methods/:id/default', only, async (req, res) => {
  const mid = pid(req.params.id);
  if (!(await one('select 1 from payment_methods where id = $1 and user_id = $2', [mid, req.user.id]))) throw notFound();
  await pool.query('update payment_methods set is_default = (id = $2) where user_id = $1', [req.user.id, mid]);
  res.json({ ok: true });
});
customer.delete('/payment-methods/:id', only, async (req, res) => {
  const m = await one(`delete from payment_methods where id = $1 and user_id = $2 and type <> 'cod' returning is_default`, [pid(req.params.id), req.user.id]);
  if (!m) throw bad('Cash on Delivery cannot be removed');
  if (m.is_default) await pool.query(`update payment_methods set is_default = true where user_id = $1 and type = 'cod'`, [req.user.id]);
  res.json({ ok: true });
});

customer.get('/favorites', only, async (req, res) => {
  const ids = (await many('select restaurant_id id from favorites where user_id = $1 and restaurant_id is not null', [req.user.id])).map((x) => x.id);
  res.json({
    restaurants: await restaurantCards(req, 'r.id = any($1)', [ids]),
    items: await many('select i.id, i.name, i.price, i.photos[1] photo, i.is_veg, i.active, r.id restaurant_id, r.name restaurant_name from favorites f join items i on i.id = f.item_id join restaurants r on r.id = i.restaurant_id where f.user_id = $1 and not i.deleted order by f.created_at desc', [req.user.id]),
  });
});
customer.put('/favorites', only, async (req, res) => {
  const col = req.body?.itemId ? 'item_id' : 'restaurant_id', target = pid(req.body?.itemId ?? req.body?.restaurantId);
  if (req.body?.on === false) await pool.query(`delete from favorites where user_id = $1 and ${col} = $2`, [req.user.id, target]);
  else {
    if (!(await one(`select 1 from ${col === 'item_id' ? 'items' : 'restaurants'} where id = $1`, [target]))) throw notFound();
    await pool.query(`insert into favorites (user_id, ${col}) values ($1,$2) on conflict do nothing`, [req.user.id, target]);
  }
  res.json({ ok: true });
});
customer.get('/searches', only, async (req, res) => { res.json((await many('select term from recent_searches where user_id = $1 order by searched_at desc limit 15', [req.user.id])).map((x) => x.term)); });
customer.delete('/searches', only, async (req, res) => { await pool.query('delete from recent_searches where user_id = $1 and ($2::text is null or term = $2)', [req.user.id, req.query.term ?? null]); res.json({ ok: true }); });

customer.get('/points', only, async (req, res) => {
  const s = await getSettings();
  res.json({
    balance: (await me(req.user.id)).points, cost: s.reward_points, value: s.reward_value, rating: s.points_rating, bonus: s.points_complete, referral: s.points_referral,
    history: await many('select points, reason, created_at from points_ledger where user_id = $1 order by id desc limit 100', [req.user.id]),
    rewards: await many(`select code, value, ends_at, exists (select 1 from coupon_uses u where u.coupon_id = c.id) used from coupons c where user_id = $1 order by id desc`, [req.user.id]),
  });
});
customer.post('/points/redeem', only, async (req, res) => {
  const s = await getSettings();
  const code = 'GP' + digits(8);
  await transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [req.user.id]);
    const { n } = await one('select coalesce(sum(points),0)::int n from points_ledger where user_id = $1', [req.user.id], tx);
    if (n < s.reward_points) throw bad(`You need ${s.reward_points} GreenPoints for this reward`);
    await tx.query(`insert into points_ledger (user_id, points, reason) values ($1,$2,'Reward coupon')`, [req.user.id, -s.reward_points]);
    await tx.query(`insert into coupons (code, title, type, value, user_id, ends_at) values ($1,'GreenPoints reward','FLAT',$2,$3, now() + interval '90 days')`, [code, s.reward_value, req.user.id]);
  });
  res.json({ code });
});
customer.get('/referral', only, async (req, res) => {
  const s = await getSettings();
  res.json({ code: req.user.referral_code, points: s.points_referral, invited: (await one('select count(*)::int n from users where referred_by = $1', [req.user.id])).n, earned: (await one(`select coalesce(sum(points),0)::int n from points_ledger where user_id = $1 and reason = 'Invite reward'`, [req.user.id])).n });
});
