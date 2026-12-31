/** Pure price calculations. Everything is in paise. No database access, so every rule can be tested directly. */
export type Line = { restaurantId: number; price: number; optionPrices: number[]; qty: number };
export type Fees = { id: number; delivery_fee: number; free_above: number | null; packaging_fee: number };
export type Coupon = {
  id: number; code: string; type: 'FLAT' | 'PERCENT' | 'FREE_DELIVERY'; value: number; max_discount: number | null;
  min_order: number; restaurant_id: number | null;
};
export type Part = { restaurantId: number; itemTotal: number; deliveryFee: number; deliverySaving: number; packagingFee: number; discount: number };
export type Bill = { itemTotal: number; deliveryFee: number; deliverySaving: number; packagingFee: number; discount: number; total: number; saving: number; parts: Part[] };

export const lineTotal = (l: Pick<Line, 'price' | 'optionPrices' | 'qty'>) => (l.price + l.optionPrices.reduce((a, b) => a + b, 0)) * l.qty;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Total the coupon looks at: one restaurant's items, or the whole cart for platform coupons. */
export const couponBase = (c: Pick<Coupon, 'restaurant_id'>, parts: Part[]) =>
  sum(parts.filter((p) => !c.restaurant_id || p.restaurantId === c.restaurant_id).map((p) => p.itemTotal));

export function couponDiscount(c: Coupon, parts: Part[]) {
  const base = couponBase(c, parts);
  if (!base || base < c.min_order) return 0;
  const raw = c.type === 'FLAT' ? c.value
    : c.type === 'PERCENT' ? Math.floor((base * c.value) / 100)
    : sum(parts.filter((p) => !c.restaurant_id || p.restaurantId === c.restaurant_id).map((p) => p.deliveryFee));
  const capped = Math.min(raw, c.max_discount ?? Infinity);
  return c.type === 'FREE_DELIVERY' ? capped : Math.min(capped, base);
}

export function calculateBill(lines: Line[], fees: Fees[], coupon?: Coupon | null): Bill {
  const parts: Part[] = fees
    .map((f) => {
      const itemTotal = sum(lines.filter((l) => l.restaurantId === f.id).map(lineTotal));
      const free = f.free_above != null && itemTotal >= f.free_above;
      return { restaurantId: f.id, itemTotal, deliveryFee: free ? 0 : f.delivery_fee, deliverySaving: free ? f.delivery_fee : 0, packagingFee: f.packaging_fee, discount: 0 };
    })
    .filter((p) => p.itemTotal > 0);
  const discount = coupon ? couponDiscount(coupon, parts) : 0;
  // A restaurant pays for its own coupon, so its share is stored on its part.
  if (coupon?.restaurant_id) for (const p of parts) if (p.restaurantId === coupon.restaurant_id) p.discount = discount;
  const t = { itemTotal: sum(parts.map((p) => p.itemTotal)), deliveryFee: sum(parts.map((p) => p.deliveryFee)), deliverySaving: sum(parts.map((p) => p.deliverySaving)), packagingFee: sum(parts.map((p) => p.packagingFee)) };
  return { ...t, discount, total: Math.max(0, t.itemTotal + t.deliveryFee + t.packagingFee - discount), saving: discount + t.deliverySaving, parts };
}

/** Amount to give back when one restaurant's part is rejected, and the new order totals. */
export function removePart(order: { item_total: number; delivery_fee: number; delivery_saving: number; packaging_fee: number; discount: number; total: number },
  part: { item_total: number; delivery_fee: number; delivery_saving: number; packaging_fee: number; discount: number }, isLast: boolean, restaurantCoupon: boolean, freeDelivery = false) {
  // A free-delivery coupon belongs to the delivery fees: what is left of them stays free.
  const share = isLast ? order.discount : restaurantCoupon ? part.discount : freeDelivery ? order.discount - Math.min(order.discount, order.delivery_fee - part.delivery_fee) : Math.round((order.discount * part.item_total) / order.item_total);
  const next = {
    item_total: order.item_total - part.item_total, delivery_fee: order.delivery_fee - part.delivery_fee, delivery_saving: order.delivery_saving - part.delivery_saving,
    packaging_fee: order.packaging_fee - part.packaging_fee, discount: order.discount - share, total: 0,
  };
  next.total = isLast ? 0 : Math.max(0, next.item_total + next.delivery_fee + next.packaging_fee - next.discount);
  return { refund: order.total - next.total, next };
}

/** What a restaurant receives for one delivered part. */
export function restaurantEarning(part: { item_total: number; packaging_fee: number; delivery_fee: number; discount: number }, commissionPct: number, deliverySharePct: number) {
  return {
    order: part.item_total + part.packaging_fee - part.discount,
    delivery: Math.round((part.delivery_fee * deliverySharePct) / 100),
    commission: Math.round(((part.item_total - part.discount) * commissionPct) / 100),
  };
}

export const riderFee = (km: number, base: number, perKm: number) => Math.round((base + perKm * km) / 100) * 100;

/** Delivery window in minutes, from cooking time and distance. */
export function eta(prepMinutes: number, km: number) {
  const min = Math.max(10, Math.round((prepMinutes + km * 3) / 5) * 5);
  return { min, max: min + 10 };
}
