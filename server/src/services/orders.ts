import { many, one, transaction, type Db, type Tx } from '../db/pool.ts';
import { AppError, bad, clearTries, countTry, digits, inr, notFound, roadKm, safeEqual, token } from '../lib.ts';
import { emit } from '../live.ts';
import { loadCart } from './cart.ts';
import { logActivity, notify, notifyAdmin, notifyOwner, sendCode } from './messages.ts';
import { addRefund, onlineEnabled } from './payments.ts';
import { removePart, restaurantEarning, riderFee } from './pricing.ts';
import { getSettings } from './settings.ts';

export const LIVE_PART = ['new', 'accepted', 'preparing', 'ready', 'picked_up'];
const lockOrder = async (tx: Tx, id: number) => {
  const o = await one('select * from orders where id = $1 for update', [id], tx);
  if (!o) throw notFound('Order not found');
  return o;
};
const partsOf = (tx: Db, orderId: number) => many(`select p.*, r.name, r.owner_id, r.phone, r.address, r.city, r.pincode, r.lat, r.lng, r.logo, r.commission_pct
  from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = $1 order by p.id`, [orderId], tx);

/** Tells every screen that shows this order to refresh. */
export async function pushOrder(tx: Tx, id: number) {
  const o = await one(`select o.user_id, o.rider_id, o.share_token, array_agg(distinct r.owner_id) owners from orders o join order_parts p on p.order_id = o.id join restaurants r on r.id = p.restaurant_id
    where o.id = $1 group by o.id`, [id], tx);
  if (!o) return;
  const rooms = ['admin', `track:${o.share_token}`, `user:${o.user_id}`, ...o.owners.map((x: number) => `user:${x}`)];
  if (o.rider_id) rooms.push(`user:${o.rider_id}`);
  tx.after(() => emit(rooms, 'order', { id }));
}

// ---------- customer: place and cancel ----------
export async function placeOrder(userId: number, input: { addressId: number; paymentMethodId: number; instructions: string; expectedTotal: number }) {
  return transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [userId]); // one checkout at a time per customer
    const address = await one('select id, label, line, city, state, pincode, lat, lng from addresses where id = $1 and user_id = $2 and not deleted', [input.addressId, userId], tx);
    if (!address) throw bad('Please choose a delivery address');
    const method = await one('select * from payment_methods where id = $1 and user_id = $2', [input.paymentMethodId, userId], tx);
    if (!method) throw bad('Please choose a payment method');
    if (method.type !== 'cod' && !onlineEnabled()) throw new AppError(503, 'Online payment is not set up yet. Please choose Cash on Delivery.', 'PAYMENT_OFF');
    // The last use of a limited coupon goes to one customer: the second one waits here and then reads that it is used up.
    await tx.query('select id from coupons where id = (select coupon_id from carts where user_id = $1) for no key update', [userId]);
    const cart = await loadCart(userId, address, tx);
    if (!cart.groups.length) throw bad('Your cart is empty');
    const problem = cart.groups.flatMap((g) => [g.problem, ...g.lines.map((l: any) => l.problem)]).find(Boolean);
    if (problem) throw bad(problem);
    if (cart.bill.itemTotal > 1_000_000_000) throw bad('This order is too big. Please remove some items.'); // 1 crore rupees; the database ends at 2.14
    if (cart.bill.total !== input.expectedTotal) throw new AppError(409, 'Prices have changed. Please check your cart again.', 'PRICE_CHANGED');

    const cod = method.type === 'cod', free = !cod && cart.bill.total < 100; // Razorpay takes ₹1 or more: a bill covered by a coupon needs no payment
    // Locked in one fixed order: two customers with the same restaurants must never wait for each other in a circle.
    const shops = await many('select name, approved from restaurants where id = any($1) order by id for no key update', [cart.groups.map((g) => g.restaurant.id)], tx);
    const gone = shops.find((r) => !r.approved); // it left Burpsly while this order was waiting for its turn
    if (gone) throw bad(`${gone.name} is closed now`);
    let customerNo: string;
    do customerNo = 'SHC' + (1 + Math.floor(Math.random() * 9)) + digits(8); while (await one('select 1 from orders where customer_no = $1', [customerNo], tx));
    const o = await one(`insert into orders (customer_no, user_id, status, address, instructions, item_total, delivery_fee, delivery_saving, packaging_fee, discount, total, coupon_id, coupon_code,
        payment_type, payment_label, delivery_code, distance_km, eta_min, eta_max, share_token)
      values ($1,$2,'payment_pending',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) returning *`,
      [customerNo, userId, address, input.instructions, cart.bill.itemTotal, cart.bill.deliveryFee, cart.bill.deliverySaving, cart.bill.packagingFee, cart.bill.discount, cart.bill.total,
        cart.coupon?.id ?? null, cart.coupon?.code ?? null, method.type, method.label, digits(4), Math.max(...cart.groups.map((g) => g.distanceKm)), cart.eta.min, cart.eta.max, token(16)], tx);
    for (const g of cart.groups) {
      const p = cart.bill.parts.find((x) => x.restaurantId === g.restaurant.id)!;
      const { no } = await one('update restaurants set next_part_no = next_part_no + 1 where id = $1 returning next_part_no - 1 as no', [g.restaurant.id], tx);
      const part = await one(`insert into order_parts (order_id, restaurant_id, no, item_total, delivery_fee, delivery_saving, packaging_fee, discount, distance_km, prep_minutes, pickup_code)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [o.id, g.restaurant.id, no, p.itemTotal, p.deliveryFee, p.deliverySaving, p.packagingFee, p.discount, g.distanceKm, Math.max(...g.lines.map((l: any) => l.prepMinutes)), digits(4)], tx);
      for (const l of g.lines) await tx.query(`insert into order_items (part_id, item_id, name, subtitle, photo, is_veg, unit_price, qty, option_ids, options, note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [part.id, l.itemId, l.name, l.subtitle, l.photo, l.isVeg, l.unitPrice, l.qty, l.optionIds, l.options, l.note]);
    }
    if (cart.coupon) await tx.query('insert into coupon_uses (coupon_id, user_id, order_id) values ($1,$2,$3)', [cart.coupon.id, userId, o.id]);
    await tx.query('insert into payments (order_id, provider, amount, status) values ($1,$2,$3,$4)', [o.id, cod ? 'cod' : 'razorpay', free ? 0 : cart.bill.total, cod ? 'cod_due' : free ? 'paid' : 'created']);
    if (cod || free) await confirmOrder(tx, o);
    return { id: o.id, needsPayment: !cod && !free };
  });
}

export async function confirmOrder(tx: Tx, o: any) {
  const s = await getSettings();
  await tx.query(`update orders set status = 'confirmed', confirmed_at = now() where id = $1`, [o.id]);
  await tx.query(`update order_parts set expires_at = now() + $2 * interval '1 minute' where order_id = $1`, [o.id, s.accept_minutes]);
  // Only what was ordered leaves the cart: a dish added while the payment page was open stays.
  const ordered = `(select i.item_id, i.option_ids, i.note, sum(i.qty)::int qty from order_items i join order_parts p on p.id = i.part_id where p.order_id = $2 group by 1, 2, 3) o
    where c.user_id = $1 and c.item_id = o.item_id and c.option_ids = o.option_ids and c.note = o.note`;
  await tx.query(`delete from cart_items c using ${ordered} and c.qty <= o.qty`, [o.user_id, o.id]);
  await tx.query(`update cart_items c set qty = c.qty - o.qty from ${ordered}`, [o.user_id, o.id]);
  await tx.query('delete from carts t where user_id = $1 and (coupon_id is not distinct from $2 or not exists (select 1 from cart_items c where c.user_id = t.user_id))', [o.user_id, o.coupon_id]);
  await notify(tx, o.user_id, 'order_confirmed', { no: o.customer_no }, { screen: 'order', id: o.id });
  for (const p of await partsOf(tx, o.id))
    await notifyOwner(tx, p.restaurant_id, 'new_order', { no: p.no, amount: inr(p.item_total + p.packaging_fee + p.delivery_fee - p.discount) }, { screen: 'order', id: p.id });
  await logActivity(tx, 'order', `New order #ORD${o.no} received`);
  await pushOrder(tx, o.id);
}

/** Closes the order, tells everyone and gives the money back. */
async function closeOrder(tx: Tx, o: any, by: string, reason: string) {
  const parts = await partsOf(tx, o.id);
  await tx.query(`update orders set status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1`, [o.id, by, reason]);
  await tx.query(`update order_parts set status = 'cancelled' where order_id = $1 and status <> 'rejected'`, [o.id]);
  await tx.query(`update rider_offers set status = 'expired' where order_id = $1 and status = 'offered'`, [o.id]);
  await tx.query('delete from coupon_uses where order_id = $1', [o.id]);
  const pay = await one('select * from payments where order_id = $1', [o.id], tx);
  if (pay.status === 'paid') {
    const { done } = await one('select coalesce(sum(amount),0)::int done from refunds where order_id = $1', [o.id], tx);
    await addRefund(tx, o.id, pay.amount - done, reason);
  } else await tx.query(`update payments set status = 'void' where id = $1`, [pay.id]);
  if (o.status !== 'payment_pending') {
    await notify(tx, o.user_id, 'order_cancelled', { no: o.customer_no, reason }, { screen: 'order', id: o.id });
    for (const p of parts) if (LIVE_PART.includes(p.status)) await notifyOwner(tx, p.restaurant_id, 'part_cancelled', { no: p.no }, { screen: 'order', id: p.id });
    await notify(tx, o.rider_id, 'rider_order_cancelled', { no: o.no });
    await logActivity(tx, 'order', `Order #ORD${o.no} was cancelled`);
  }
  await pushOrder(tx, o.id);
}

export const cancelOrder = (id: number, by: 'customer' | 'admin', reason: string, userId?: number) => transaction(async (tx) => {
  const o = await lockOrder(tx, id);
  if (userId && o.user_id !== userId) throw notFound('Order not found');
  if (['delivered', 'cancelled'].includes(o.status)) throw bad('This order is already closed');
  const picked = (await partsOf(tx, id)).some((p) => p.status === 'picked_up');
  if (by === 'customer' && picked) throw bad('Your food has already been collected, so the order cannot be cancelled');
  await closeOrder(tx, o, by, reason);
});

/** For orders whose payment never came. */
export const closeIfUnpaid = (id: number) => transaction(async (tx) => {
  const o = await lockOrder(tx, id);
  if (o.status === 'payment_pending') await closeOrder(tx, o, 'system', 'Payment was not completed.');
});

// ---------- restaurant ----------
/** Locks the order first and then the part, always in that order, so two actions can never block each other. */
async function lockPart(tx: Tx, partId: number, ownerId: number | null) {
  const ref = await one('select order_id from order_parts where id = $1', [partId], tx);
  if (!ref) throw notFound('Order not found');
  const order = await lockOrder(tx, ref.order_id);
  const part = (await partsOf(tx, ref.order_id)).find((p) => p.id === partId);
  if (ownerId && part.owner_id !== ownerId) throw notFound('Order not found');
  return { order, part };
}

export const acceptPart = (partId: number, ownerId: number, minutes?: number) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (part.status !== 'new' || order.status === 'payment_pending') throw bad('This order was already answered');
  const m = minutes ?? part.prep_minutes;
  await tx.query(`update order_parts set status = 'accepted', accepted_at = now(), prep_minutes = $2::int, ready_by = now() + $2::int * interval '1 minute' where id = $1`, [partId, m]);
  await afterAnswer(tx, order.id);
});

export const rejectPart = (partId: number, ownerId: number | null, reason: string, expired = false) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (expired && part.status !== 'new') return;
  if (!['new', 'accepted', 'preparing'].includes(part.status)) throw bad('This order can no longer be rejected');
  if (part.arrived_at) throw bad('The rider is already here, so the order cannot be rejected');
  await tx.query(`update order_parts set status = 'rejected', reject_reason = $2 where id = $1`, [partId, reason]);
  if (expired) await notifyOwner(tx, part.restaurant_id, 'part_expired', { no: part.no }, { screen: 'order', id: part.id });
  const left = (await partsOf(tx, order.id)).filter((p) => LIVE_PART.includes(p.status));
  if (!left.length) { await closeOrder(tx, order, 'restaurant', 'The restaurant could not accept the order.'); return; }
  const coupon = order.coupon_id ? await one('select restaurant_id, type from coupons where id = $1', [order.coupon_id], tx) : null;
  const { refund, next } = removePart(order, part, false, Boolean(coupon?.restaurant_id), coupon?.type === 'FREE_DELIVERY');
  await tx.query('update orders set item_total=$2, delivery_fee=$3, delivery_saving=$4, packaging_fee=$5, discount=$6, total=$7 where id=$1',
    [order.id, next.item_total, next.delivery_fee, next.delivery_saving, next.packaging_fee, next.discount, next.total]);
  const pay = await one('select * from payments where order_id = $1', [order.id], tx);
  if (pay.status === 'paid') await addRefund(tx, order.id, Math.min(refund, pay.amount), `${part.name} could not accept the order`);
  else await tx.query('update payments set amount = $2 where id = $1', [pay.id, next.total]);
  await notify(tx, order.user_id, 'part_rejected', { name: part.name, no: order.customer_no }, { screen: 'order', id: order.id });
  // The rider was only waiting for this part: with everything else collected, the delivery can start.
  if (left.every((p) => p.status === 'picked_up')) await goToCustomer(tx, order);
  await afterAnswer(tx, order.id);
});

async function goToCustomer(tx: Tx, o: any) {
  await tx.query(`update orders set status = 'out_for_delivery', out_at = now() where id = $1`, [o.id]);
  await notify(tx, o.user_id, 'order_out', { no: o.customer_no }, { screen: 'track', id: o.id });
}

async function afterAnswer(tx: Tx, orderId: number) {
  const parts = await partsOf(tx, orderId);
  const o = await one('select * from orders where id = $1', [orderId], tx);
  if (!parts.some((p) => p.status === 'new') && !o.rider_id) await offerNext(tx, o);
  await pushOrder(tx, orderId);
}

export const startPreparing = (partId: number, ownerId: number) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (part.status !== 'accepted') throw bad('Please accept the order first');
  await tx.query(`update order_parts set status = 'preparing', preparing_at = now() where id = $1`, [partId]);
  if (order.status === 'confirmed') {
    await tx.query(`update orders set status = 'preparing', preparing_at = now() where id = $1`, [order.id]);
    await notify(tx, order.user_id, 'order_preparing', { name: part.name, no: order.customer_no }, { screen: 'track', id: order.id });
  }
  await pushOrder(tx, order.id);
});

export const setReadyTime = (partId: number, ownerId: number, minutes: number) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (!['new', 'accepted', 'preparing'].includes(part.status)) throw bad('The ready time can no longer be changed');
  await tx.query(`update order_parts set prep_minutes = $2::int, ready_by = case when status = 'new' then null else now() + $2::int * interval '1 minute' end where id = $1`, [partId, minutes]);
  await pushOrder(tx, order.id);
});

export const markReady = (partId: number, ownerId: number) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (part.status !== 'preparing') throw bad('This order is not being prepared');
  await tx.query(`update order_parts set status = 'ready', ready_at = now() where id = $1`, [partId]);
  await notify(tx, order.rider_id, 'order_ready', { name: part.name, no: order.no });
  await pushOrder(tx, order.id);
});

/** The rider reads out the code, the restaurant types it. */
export const verifyPickup = (partId: number, ownerId: number, code: string) => transaction(async (tx) => {
  const { order, part } = await lockPart(tx, partId, ownerId);
  if (part.pickup_verified_at) return;
  if (!part.arrived_at) throw bad('The rider has not arrived yet');
  if (part.status !== 'ready') throw bad('Please mark the order as ready first');
  if (!safeEqual(part.pickup_code, code)) { countTry(`pickup:${partId}`); throw bad('Wrong OTP. Please ask the rider again.', 'WRONG_CODE'); }
  clearTries(`pickup:${partId}`);
  await tx.query('update order_parts set pickup_verified_at = now() where id = $1', [partId]);
  await pushOrder(tx, order.id);
});

// ---------- dispatch ----------
const here = (r: any) => ({ lat: r.lat, lng: r.lng });
/** Restaurants still to visit, nearest first, starting from the given point. */
export function route(from: { lat: number; lng: number }, parts: any[]) {
  const left = [...parts], out: any[] = [];
  let at = from;
  while (left.length) {
    left.sort((a, b) => roadKm(at, a) - roadKm(at, b));
    const next = left.shift()!;
    out.push({ ...next, km: roadKm(at, next) });
    at = here(next);
  }
  return out;
}

/** Minutes until the rider reaches this restaurant, over the restaurants that come before it. Null when the rider is here already, has been here, or nobody knows where the rider is. */
export function minutesTo(rider: { lat: number | null; lng: number | null } | null | undefined, parts: any[], partId: number): number | null {
  const part = parts.find((p) => p.id === partId);
  if (rider?.lat == null || !part || part.arrived_at || !['accepted', 'preparing', 'ready'].includes(part.status)) return null;
  const at = parts.find((p) => p.arrived_at && p.status !== 'picked_up' && LIVE_PART.includes(p.status)); // waiting for the food of another restaurant
  let km = 0;
  for (const p of route(at ? here(at) : { lat: rider.lat, lng: rider.lng! }, parts.filter((p) => !p.arrived_at && ['accepted', 'preparing', 'ready'].includes(p.status)))) { km += p.km; if (p.id === partId) break; }
  return km > 60 ? null : Math.max(1, Math.round(km * 2.4)); // so far away is not a place on the way, but an old one
}

/** A rider who said no is asked again after this time, when nobody else took the order. */
const ASK_AGAIN_MINUTES = 5;
/** Admin is told when an order has waited this long for a rider. */
const NO_RIDER_MINUTES = 5;
/** Every restaurant has answered, and no rider has the order. */
const waiting = `o.rider_id is null and o.status in ('confirmed','preparing') and not exists (select 1 from order_parts p where p.order_id = o.id and p.status = 'new')`;
/** The same, for so long that an admin has to choose a rider. */
export const needsRider = `${waiting} and (select max(accepted_at) from order_parts p where p.order_id = o.id) < now() - interval '${NO_RIDER_MINUTES} minutes'`;
/** The app of a rider on duty sends its place every 10 seconds. After this time the app is probably closed. */
const QUIET_MINUTES = 2;

/** Offers the order to the nearest free rider. Returns false when nobody is available right now. */
export async function offerNext(tx: Tx, o: any): Promise<boolean> {
  const s = await getSettings();
  const parts = (await partsOf(tx, o.id)).filter((p) => LIVE_PART.includes(p.status));
  if (!parts.length || (await one(`select 1 from rider_offers where order_id = $1 and status = 'offered'`, [o.id], tx))) return false;
  const riders = await many(`select r.*, coalesce(r.located_at < now() - interval '${QUIET_MINUTES} minutes', true) quiet from riders r join users u on u.id = r.user_id
    where r.online and r.verified and not u.blocked and r.lat is not null
      and not exists (select 1 from orders x where x.rider_id = r.user_id and x.status not in ('delivered','cancelled'))
      and not exists (select 1 from rider_offers f where f.rider_id = r.user_id and (f.status = 'offered' or (f.order_id = $1 and f.created_at > now() - case when f.status = 'rejected' then interval '${ASK_AGAIN_MINUTES} minutes' else interval '60 seconds' end)))
    for update of r skip locked`, [o.id], tx);
  const best = riders.map((r) => ({ r, stops: route(here(r), parts) })).filter((x) => x.stops[0].km <= s.rider_radius_km).sort((a, b) => Number(a.r.quiet) - Number(b.r.quiet) || a.stops[0].km - b.stops[0].km)[0];
  if (!best) return false;
  const pickupKm = best.stops[0].km;
  const dropKm = Math.round((best.stops.slice(1).reduce((n, p) => n + p.km, 0) + roadKm(best.stops.at(-1), o.address)) * 10) / 10;
  await tx.query(`insert into rider_offers (order_id, rider_id, pickup_km, drop_km, fee, expires_at) values ($1,$2,$3,$4,$5, now() + $6 * interval '1 second')`,
    [o.id, best.r.user_id, pickupKm, dropKm, riderFee(pickupKm + dropKm, s.rider_base, s.rider_per_km), s.offer_seconds]);
  tx.after(() => emit(`user:${best.r.user_id}`, 'offer'));
  return true;
}

async function assign(tx: Tx, o: any, riderId: number, fee: number) {
  const rider = await one('select name from users where id = $1', [riderId], tx);
  await tx.query('update orders set rider_id = $2, rider_assigned_at = now(), rider_fee = $3, rider_done = false where id = $1', [o.id, riderId, fee]);
  await notify(tx, o.user_id, 'rider_assigned', { name: rider.name, no: o.customer_no }, { screen: 'track', id: o.id });
  for (const p of await partsOf(tx, o.id)) if (LIVE_PART.includes(p.status)) await notifyOwner(tx, p.restaurant_id, 'partner_rider', { name: rider.name, no: p.no }, { screen: 'order', id: p.id });
  await logActivity(tx, 'rider', `Rider ${rider.name} accepted order #ORD${o.no}`);
  await pushOrder(tx, o.id);
}

/** One order at a time. The rider's row stays locked, so an accepted offer and a choice of the admin at the same moment can never both win. */
async function freeRider(tx: Tx, riderId: number, orderId: number) {
  await tx.query('select 1 from riders where user_id = $1 for update', [riderId]);
  return !(await one(`select 1 from orders where rider_id = $1 and id <> $2 and status not in ('delivered','cancelled')`, [riderId, orderId], tx));
}

export const answerOffer = (offerId: number, riderId: number, accept: boolean) => transaction(async (tx) => {
  const ref = await one('select order_id from rider_offers where id = $1 and rider_id = $2', [offerId, riderId], tx);
  if (!ref) throw notFound('Order not found');
  const o = await lockOrder(tx, ref.order_id);
  const free = await freeRider(tx, riderId, o.id);
  const f = await one('select *, expires_at < now() as late from rider_offers where id = $1 for update', [offerId], tx);
  if (f.status !== 'offered' || (accept && (f.late || !free))) throw bad('This order is no longer available', 'OFFER_GONE');
  await tx.query('update rider_offers set status = $2 where id = $1', [offerId, accept ? 'accepted' : 'rejected']);
  if (accept) {
    if (o.rider_id || ['delivered', 'cancelled'].includes(o.status)) throw bad('This order is no longer available', 'OFFER_GONE');
    await assign(tx, o, riderId, f.fee);
  } else await offerNext(tx, o);
});

/** Admin gives the order to a chosen rider, or replaces the rider before the first pickup. */
export const assignRider = (orderId: number, riderId: number) => transaction(async (tx) => {
  const s = await getSettings();
  const o = await lockOrder(tx, orderId);
  const parts = (await partsOf(tx, orderId)).filter((p) => LIVE_PART.includes(p.status));
  if (['delivered', 'cancelled', 'payment_pending'].includes(o.status)) throw bad('This order is not active');
  if (parts.some((p) => p.status === 'new')) throw bad('Wait until every restaurant has answered');
  if (parts.some((p) => p.status === 'picked_up' || p.arrived_at)) throw bad('The current rider is already at the restaurant');
  if (o.rider_id === riderId) return;
  const free = await freeRider(tx, riderId, orderId);
  const r = await one(`select r.* from riders r join users u on u.id = r.user_id where r.user_id = $1 and r.verified and not u.blocked`, [riderId], tx);
  if (!r) throw bad('This rider is not verified');
  if (!free) throw bad('This rider is busy with another order');
  // What this rider was just asked about ends too. The search below offers that order to the next rider within a second.
  await tx.query(`update rider_offers set status = 'expired' where (order_id = $1 or rider_id = $2) and status = 'offered'`, [orderId, riderId]);
  await notify(tx, o.rider_id, 'rider_order_cancelled', { no: o.no });
  const stops = route(r.lat == null ? here(parts[0]) : here(r), parts);
  const km = stops.reduce((n, p) => n + p.km, 0) + roadKm(stops.at(-1), o.address);
  const old = o.rider_id;
  await assign(tx, o, riderId, riderFee(km, s.rider_base, s.rider_per_km));
  await notify(tx, riderId, 'rider_order', { no: o.no, name: stops[0].name }, { screen: 'home' }); // nobody asked this rider, so the order comes as a surprise
  if (old) tx.after(() => emit(`user:${old}`, 'order', { id: orderId }));
});

// ---------- rider ----------
async function riderOrder(tx: Tx, orderId: number, riderId: number) {
  const o = await lockOrder(tx, orderId);
  if (o.rider_id !== riderId) throw notFound('Order not found');
  if (['delivered', 'cancelled'].includes(o.status)) throw bad('This order is already closed');
  return o;
}

export const riderArrived = (orderId: number, riderId: number, partId: number) => transaction(async (tx) => {
  const o = await riderOrder(tx, orderId, riderId);
  const part = (await partsOf(tx, orderId)).find((p) => p.id === partId && LIVE_PART.includes(p.status));
  if (!part) throw notFound('Order not found');
  if (part.arrived_at) return;
  await tx.query('update order_parts set arrived_at = now() where id = $1', [partId]);
  if (['confirmed', 'preparing'].includes(o.status)) await tx.query(`update orders set status = 'on_the_way', on_the_way_at = now(), preparing_at = coalesce(preparing_at, now()) where id = $1`, [orderId]);
  const rider = await one('select name from users where id = $1', [riderId], tx);
  await notifyOwner(tx, part.restaurant_id, 'partner_arrived', { name: rider.name, no: part.no }, { screen: 'order', id: part.id });
  await pushOrder(tx, orderId);
});

export const riderPicked = (orderId: number, riderId: number, partId: number) => transaction(async (tx) => {
  const o = await riderOrder(tx, orderId, riderId);
  const parts = await partsOf(tx, orderId);
  const part = parts.find((p) => p.id === partId);
  if (!part || part.status === 'picked_up') return;
  if (!part.pickup_verified_at) throw bad('The restaurant must enter your pickup code first', 'NOT_VERIFIED');
  await tx.query(`update order_parts set status = 'picked_up', picked_at = now() where id = $1`, [partId]);
  if (!parts.some((p) => p.id !== partId && ['accepted', 'preparing', 'ready', 'new'].includes(p.status))) await goToCustomer(tx, o);
  await pushOrder(tx, orderId);
});

export const riderReached = async (orderId: number, riderId: number) => {
  await transaction(async (tx) => {
    const o = await riderOrder(tx, orderId, riderId);
    if (o.status !== 'out_for_delivery') throw bad('Please collect the whole order first');
    if (o.reached_at) return;
    await tx.query('update orders set reached_at = now() where id = $1', [orderId]);
    await notify(tx, o.user_id, 'rider_reached', { no: o.customer_no, code: o.delivery_code }, { screen: 'track', id: orderId });
    await pushOrder(tx, orderId);
  });
  await resendDeliveryCode(orderId, riderId, false).catch((e) => console.error('Delivery code SMS:', e.message));
};

export async function resendDeliveryCode(orderId: number, riderId: number, withNotice = true) {
  const o = await one(`select o.*, u.phone from orders o join users u on u.id = o.user_id where o.id = $1 and o.rider_id = $2 and o.status = 'out_for_delivery'`, [orderId, riderId]);
  if (!o) throw notFound('Order not found');
  countTry(`resend:${orderId}`, 4);
  if (withNotice) await transaction((tx) => notify(tx, o.user_id, 'rider_reached', { no: o.customer_no, code: o.delivery_code }, { screen: 'track', id: orderId }));
  if (o.phone) await sendCode(o.phone, o.delivery_code, 'delivery');
}

export const deliver = (orderId: number, riderId: number, code: string) => transaction(async (tx) => {
  const o = await riderOrder(tx, orderId, riderId);
  if (!o.reached_at) throw bad('Please mark that you reached the customer first');
  if (!safeEqual(o.delivery_code, code)) { countTry(`deliver:${orderId}`); throw bad('Wrong OTP. Please ask the customer again.', 'WRONG_CODE'); }
  clearTries(`deliver:${orderId}`);
  await completeDelivery(tx, o);
});

/** Marks the order delivered and books every rupee: restaurants, rider, cash, points. */
async function completeDelivery(tx: Tx, o: any) {
  const s = await getSettings();
  await tx.query(`update orders set status = 'delivered', delivered_at = now() where id = $1`, [o.id]);
  for (const p of await partsOf(tx, o.id)) {
    if (p.status !== 'picked_up') continue;
    await tx.query(`update order_parts set status = 'delivered' where id = $1`, [p.id]);
    const e = restaurantEarning(p, p.commission_pct ?? s.commission_pct, s.delivery_fee_share_pct);
    const add = (kind: string, amount: number, note: string) => amount && tx.query('insert into ledger (restaurant_id, order_id, part_id, kind, amount, note) values ($1,$2,$3,$4,$5,$6)', [p.restaurant_id, o.id, p.id, kind, amount, note]);
    await add('order_earning', e.order, `Order #${p.no}`);
    await add('delivery_fee', e.delivery, `Order #${p.no}`);
    await add('commission', -e.commission, `Order #${p.no}`);
  }
  await tx.query(`insert into ledger (rider_id, order_id, kind, amount, note) values ($1,$2,'delivery_earning',$3,$4)`, [o.rider_id, o.id, o.rider_fee, `Order #${o.no}`]);
  if (o.payment_type === 'cod') {
    await tx.query(`update payments set status = 'cod_collected', paid_at = now() where order_id = $1`, [o.id]);
    if (o.total) await tx.query(`insert into ledger (rider_id, order_id, kind, amount, note) values ($1,$2,'cash_collected',$3,$4)`, [o.rider_id, o.id, o.total, `Order #${o.no}`]);
  }
  // Referral: both people get points after the new customer's first delivered order.
  const u = await one('select u.referred_by, f.referral_code is null friend_left from users u left join users f on f.id = u.referred_by where u.id = $1', [o.user_id], tx);
  if (u.referred_by && !(await one(`select 1 from orders where user_id = $1 and status = 'delivered' and id <> $2`, [o.user_id, o.id], tx)))
    for (const id of u.friend_left ? [o.user_id] : [o.user_id, u.referred_by]) {
      await tx.query('insert into points_ledger (user_id, points, reason, order_id) values ($1,$2,$3,$4)', [id, s.points_referral, 'Invite reward', o.id]);
      await notify(tx, id, 'points', { points: s.points_referral }, { screen: 'points' });
    }
  await notify(tx, o.user_id, 'order_delivered', { no: o.customer_no }, { screen: 'rate', id: o.id });
  await logActivity(tx, 'order', `Order #ORD${o.no} delivered`);
  await pushOrder(tx, o.id);
}

/** Admin closes a delivery when the customer cannot give the code. */
export const adminDeliver = (orderId: number) => transaction(async (tx) => {
  const o = await lockOrder(tx, orderId);
  if (o.status !== 'out_for_delivery') throw bad('Only orders that are out for delivery can be completed');
  await completeDelivery(tx, o);
});

/** Where the rider is in the job. Decides which screen the rider app shows. */
export async function riderActive(riderId: number) {
  const o = await one(`select id from orders where rider_id = $1 and (status not in ('delivered','cancelled') or (status = 'delivered' and not rider_done)) order by id desc limit 1`, [riderId]);
  if (!o) return null;
  const view = await orderView(o.id, 'rider');
  const at = await one('select lat, lng from riders where user_id = $1', [riderId]);
  const live = view.parts.filter((p: any) => LIVE_PART.includes(p.status));
  const from = at?.lat == null ? live[0]?.restaurant ?? view.address : at;
  const stops = route(from, live.filter((p: any) => p.status !== 'picked_up').map((p: any) => ({ ...p, lat: p.restaurant.lat, lng: p.restaurant.lng })));
  const current = stops.find((p) => p.arrivedAt) ?? stops[0] ?? null;
  const step = view.status === 'delivered' ? 'complete' : current ? (current.arrivedAt ? 'pickup' : 'to_restaurant') : view.reachedAt ? 'verify' : 'to_customer';
  const dropKm = stops.length ? Math.round((roadKm(stops.at(-1), view.address) + stops.slice(1).reduce((n, p) => n + p.km, 0)) * 10) / 10 : roadKm(from, view.address);
  return { step, order: view, part: current, me: at?.lat == null ? null : at, pickupKm: current?.km ?? 0, dropKm, stopsLeft: stops.length };
}

// ---------- reading ----------
export async function orderView(id: number, role: 'customer' | 'owner' | 'rider' | 'admin' | 'public'): Promise<any> {
  const o = await one(`select o.*, u.name customer_name, u.phone customer_phone, p.status pay_status, p.paid_at, p.provider_payment_id
    from orders o join users u on u.id = o.user_id left join payments p on p.order_id = o.id where o.id = $1`, [id]);
  if (!o) throw notFound('Order not found');
  const parts = await many(`select p.*, r.name, r.logo, r.phone, r.address, r.city, r.state, r.pincode, r.lat, r.lng from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = $1 order by p.id`, [id]);
  const items = await many('select i.* from order_items i join order_parts p on p.id = i.part_id where p.order_id = $1 order by i.id', [id]);
  const rider = o.rider_id && (await one(`select u.id, u.name, u.photo, u.phone, r.vehicle, r.plate, r.lat, r.lng, r.located_at,
      (select round(avg(rider),1) from ratings where rider_id = u.id) rating, (select count(rider)::int from ratings where rider_id = u.id) rating_count
    from users u join riders r on r.user_id = u.id where u.id = $1`, [o.rider_id]));
  const active = !['delivered', 'cancelled'].includes(o.status);
  const rating = role === 'customer' || role === 'admin' ? await one('select overall, rider, comment from ratings where order_id = $1', [id]) : undefined;
  const refunds = role === 'customer' || role === 'admin' ? await many('select id, amount, reason, status, created_at from refunds where order_id = $1 order by id', [id]) : undefined;
  return {
    id: o.id, no: o.no, customerNo: o.customer_no, status: o.status, createdAt: o.created_at,
    times: { confirmed: o.confirmed_at, preparing: o.preparing_at, on_the_way: o.on_the_way_at, out_for_delivery: o.out_at, delivered: o.delivered_at, cancelled: o.cancelled_at },
    reachedAt: o.reached_at, riderAssignedAt: o.rider_assigned_at, cancelReason: o.cancel_reason, cancelledBy: o.cancelled_by,
    eta: etaNow(o, parts, rider), instructions: o.instructions, distanceKm: o.distance_km,
    address: role === 'public' ? { lat: o.address.lat, lng: o.address.lng, label: '', line: o.address.city, city: o.address.city, pincode: '' } : o.address,
    bill: { itemTotal: o.item_total, deliveryFee: o.delivery_fee, deliverySaving: o.delivery_saving, packagingFee: o.packaging_fee, discount: o.discount, couponCode: o.coupon_code, total: o.total, saving: o.discount + o.delivery_saving },
    payment: { type: o.payment_type, label: o.payment_label, status: o.pay_status, paidAt: o.paid_at },
    customer: role === 'public' ? undefined : { name: o.customer_name || 'Customer', phone: role === 'customer' || active || role === 'admin' ? o.customer_phone : null },
    deliveryCode: role === 'customer' && active ? o.delivery_code : undefined,
    shareToken: role === 'customer' ? o.share_token : undefined,
    canCancel: role === 'customer' && active && !parts.some((p) => p.status === 'picked_up'),
    riderFee: role === 'rider' || role === 'admin' ? (o.status === 'cancelled' ? 0 : o.rider_fee) : undefined,
    rider: rider ? { id: rider.id, name: rider.name, photo: rider.photo, phone: role === 'admin' || (active && role !== 'public') ? rider.phone : null, vehicle: rider.vehicle, plate: rider.plate, rating: rider.rating, ratingCount: rider.rating_count, lat: active ? rider.lat : null, lng: active ? rider.lng : null, locatedAt: rider.located_at } : null,
    rating, refunds,
    parts: parts.map((p) => ({
      id: p.id, no: p.no, status: p.status, itemTotal: p.item_total, deliveryFee: p.delivery_fee, packagingFee: p.packaging_fee, discount: p.discount, distanceKm: p.distance_km,
      prepMinutes: p.prep_minutes, expiresAt: p.expires_at, readyBy: p.ready_by, pickupVerified: Boolean(p.pickup_verified_at), rejectReason: p.reject_reason,
      pickupCode: role === 'rider' && active ? p.pickup_code : undefined,
      window: p.expires_at ? Math.round((new Date(p.expires_at).getTime() - new Date(o.confirmed_at ?? o.created_at).getTime()) / 1000) : null, riderMinutes: active ? minutesTo(rider, parts, p.id) : null,
      arrivedAt: p.arrived_at, acceptedAt: p.accepted_at, preparingAt: p.preparing_at, readyAt: p.ready_at, pickedAt: p.picked_at,
      restaurant: { id: p.restaurant_id, name: p.name, logo: p.logo, phone: role === 'public' ? null : p.phone, address: `${p.address}, ${p.city}${p.state ? ', ' + p.state : ''} - ${p.pincode}`, lat: p.lat, lng: p.lng },
      items: items.filter((i) => i.part_id === p.id).map((i) => ({ id: i.id, itemId: i.item_id, name: i.name, subtitle: i.subtitle, photo: i.photo, isVeg: i.is_veg, unitPrice: i.unit_price, qty: i.qty, options: i.options, optionIds: i.option_ids, note: i.note })),
    })),
  };
}

/** Minutes left until delivery, updated from the real progress of the order. */
function etaNow(o: any, parts: any[], rider: any) {
  if (['delivered', 'cancelled'].includes(o.status)) return null;
  if (o.status === 'out_for_delivery') {
    if (o.reached_at) return { min: 0, max: 1 };
    const km = rider?.lat != null ? roadKm(rider, o.address) : o.distance_km;
    const min = Math.max(1, Math.round(2 + km * 3));
    return { min, max: min + 5 };
  }
  const start = new Date(o.confirmed_at ?? o.created_at).getTime();
  const gone = Math.floor((Date.now() - start) / 60_000);
  const late = Math.max(0, ...parts.filter((p) => p.ready_by && ['accepted', 'preparing'].includes(p.status)).map((p) => Math.ceil((new Date(p.ready_by).getTime() - Date.now()) / 60_000)));
  const min = Math.max(5, late, o.eta_min - gone);
  return { min, max: min + Math.max(5, o.eta_max - o.eta_min) };
}

// ---------- background work, every second ----------
let running = false;
/** One order that fails must never stop the work on the others. */
async function each(what: string, rows: Promise<any[]>, work: (row: any) => Promise<unknown>) {
  let list: any[] = [];
  try { list = await rows; } catch (e) { console.error(`Background work failed: ${what}`, e); }
  for (const row of list) try { await work(row); } catch (e) { console.error(`Background work failed: ${what} ${row.id}`, e); }
}
export async function tick() {
  if (running) return;
  running = true;
  try {
    await each('unanswered order', many(`select p.id from order_parts p join orders o on o.id = p.order_id where p.status = 'new' and p.expires_at < now() and o.status <> 'cancelled' order by p.expires_at desc limit 100`),
      (p) => rejectPart(p.id, null, 'Not accepted in time', true));
    await each('rider offer', many(`select id, order_id, rider_id from rider_offers where status = 'offered' and expires_at < now() order by id desc limit 100`), (f) => transaction(async (tx) => {
      const o = await lockOrder(tx, f.order_id);
      const row = await one(`update rider_offers set status = 'expired' where id = $1 and status = 'offered' returning id`, [f.id], tx);
      if (!row) return;
      tx.after(() => emit(`user:${f.rider_id}`, 'offer'));
      if (!o.rider_id && !['delivered', 'cancelled'].includes(o.status)) await offerNext(tx, o);
    }));
    await each('rider search', many(`select o.id from orders o where ${waiting} and not exists (select 1 from rider_offers f where f.order_id = o.id and f.status = 'offered') order by random() limit 50`),
      (w) => transaction(async (tx) => { const o = await lockOrder(tx, w.id); if (!o.rider_id && ['confirmed', 'preparing'].includes(o.status)) await offerNext(tx, o); }));
    await each('no rider alert', many(`select o.id, o.no from orders o where ${needsRider}
        and not exists (select 1 from notifications n where n.user_id is null and n.link->>'alert' = 'no_rider' and n.link->>'id' = o.id::text) limit 100`),
      (o) => transaction((tx) => notifyAdmin(tx, 'No rider found', `Order #ORD${o.no} is waiting for a rider. Please choose one.`, { page: 'orders', id: o.id, alert: 'no_rider' })));
  } finally { running = false; }
}

/** What Burpsly owes a rider, and the customer cash that the rider still has to hand in. */
export const riderWallet = (id: number, db?: Db) => one(`select coalesce(sum(amount) filter (where kind in ('delivery_earning','bonus','payout','payout_reversal')),0)::float balance, coalesce(sum(amount) filter (where kind in ('cash_collected','cash_deposit')),0)::float cash from ledger where rider_id = $1`, [id], db);

/** One payout is at most 2 crore rupees (the column is an int). What is left follows with the next settlement. */
export const MAX_PAYOUT = 2_000_000_000;

/** Every day at the settlement hour: moves each restaurant's balance into a payout for Finance to send. */
export async function settle(force = false) {
  const s = await getSettings();
  const due = await one(`select (extract(hour from now()) >= $1) as now, not exists (select 1 from settings where key = 'last_settlement' and value #>> '{}' = current_date::text) as fresh`, [s.settlement_hour]);
  if (!force && !(due.now && due.fresh)) return 0;
  return transaction(async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(77001)`);
    if (!force && (await one(`select 1 from settings where key = 'last_settlement' and value #>> '{}' = current_date::text`, [], tx))) return 0;
    // "Settle now" is extra: the daily settlement still runs at its hour.
    if (!force) await tx.query(`insert into settings (key, value) values ('last_settlement', to_jsonb(current_date::text)) on conflict (key) do update set value = excluded.value`);
    const rows = await many(`select r.id, r.owner_id, (select b.id from bank_accounts b where b.user_id = r.owner_id and not b.deleted order by b.is_default desc, b.id limit 1) bank
      from restaurants r join ledger l on l.restaurant_id = r.id group by r.id having sum(l.amount) > 0 order by r.id`, [], tx);
    let n = 0;
    for (const r of rows) {
      if (!r.bank) continue; // stays in the balance until the owner adds an account
      // The owner may be taking the money out at this very moment: wait for that, then count again.
      await tx.query('select id from restaurants where id = $1 for no key update', [r.id]);
      const { balance } = await one('select least(sum(amount), $2)::int balance from ledger where restaurant_id = $1', [r.id, MAX_PAYOUT], tx);
      if (balance <= 0) continue;
      await createPayout(tx, { restaurant_id: r.id }, r.bank, balance, 'settlement');
      await notifyOwner(tx, r.id, 'settlement', { amount: inr(balance) }, { screen: 'payouts' });
      n++;
    }
    if (n) { await logActivity(tx, 'payout', `Settlement created for ${n} restaurants`); await notifyAdmin(tx, 'Settlement ready', `${n} payouts are waiting to be paid`, { page: 'payments' }); }
    return n;
  });
}

export async function createPayout(tx: Tx, who: { restaurant_id?: number; rider_id?: number }, bankId: number, amount: number, kind: 'withdrawal' | 'settlement') {
  const p = await one('insert into payouts (restaurant_id, rider_id, bank_account_id, amount, kind) values ($1,$2,$3,$4,$5) returning id', [who.restaurant_id ?? null, who.rider_id ?? null, bankId, amount, kind], tx);
  await tx.query(`insert into ledger (restaurant_id, rider_id, payout_id, kind, amount, note) values ($1,$2,$3,'payout',$4,$5)`, [who.restaurant_id ?? null, who.rider_id ?? null, p.id, -amount, kind === 'settlement' ? 'Daily settlement' : 'Withdrawal']);
  return p.id;
}
