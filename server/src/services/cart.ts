import { many, one, pool, type Db } from '../db/pool.ts';
import { airKm, bad, roadKm } from '../lib.ts';
import { calculateBill, couponBase, couponDiscount, eta, type Coupon } from './pricing.ts';

type Point = { lat: number; lng: number };

/** Reads the cart with live prices, checks every line and calculates the bill. */
export async function loadCart(userId: number, address: Point | null, db: Db = pool) {
  const rows = await many(`select c.id, c.qty, c.note, c.option_ids, i.id item_id, i.name, i.subtitle, i.photos, i.price, i.is_veg, i.prep_minutes, i.active, i.deleted, i.restaurant_id
    from cart_items c join items i on i.id = c.item_id where c.user_id = $1 order by c.id`, [userId], db);
  const optionIds = rows.flatMap((r) => r.option_ids);
  const options = optionIds.length ? await many('select o.*, g.item_id, g.position gpos from options o join option_groups g on g.id = o.group_id where o.id = any($1) order by g.position, o.position', [optionIds], db) : [];
  const required = rows.length ? await many('select id, item_id from option_groups where required and item_id = any($1)', [rows.map((r) => r.item_id)], db) : [];
  const ids = [...new Set(rows.map((r) => r.restaurant_id))];
  const rests = ids.length ? await many('select r.*, restaurant_open(r) open_now from restaurants r where id = any($1)', [ids], db) : [];

  const groups = ids.map((id) => {
    const r = rests.find((x) => x.id === id);
    const distanceKm = address ? roadKm(address, r) : 0;
    const lines = rows.filter((x) => x.restaurant_id === id).map((x) => {
      const chosen = options.filter((o) => x.option_ids.includes(o.id) && o.item_id === x.item_id);
      const stale = chosen.length !== x.option_ids.length || required.some((g) => g.item_id === x.item_id && !chosen.some((c) => c.group_id === g.id));
      return {
        id: x.id, itemId: x.item_id, name: x.name, subtitle: x.subtitle, photo: x.photos[0] ?? null, isVeg: x.is_veg, prepMinutes: x.prep_minutes, qty: x.qty, note: x.note,
        optionIds: x.option_ids, options: chosen.map((c) => c.name), optionPrices: chosen.map((c) => c.price), price: x.price, unitPrice: x.price + chosen.reduce((n, c) => n + c.price, 0), restaurantId: id,
        problem: !x.active || x.deleted ? `${x.name} is not available now. Please remove it.` : stale ? `The options of ${x.name} have changed. Please add it again.` : null,
      };
    });
    const e = eta(Math.max(...lines.map((l) => l.prepMinutes)), distanceKm);
    return {
      restaurant: { id, name: r.name, logo: r.logo, freeAbove: r.free_above, lat: r.lat, lng: r.lng }, lines, distanceKm, eta: e,
      problem: !r.open_now ? `${r.name} is closed now` : address && airKm(address, r) > r.radius_km ? `${r.name} does not deliver to this address` : null,
      fees: { id, delivery_fee: r.delivery_fee, free_above: r.free_above, packaging_fee: r.packaging_fee },
    };
  });

  const lines = groups.flatMap((g) => g.lines);
  const fees = groups.map((g) => g.fees);
  let coupon: Coupon | null = null, couponNote: string | null = null;
  const cc = await one('select c.* from carts t join coupons c on c.id = t.coupon_id where t.user_id = $1', [userId], db);
  if (cc && lines.length) {
    couponNote = await couponProblem(cc, userId, calculateBill(lines, fees).parts, db);
    if (!couponNote) coupon = cc;
  }
  const bill = calculateBill(lines, fees, coupon);
  return {
    groups, bill, coupon: coupon && { id: cc.id, code: cc.code, title: cc.title }, couponNote: couponNote && { code: cc.code, message: couponNote },
    count: lines.reduce((n, l) => n + l.qty, 0),
    // Everything arrives together, so the slowest restaurant decides.
    eta: { min: Math.max(0, ...groups.map((g) => g.eta.min)), max: Math.max(0, ...groups.map((g) => g.eta.max)) },
  };
}

/** Returns why a coupon cannot be used, or null when it can. */
export async function couponProblem(c: any, userId: number, parts: any[], db: Db = pool): Promise<string | null> {
  const now = Date.now();
  if (!c.active || new Date(c.starts_at).getTime() > now || (c.ends_at && new Date(c.ends_at).getTime() < now) || (c.user_id && c.user_id !== userId)) return 'This code is not valid';
  const base = couponBase(c, parts);
  if (c.restaurant_id && !base) {
    const r = await one('select name from restaurants where id = $1', [c.restaurant_id], db);
    return `This code works only at ${r.name}`;
  }
  if (base < c.min_order) return `Add items worth ₹${Math.ceil((c.min_order - base) / 100)} more to use this code`;
  if (c.first_order && (await one(`select 1 from orders where user_id = $1 and status not in ('cancelled','payment_pending')`, [userId], db))) return 'This code is only for your first order';
  const uses = await one('select count(*)::int total, count(*) filter (where user_id = $2)::int mine from coupon_uses where coupon_id = $1', [c.id, userId], db);
  if (uses.mine >= c.per_user_limit) return 'You have already used this code';
  if (c.usage_limit && uses.total >= c.usage_limit) return 'This code has reached its limit';
  if (couponDiscount(c, parts) === 0) return c.type === 'FREE_DELIVERY' ? 'Delivery is already free' : 'This code gives no discount on this cart';
  return null;
}

/** Checks chosen options against the item's groups and returns them sorted. */
export async function checkOptions(itemId: number, optionIds: number[], db: Db = pool) {
  const ids = [...new Set(optionIds)].sort((a, b) => a - b);
  const groups = await many(`select g.id, g.name, g.required, g.multiple, coalesce(array_agg(o.id) filter (where o.id is not null), '{}') ids from option_groups g left join options o on o.group_id = g.id where g.item_id = $1 group by g.id`, [itemId], db);
  for (const g of groups) {
    const n = ids.filter((i) => g.ids.includes(i)).length;
    if (g.required && !n) throw bad(`Please select: ${g.name}`);
    if (!g.multiple && n > 1) throw bad(`Choose only one: ${g.name}`);
  }
  if (ids.some((i) => !groups.some((g) => g.ids.includes(i)))) throw bad('This option is not available');
  return ids;
}
