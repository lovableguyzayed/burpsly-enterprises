import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateBill, couponDiscount, eta, removePart, restaurantEarning, riderFee, type Coupon } from '../src/services/pricing.ts';

const fees = [{ id: 1, delivery_fee: 4000, free_above: 19900, packaging_fee: 1000 }, { id: 2, delivery_fee: 4000, free_above: 19900, packaging_fee: 1000 }];
const line = (restaurantId: number, price: number, qty = 1, optionPrices: number[] = []) => ({ restaurantId, price, qty, optionPrices });
const coupon = (c: Partial<Coupon>): Coupon => ({ id: 1, code: 'X', type: 'FLAT', value: 0, max_discount: null, min_order: 0, restaurant_id: null, ...c });

test('the bill of the cart screenshot: 150 + 190 + 160 + 80, free delivery, 20 packaging = 600', () => {
  const b = calculateBill([line(1, 15000), line(1, 19000), line(2, 16000), line(2, 8000)], fees);
  assert.deepEqual([b.itemTotal, b.deliveryFee, b.deliverySaving, b.packagingFee, b.total, b.saving], [58000, 0, 8000, 2000, 60000, 8000]);
});
test('options are multiplied by quantity', () => { assert.equal(calculateBill([line(1, 15000, 2, [2000])], fees).itemTotal, 34000); });
test('delivery is charged below the free limit and free exactly at it', () => {
  assert.equal(calculateBill([line(1, 19899)], fees).deliveryFee, 4000);
  assert.equal(calculateBill([line(1, 19900)], fees).deliveryFee, 0);
});
test('a percent coupon stops at its highest discount', () => {
  const parts = calculateBill([line(1, 60000)], fees).parts;
  assert.equal(couponDiscount(coupon({ type: 'PERCENT', value: 20, max_discount: 8000 }), parts), 8000);
  assert.equal(couponDiscount(coupon({ type: 'PERCENT', value: 10 }), parts), 6000);
});
test('a coupon does nothing below its lowest order', () => {
  const parts = calculateBill([line(1, 39800)], fees).parts;
  assert.equal(couponDiscount(coupon({ value: 10000, min_order: 39900 }), parts), 0);
});
test('a flat coupon never makes the bill negative', () => {
  const b = calculateBill([line(1, 5000)], [{ ...fees[0], delivery_fee: 0, packaging_fee: 0 }], coupon({ value: 10000 }));
  assert.equal(b.total, 0);
});
test('a restaurant coupon counts only that restaurant and is paid by it', () => {
  const b = calculateBill([line(1, 20000), line(2, 50000)], fees, coupon({ type: 'PERCENT', value: 20, restaurant_id: 1 }));
  assert.equal(b.discount, 4000);
  assert.deepEqual(b.parts.map((p) => p.discount), [4000, 0]);
});
test('a free delivery coupon removes the delivery fee', () => {
  const b = calculateBill([line(1, 10000)], fees, coupon({ type: 'FREE_DELIVERY' }));
  assert.equal(b.total, 10000 + 1000);
});
test('refund of one rejected restaurant gives back its items, fees and share of the discount', () => {
  const order = { item_total: 60000, delivery_fee: 4000, delivery_saving: 0, packaging_fee: 2000, discount: 6000, total: 60000 };
  const part = { item_total: 20000, delivery_fee: 4000, delivery_saving: 0, packaging_fee: 1000, discount: 0 };
  const r = removePart(order, part, false, false);
  assert.deepEqual([r.refund, r.next.total, r.next.discount], [23000, 37000, 4000]);
  assert.equal(removePart(order, part, true, false).refund, 60000);
});
test('restaurant earning and commission', () => {
  assert.deepEqual(restaurantEarning({ item_total: 30000, packaging_fee: 1000, delivery_fee: 2500, discount: 5000 }, 10, 100), { order: 26000, delivery: 2500, commission: 2500 });
});
test('rider earns ₹45 for the 5.8 km of the screenshot', () => { assert.equal(riderFee(5.8, 1600, 500), 4500); });
test('delivery window', () => { assert.deepEqual(eta(20, 1.2), { min: 25, max: 35 }); });
