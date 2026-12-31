import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { crc32 } from 'node:zlib';
import { createApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { many, one, pool, transaction } from '../src/db/pool.ts';
import { createIndexes } from '../src/db/indexes.ts';
import { createSchema } from '../src/db/reset.ts';
import { clearTries, hashPassword, sha } from '../src/lib.ts';
import { setIo } from '../src/live.ts';
import { settle, tick } from '../src/services/orders.ts';
import { closeUnpaid } from '../src/services/payments.ts';
import { ipKeyGenerator } from 'express-rate-limit';
import pg from 'pg';
import { io as connect } from 'socket.io-client';

if (!config.databaseUrl.endsWith('_test')) throw new Error('Tests erase the database, so its name must end with _test');
const base = 'http://localhost:4999';
const { server, io } = createApp();
const refunds: any[] = [];
/** Payments and orders as Razorpay knows them. */
const payments: Record<string, any> = {}, amounts: Record<string, number> = {};
let refundFails = false, answerLost = false, razorpayDown = false;
const razorpay = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)).on('end', () => {
    const say = (o: any, status = 200) => { res.statusCode = status; res.end(JSON.stringify(o)); };
    const one = req.url!.match(/^\/payments\/([^/?]+)(\/capture)?$/), ofOrder = req.url!.match(/^\/orders\/([^/]+)\/payments$/);
    if (razorpayDown) return say({}, 503);
    if (one && req.method === 'GET') return payments[one[1]] ? say(payments[one[1]]) : say({ error: { description: 'The id provided does not exist' } }, 400);
    if (one?.[2]) { const p = payments[one[1]]; if (p.status !== 'authorized') return say({ error: { description: 'This payment has already been captured' } }, 400); p.status = 'captured'; p.captures = (p.captures ?? 0) + 1; return say(p); }
    if (ofOrder) return say({ items: Object.values(payments).filter((p) => p.order_id === ofOrder[1]) });
    if (req.method === 'GET') return res.end(JSON.stringify({ items: refunds.map((r, i) => ({ id: 'rfnd_' + (i + 1), status: 'processed', notes: r.notes })) }));
    const body = JSON.parse(b);
    if (body.receipt) amounts['order_' + body.receipt] = body.amount;
    if (req.url!.includes('refund')) { if (refundFails) { res.statusCode = 500; return res.end('{}'); } if (answerLost) { refunds.push({ url: req.url, ...body }); return void res.destroy(); } refunds.push({ url: req.url, ...body }); return res.end(JSON.stringify({ id: 'rfnd_' + refunds.length })); }
    res.end(JSON.stringify({ id: 'order_' + body.receipt }));
  });
});

type Api = (method: string, path: string, body?: any) => Promise<{ status: number; body: any }>;
const client = (token?: string): Api => async (method, path, body) => {
  const r = await fetch(base + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const guest = client();
const logs: string[] = [];
const print = console.log;
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('[development')) logs.push(s); else print(...a); };
const lastCode = () => logs.at(-1)!.match(/code: (\d+)/)![1];
async function login(phone: string, role: string) {
  assert.equal((await guest('POST', '/auth/otp', { phone, role })).status, 200);
  const r = await guest('POST', '/auth/otp/verify', { phone, role, code: lastCode() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { api: client(r.body.token), token: r.body.token, user: r.body.user, isNew: r.body.isNew };
}
const ok = async (p: ReturnType<Api>) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const fails = async (p: ReturnType<Api>, status: number, text?: RegExp) => { const r = await p; assert.equal(r.status, status, JSON.stringify(r.body)); if (text) assert.match(r.body.error, text); return r.body; };

let boss: Api, support: Api, finance: Api, cust: Api, custId: number, ownerA: Api, ownerB: Api, rider: Api, rider2: Api, riderId: number, rider2Id: number;
let A: number, B: number, itemA: number, itemB: number, needChoice: number, optionId: number, address: number, cod: number, upi: number;

before(async () => {
  await createSchema();
  for (const [n, r] of [['boss', 'super_admin'], ['help', 'support'], ['money', 'finance']]) await pool.query(`insert into admins (name, email, username, password_hash, role) values ($1,$1||'@example.com',$1,$2,$3)`, [n, await hashPassword('correct-horse-1'), r]);
  await new Promise<void>((r) => server.listen(4999, r));
  await new Promise<void>((r) => razorpay.listen(4998, r));
  const adm = async (login: string) => client((await ok(guest('POST', '/auth/admin/login', { login, password: 'correct-horse-1' }))).token);
  boss = await adm('boss'); support = await adm('help'); finance = await adm('money');
  const rest = (n: string, phone: string, lat: number) => ({ owner_name: n, owner_phone: phone, name: n, phone, address: 'Street 1', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat, lng: 77.62, cuisines: ['Pizza'], approved: true });
  A = (await ok(boss('POST', '/admin/restaurants', rest('Alpha', '9000000001', 12.93)))).id;
  B = (await ok(boss('POST', '/admin/restaurants', rest('Beta', '9000000002', 12.94)))).id;
  await pool.query(`update opening_hours set opens = '00:00', closes = '00:00'`);
  ownerA = (await login('9000000001', 'owner')).api; ownerB = (await login('9000000002', 'owner')).api;
  for (const [o, r] of [[ownerA, A], [ownerB, B]] as const) await ok(o('POST', `/partner/${r}/open`, { open: true }));
  const mk = async (o: Api, r: number, name: string, price: number, groups: any[] = []) => {
    let c = (await ok(o('GET', `/partner/${r}/menu`))).categories[0];
    c ??= await ok(o('POST', `/partner/${r}/categories`, { name: 'Main' }));
    return (await ok(o('POST', `/partner/${r}/items`, { category_id: c.id, name, price, prep_minutes: 15, is_veg: true, groups }))).id;
  };
  itemA = await mk(ownerA, A, 'Dosa', 20000); itemB = await mk(ownerB, B, 'Pasta', 30000);
  needChoice = await mk(ownerA, A, 'Burger', 15000, [{ name: 'Choose Patty', required: true, multiple: false, options: [{ name: 'Veg', price: 0 }, { name: 'Aloo', price: 1000 }] }]);
  for (const [p, n] of [['9000000003', 'Rider One'], ['9000000004', 'Rider Two']]) await ok(boss('POST', '/admin/riders', { name: n, phone: p, vehicle: 'Bike', plate: 'KA01AB1234', city: 'Bengaluru', verified: true }));
  const r1 = await login('9000000003', 'rider'), r2 = await login('9000000004', 'rider');
  rider = r1.api; riderId = r1.user.id; rider2 = r2.api; rider2Id = r2.user.id;
  const c = await login('9000000005', 'customer');
  assert.equal(c.isNew, true);
  cust = c.api; custId = c.user.id;
  await ok(cust('PUT', '/me', { name: 'Test Customer' }));
  address = (await ok(cust('POST', '/addresses', { label: 'Home', line: 'Line 1', city: 'Bengaluru', pincode: '560034', lat: 12.935, lng: 77.625 }))).id;
  cod = (await ok(cust('GET', '/payment-methods'))).methods[0].id;
  upi = (await ok(cust('POST', '/payment-methods', { type: 'upi', label: 'Google Pay' }))).id;
});
after(async () => { io.close(); server.close(); razorpay.close(); await pool.end(); });

const fill = async (items: [number, number][] = [[itemA, 1], [itemB, 1]]) => { await ok(cust('DELETE', '/cart')); let c: any; for (const [itemId, qty] of items) c = await ok(cust('POST', '/cart/items', { itemId, qty })); return c; };
const place = async (method = cod, items?: [number, number][]) => { const c = await fill(items); return (await ok(cust('POST', '/orders', { addressId: address, paymentMethodId: method, expectedTotal: c.bill.total }))).id as number; };
const partOf = async (id: number, r: number) => (await one('select * from order_parts where order_id = $1 and restaurant_id = $2', [id, r]));
const pay = (id: number) => one('select * from payments where order_id = $1', [id]);
const sign = (s: string, k = 'test_secret') => crypto.createHmac('sha256', k).update(s).digest('hex');
/** The customer pays at Razorpay. Returns what the payment page then reports to the server. */
const payAt = async (id: number, pid: string, change: object = {}) => {
  await ok(cust('POST', `/orders/${id}/pay`));
  const oid = (await pay(id)).provider_order_id;
  payments[pid] = { id: pid, order_id: oid, amount: amounts[oid], currency: 'INR', status: 'captured', ...change };
  return { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sign(`${oid}|${pid}`) };
};
const orderStatus = async (id: number) => (await one('select status from orders where id = $1', [id])).status;

test('login: wrong code, used code, unknown partner', async () => {
  await fails(guest('POST', '/auth/otp', { phone: '12345', role: 'customer' }), 400, /valid 10-digit/);
  await fails(guest('POST', '/auth/otp', { phone: '9111111111', role: 'owner' }), 404, /not registered/);
  await ok(guest('POST', '/auth/otp', { phone: '9111111112', role: 'customer' }));
  const code = lastCode(), wrong = code === '000000' ? '111111' : '000000';
  await fails(guest('POST', '/auth/otp', { phone: '9111111112', role: 'customer' }), 429);
  await fails(guest('POST', '/auth/otp/verify', { phone: '9111111112', role: 'customer', code: wrong }), 400, /Wrong OTP/);
  await ok(guest('POST', '/auth/otp/verify', { phone: '9111111112', role: 'customer', code }));
  await fails(guest('POST', '/auth/otp/verify', { phone: '9111111112', role: 'customer', code }), 400);
});
test('login: a code is locked after five wrong attempts, also when they arrive together', async () => {
  await ok(guest('POST', '/auth/otp', { phone: '9111111113', role: 'customer' }));
  const code = lastCode(), wrong = code === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 12 }, () => guest('POST', '/auth/otp/verify', { phone: '9111111113', role: 'customer', code: wrong })));
  await fails(guest('POST', '/auth/otp/verify', { phone: '9111111113', role: 'customer', code }), 429);
});
test('admin login is refused with a wrong password and nothing is stored in plain text', async () => {
  await fails(guest('POST', '/auth/admin/login', { login: 'boss', password: 'nope' }), 401);
  assert.doesNotMatch((await one(`select password_hash h from admins where username = 'boss'`)).h, /correct/);
});
test('permissions: every role sees only its own area', async () => {
  await fails(guest('GET', '/cart'), 401);
  await fails(cust('GET', '/rider/home'), 403);
  await fails(cust('GET', '/partner/outlets'), 403);
  await fails(cust('GET', '/admin/orders'), 401);
  await fails(ownerA('GET', '/cart'), 403);
  await fails(ownerA('GET', `/partner/${B}/menu`), 404);
  await fails(ownerA('PATCH', `/partner/${A}/items/${itemB}`, { active: false }), 404);
  await fails(support('POST', '/admin/riders', {}), 403);
  await fails(support('GET', '/admin/payouts'), 403);
  await fails(finance('GET', '/admin/customers'), 403);
  await fails(finance('PUT', '/admin/settings', { commission_pct: 1 }), 403);
  await fails(client('invalid')('GET', '/auth/me'), 401);
});
test('SQL text in a search is only text', async () => {
  const r = await ok(guest('GET', `/restaurants?q=${encodeURIComponent("'; drop table users; --")}`));
  assert.equal(r.restaurants.length, 0);
  assert.ok((await one('select count(*)::int n from users')).n > 0);
});
test('cart: required option, closed item, quantity and price change', async () => {
  await fails(cust('POST', '/cart/items', { itemId: needChoice, qty: 1 }), 400, /Choose Patty/);
  optionId = (await one(`select id from options where name = 'Aloo'`)).id;
  await ok(cust('DELETE', '/cart'));
  const c = await ok(cust('POST', '/cart/items', { itemId: needChoice, qty: 2, optionIds: [optionId] }));
  assert.equal(c.bill.itemTotal, 32000);
  await fails(cust('PATCH', `/cart/items/${c.groups[0].lines[0].id}`, { qty: 21 }), 400);
  await fails(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: 1 }), 409, /Prices/);
  await ok(ownerA('PATCH', `/partner/${A}/items/${needChoice}`, { active: false }));
  await fails(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }), 400, /not available/);
  await fails(cust('POST', '/orders', { addressId: 999999, paymentMethodId: cod, expectedTotal: c.bill.total }), 400);
});
test('a closed restaurant and an address too far away stop the order', async () => {
  const c = await fill([[itemA, 1]]);
  await ok(ownerA('POST', `/partner/${A}/open`, { open: false }));
  await fails(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }), 400, /closed/);
  await ok(ownerA('POST', `/partner/${A}/open`, { open: true }));
  const far = (await ok(cust('POST', '/addresses', { label: 'Far', line: 'Far', city: 'Mysuru', pincode: '570001', lat: 12.3, lng: 76.6 }))).id;
  await fails(cust('POST', '/orders', { addressId: far, paymentMethodId: cod, expectedTotal: c.bill.total }), 400, /does not deliver/);
  await ok(cust('DELETE', `/addresses/${far}`));
});

test('full order with two restaurants, cash payment, codes, money and rating', async () => {
  await ok(rider('POST', '/rider/location', { lat: 12.931, lng: 77.621 }));
  await ok(rider('POST', '/rider/online', { online: true }));
  const id = await place();
  const a = await partOf(id, A), b = await partOf(id, B);
  await fails(ownerB('POST', `/partner/${B}/orders/${a.id}/accept`), 404);
  await ok(ownerA('POST', `/partner/${A}/orders/${a.id}/accept`, { minutes: 20 }));
  assert.equal((await ok(rider('GET', '/rider/home'))).offer, null, 'no rider before every restaurant has answered');
  await ok(ownerB('POST', `/partner/${B}/orders/${b.id}/accept`));
  const { offer } = await ok(rider('GET', '/rider/home'));
  assert.equal(offer.pickups.length, 2);
  await fails(rider2('POST', `/rider/offers/${offer.id}/accept`), 404);
  let job = await ok(rider('POST', `/rider/offers/${offer.id}/accept`));
  assert.equal(job.step, 'to_restaurant');
  for (const [o, r, p] of [[ownerA, A, a], [ownerB, B, b]] as const) { await ok(o('POST', `/partner/${r}/orders/${p.id}/preparing`)); await ok(o('POST', `/partner/${r}/orders/${p.id}/ready`)); }
  for (let i = 0; i < 2; i++) {
    const p = job.part, [o, r] = p.restaurant.id === A ? [ownerA, A] : [ownerB, B];
    await fails(o('POST', `/partner/${r}/orders/${p.id}/verify-pickup`, { code: p.pickupCode }), 400, /not arrived/);
    job = await ok(rider('POST', `/rider/orders/${id}/arrived`, { partId: p.id }));
    await fails(rider('POST', `/rider/orders/${id}/picked`, { partId: p.id }), 400, /pickup code/);
    await fails(o('POST', `/partner/${r}/orders/${p.id}/verify-pickup`, { code: p.pickupCode === '0000' ? '1111' : '0000' }), 400, /Wrong/);
    assert.equal((await ok(o('GET', `/partner/${r}/orders/${p.id}`))).part.pickupCode, undefined, 'the restaurant never receives the code');
    await ok(o('POST', `/partner/${r}/orders/${p.id}/verify-pickup`, { code: p.pickupCode }));
    if (i === 0) await fails(rider('POST', `/rider/orders/${id}/reached`), 400);
    job = await ok(rider('POST', `/rider/orders/${id}/picked`, { partId: p.id }));
  }
  assert.equal(job.step, 'to_customer');
  await fails(cust('POST', `/orders/${id}/cancel`, { reason: 'late' }), 400, /collected/);
  const view = await ok(cust('GET', `/orders/${id}`));
  assert.equal(view.status, 'out_for_delivery');
  assert.equal((await ok(rider('GET', `/rider/orders/${id}`))).deliveryCode, undefined, 'the rider never receives the delivery code');
  assert.match(await (await fetch(`${base}/track/${view.shareToken}`)).text(), /data-lang="en"/);
  const pub = await (await fetch(`${base}/api/track/${view.shareToken}`)).json();
  assert.equal(JSON.stringify(pub).includes(view.deliveryCode), false);
  assert.equal(pub.rider.phone, undefined);
  await fails(rider('POST', `/rider/orders/${id}/deliver`, { code: view.deliveryCode }), 400, /reached/);
  await ok(rider('POST', `/rider/orders/${id}/reached`));
  await fails(rider('POST', `/rider/orders/${id}/deliver`, { code: view.deliveryCode === '0000' ? '1111' : '0000' }), 400, /Wrong/);
  job = await ok(rider('POST', `/rider/orders/${id}/deliver`, { code: view.deliveryCode }));
  assert.equal(job.step, 'complete');
  assert.equal(await ok(rider('POST', `/rider/orders/${id}/done`)), null);

  const led = await many('select kind, restaurant_id, rider_id, amount from ledger where order_id = $1', [id]);
  const get = (k: string, r?: number) => led.find((l) => l.kind === k && (!r || l.restaurant_id === r))?.amount;
  assert.deepEqual([get('order_earning', A), get('delivery_fee', A), get('commission', A)], [21000, 4000, -2000]);
  assert.equal(get('cash_collected'), 60000);
  assert.equal((await pay(id)).status, 'cod_collected');
  assert.equal(get('delivery_earning'), view.riderFee ?? (await one('select rider_fee from orders where id = $1', [id])).rider_fee);

  const rate = { overall: 5, rider: 5, comment: 'Nice', restaurants: [{ restaurantId: A, food: 5, packaging: 4 }, { restaurantId: B, food: 4, packaging: 4 }] };
  assert.deepEqual(await ok(cust('POST', `/orders/${id}/rating`, rate)), { rating: 10, bonus: 20 });
  await fails(cust('POST', `/orders/${id}/rating`, rate), 400, /already/);
  const inv = await ok(cust('POST', `/orders/${id}/invoice`));
  const pdf = await fetch(inv.url);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  await fails(rider('POST', '/rider/withdraw', { amount: 10000, bank_account_id: 1 }), 400, /bank account/);
});

test('online payment: unpaid orders stay hidden, a fake signature is refused, reports arriving twice count once', async () => {
  const id = await place(upi);
  assert.equal((await one('select status from orders where id = $1', [id])).status, 'payment_pending');
  assert.equal((await ok(ownerA('GET', `/partner/${A}/orders?tab=new`))).orders.length, 0);
  const { url } = await ok(cust('POST', `/orders/${id}/pay`));
  const page = await (await fetch(url)).text();
  assert.match(page, /Razorpay/); assert.doesNotMatch(page, /test_secret/);
  const good = await payAt(id, 'pay_1'), oid = good.razorpay_order_id;
  await fails(guest('POST', '/payments/verify', { razorpay_order_id: oid, razorpay_payment_id: 'pay_1', razorpay_signature: 'x'.repeat(64) }), 400);
  assert.equal((await pay(id)).status, 'created');
  const hook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: oid } } } });
  const send = (s: string) => fetch(base + '/api/payments/webhook', { method: 'POST', headers: { 'x-razorpay-signature': s, 'content-type': 'application/json' }, body: hook });
  assert.equal((await send('bad')).status, 400);
  await Promise.all([ok(guest('POST', '/payments/verify', good)), send(sign(hook, 'test_hook'))]);
  assert.equal((await one('select status from orders where id = $1', [id])).status, 'confirmed');
  assert.equal((await one(`select count(*)::int n from notifications where user_id = $1 and link->>'id' = $2`, [custId, String(id)])).n, 1);

  // One restaurant rejects: only its share comes back. The customer then cancels: the rest comes back.
  await fails(ownerA('POST', `/partner/${A}/orders/${(await partOf(id, A)).id}/reject`, {}), 400);
  await ok(ownerA('POST', `/partner/${A}/orders/${(await partOf(id, A)).id}/reject`, { reason: 'Out of stock' }));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(refunds.at(-1).amount, 25000);
  refundFails = true;
  await ok(cust('POST', `/orders/${id}/cancel`, { reason: 'Changed my mind' }));
  await new Promise((r) => setTimeout(r, 200));
  let f = await one(`select * from refunds where order_id = $1 order by id desc limit 1`, [id]);
  assert.deepEqual([f.status, f.amount], ['failed', 35000]);
  refundFails = false;
  await ok(finance('POST', `/admin/refunds/${f.id}/retry`));
  f = await one('select * from refunds where id = $1', [f.id]);
  assert.equal(f.status, 'done');
  assert.equal(refunds.reduce((n, r) => n + r.amount, 0), (await pay(id)).amount);
  await fails(cust('POST', `/orders/${id}/cancel`, { reason: 'again' }), 400);
});

test('an unanswered order is rejected in time, and an unanswered rider offer goes to the next rider', async () => {
  let id = await place(cod, [[itemA, 1]]);
  await pool.query(`update order_parts set expires_at = now() - interval '1 second' where order_id = $1`, [id]);
  await tick();
  assert.equal((await one('select status from orders where id = $1', [id])).status, 'cancelled');
  await ok(rider2('POST', '/rider/location', { lat: 12.96, lng: 77.62 }));
  await ok(rider2('POST', '/rider/online', { online: true }));
  id = await place(cod, [[itemA, 1]]);
  await ok(ownerA('POST', `/partner/${A}/orders/${(await partOf(id, A)).id}/accept`));
  const first = (await ok(rider('GET', '/rider/home'))).offer;
  assert.ok(first, 'the nearest rider is asked first');
  await pool.query(`update rider_offers set expires_at = now() - interval '1 second' where id = $1`, [first.id]);
  await fails(rider('POST', `/rider/offers/${first.id}/accept`), 400, /no longer/);
  await tick();
  const second = (await ok(rider2('GET', '/rider/home'))).offer;
  assert.ok(second);
  await ok(rider2('POST', `/rider/offers/${second.id}/accept`));
  await fails(rider2('POST', '/rider/online', { online: false }), 400, /active order/);
  await fails(boss('POST', `/admin/orders/${id}/rider`, { riderId: 999 }), 400);
  await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId }));
  assert.equal((await ok(rider2('GET', '/rider/home'))).active, null);
  assert.equal((await ok(rider('GET', '/rider/home'))).active.order.id, id);
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  void rider2Id;
});

test('coupons: first order only, limits, own offers', async () => {
  await ok(boss('POST', '/admin/offers', { code: 'first', title: 'First', type: 'PERCENT', value: 50, first_order: true }));
  await ok(boss('POST', '/admin/offers', { code: 'ONCE', title: 'Once', type: 'FLAT', value: 5000 }));
  await fails(boss('POST', '/admin/offers', { code: 'once', title: 'Again', type: 'FLAT', value: 5000 }), 400, /already/);
  await fails(boss('POST', '/admin/offers', { code: 'BIG', title: 'Big', type: 'PERCENT', value: 150 }), 400, /1 to 100/);
  await fill([[itemA, 2]]);
  await fails(cust('POST', '/cart/coupon', { code: 'FIRST' }), 400, /first order/);
  const c = await ok(cust('POST', '/cart/coupon', { code: 'once' }));
  assert.equal(c.bill.discount, 5000);
  const { id } = await ok(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }));
  await fill([[itemA, 1]]);
  await fails(cust('POST', '/cart/coupon', { code: 'ONCE' }), 400, /already used/);
  await ok(cust('POST', `/orders/${id}/cancel`, { reason: 'x' }));
  await ok(cust('POST', '/cart/coupon', { code: 'ONCE' }));
  const mine = await ok(ownerA('POST', `/partner/${A}/offers`, { code: 'ALPHA', title: 'A', type: 'FLAT', value: 1000 }));
  await fails(ownerB('PUT', `/partner/${B}/offers/${mine.id}`, { code: 'ALPHA', title: 'A', type: 'FLAT', value: 1 }), 404);
});

test('withdrawals never exceed the balance, also when two arrive together; settlement empties it', async () => {
  await ok(ownerA('POST', '/bank-accounts', { type: 'bank', holder: 'Alpha', account_no: '123456789012', ifsc: 'HDFC0001234' }));
  await fails(ownerA('POST', '/bank-accounts', { type: 'bank', holder: 'Alpha', account_no: '12', ifsc: 'HDFC0001234' }), 400);
  const acc = (await ok(ownerA('GET', '/bank-accounts')))[0];
  assert.equal(acc.account_no, undefined);
  const { balance } = await ok(ownerA('GET', `/partner/${A}/payouts`));
  assert.equal(balance, 23000);
  const both = await Promise.all([1, 2].map(() => ownerA('POST', `/partner/${A}/withdraw`, { amount: 15000, bank_account_id: acc.id })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  await fails(ownerB('POST', `/partner/${B}/withdraw`, { amount: 10000, bank_account_id: acc.id }), 400, /bank account/);
  const p = (await ok(finance('GET', '/admin/payouts?status=pending'))).rows[0];
  await fails(finance('POST', `/admin/payouts/${p.id}`, { status: 'paid', reference: '' }), 400);
  await ok(finance('POST', `/admin/payouts/${p.id}`, { status: 'rejected', reference: 'Wrong IFSC' }));
  await fails(finance('POST', `/admin/payouts/${p.id}`, { status: 'paid', reference: 'UTR123' }), 400, /closed/);
  assert.equal((await ok(ownerA('GET', `/partner/${A}/payouts`))).balance, 23000);
  assert.equal(await settle(true), 1, 'only the restaurant with a bank account is settled');
  assert.equal((await ok(ownerA('GET', `/partner/${A}/payouts`))).balance, 0);
});

test('referral, reward points and profile rules', async () => {
  const friend = await login('9000000009', 'customer');
  const code = (await ok(cust('GET', '/referral'))).code;
  await fails(friend.api('PUT', '/me', { name: 'F', referral: 'NOPE' }), 400);
  await ok(friend.api('PUT', '/me', { name: 'Friend', email: 'f@example.com', referral: code }));
  await fails(cust('PUT', '/me', { name: 'T', email: 'F@example.com' }), 400, /already used/);
  await fails(cust('POST', '/points/redeem'), 400, /100/);
  await pool.query(`insert into points_ledger (user_id, points, reason) values ($1,100,'test')`, [custId]);
  const both = await Promise.all([cust('POST', '/points/redeem'), cust('POST', '/points/redeem')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
});

test('uploads accept only real JPG and PNG files; rider documents are private', async () => {
  const send = async (path: string, api: string, bytes: Buffer, name = 'a.png') => { const f = new FormData(); f.set('file', new Blob([new Uint8Array(bytes)]), name); return fetch(base + '/api' + path, { method: 'POST', body: f, headers: { authorization: `Bearer ${api}` } }); };
  const r = await login('9000000010', 'customer');
  assert.equal((await send('/uploads', r.token, Buffer.from('<svg onload=alert(1)>'))).status, 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const up = await send('/uploads', r.token, png);
  assert.equal(up.status, 200);
  assert.equal((await fetch(base + (await up.json()).url)).status, 200);
  await mkdir(path.join(config.uploadDir, 'private'), { recursive: true });
  await writeFile(path.join(config.uploadDir, 'private', 'x.png'), png);
  // fetch() tidies an address before sending it, so these go out exactly as written.
  const raw = (at: string) => new Promise<number>((yes, no) => http.get({ port: 4999, path: at }, (a) => { a.resume(); yes(a.statusCode!); }).on('error', no));
  for (const at of ['private/x.png', '%70rivate/x.png', '/private/x.png', './private/x.png', 'x/../private/x.png', 'x/%2e%2e/private/x.png', 'private%2Fx.png', 'private%5Cx.png', 'PRIVATE/x.png'])
    assert.equal(await raw('/uploads/' + at), 404, at);
  assert.equal((await fetch(base + '/uploads/..%2f.env')).status, 404);
  assert.equal((await send('/uploads', r.token, Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]))).status, 400);
});

test('the place and other hidden data of a photo are not saved', async () => {
  const key = (await login('9000000012', 'customer')).token, dir = path.join(import.meta.dirname, '../seed-images');
  const send = async (bytes: Buffer) => { const f = new FormData(); f.set('file', new Blob([new Uint8Array(bytes)]), 'a.jpg'); return fetch(`${base}/api/uploads`, { method: 'POST', body: f, headers: { authorization: `Bearer ${key}` } }); };
  const saved = async (bytes: Buffer) => { const r = await send(bytes); assert.equal(r.status, 200); return Buffer.from(await (await fetch(base + (await r.json()).url)).arrayBuffer()); };
  const jpg = await readFile(path.join(dir, 'ananya.jpg')), part = (mark: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, mark, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  // A photo taken with a phone that was turned: how it was held (6), the name of the phone and the place
  const field = (tag: number, type: number, n: number, value: number) => { const f = Buffer.alloc(12); f.writeUInt16LE(tag, 0); f.writeUInt16LE(type, 2); f.writeUInt32LE(n, 4); f.writeUInt32LE(value, 8); return f; };
  const exif = Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\x03\0', 'latin1'), field(0x010f, 2, 12, 50), field(0x0112, 3, 1, 6), field(0x8825, 4, 1, 62), Buffer.alloc(4), Buffer.from('SECRETPHONE\0SECRETPLACE', 'latin1')]);
  const taken = Buffer.concat([jpg.subarray(0, 2), part(0xe1, exif), part(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0SECRETPLACE')), part(0xfe, Buffer.from('SECRETPLACE')), jpg.subarray(2), Buffer.from('a short film, SECRETPLACE')]);
  const got = await saved(taken), turn = got.indexOf('Exif');
  assert.ok(taken.includes('SECRETPLACE') && !got.includes('SECRET'), 'nothing hidden is left');
  assert.equal(got.readUInt16BE(turn + 24), 6, 'it still knows how the phone was held');
  assert.deepEqual(Buffer.concat([got.subarray(0, 2), got.subarray(38)]), jpg, 'the picture is the same');
  assert.deepEqual(await saved(jpg), jpg, 'a photo without hidden data stays as it is');

  const text = Buffer.from('Place\0SECRETPLACE'), chunk = Buffer.concat([Buffer.alloc(4), Buffer.from('tEXt'), text, Buffer.alloc(4)]);
  chunk.writeUInt32BE(text.length); chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  assert.deepEqual(await saved(Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33), Buffer.from('SECRETPLACE')])), png);

  // Files that only begin like a photo
  for (const bad of [Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2]), Buffer.concat([jpg.subarray(0, 3), Buffer.alloc(500, 0xff)]), png.subarray(0, 33), png.subarray(0, 9)]) assert.equal((await send(bad)).status, 400);
});

test('support: messages stay with their owner', async () => {
  const t = await ok(cust('POST', '/tickets', { subject: 'Help', body: 'Hello' }));
  await fails(ownerA('GET', `/tickets/${t.id}`), 404);
  await ok(support('POST', `/admin/tickets/${t.id}/reply`, { body: 'We are looking into it' }));
  assert.equal((await ok(cust('GET', `/tickets/${t.id}`))).messages.length, 2);
  await ok(support('POST', `/admin/tickets/${t.id}/status`, { status: 'resolved' }));
  await fails(support('POST', '/admin/tickets/999999/status', { status: 'resolved' }), 404);
  await fails(cust('POST', `/tickets/${t.id}/messages`, { body: 'x' }), 400, /closed/);
});

test('blocking a customer ends the session at once', async () => {
  const x = await login('9000000011', 'customer');
  await ok(support('POST', `/admin/customers/${x.user.id}/block`, { blocked: true }));
  await fails(x.api('GET', '/auth/me'), 401);
  await fails(guest('POST', '/auth/otp', { phone: '9000000011', role: 'customer' }), 403, /blocked/);
});

test('every read page answers', async () => {
  for (const p of ['/home', '/restaurants?category=Pizza&sort=rating&rating=1', `/restaurants/${A}`, `/restaurants/${A}/reviews`, `/items/${itemA}`, '/offers', '/orders?tab=completed&q=dosa&days=30', '/orders/counts', '/favorites', '/searches', '/points', '/notifications', '/tickets', '/config', '/route?points=12.9,77.6;12.95,77.61']) await ok(cust('GET', p));
  for (const p of ['dashboard', 'insights', 'orders', 'report', 'menu', 'offers', 'earnings', 'earnings/analysis?by=daily', 'earnings/analysis?by=weekly', 'earnings/analysis?by=monthly', 'earnings/analysis?by=yearly', 'transactions?kind=orders', 'payouts', 'settings', `items/${itemA}`]) await ok(ownerA('GET', `/partner/${A}/${p}`));
  for (const p of ['/rider/earnings?by=day', '/rider/earnings?by=week', '/rider/earnings?by=month', '/rider/orders', '/rider/wallet', '/rider/profile']) await ok(rider('GET', p));
  for (const p of ['me', 'dashboard', 'badges', 'activity', 'orders?q=ORD1&status=active&city=Bengaluru', 'orders/1', 'riders?status=free&q=one', `riders/${riderId}`, 'restaurants?q=al&status=open', 'customers?q=test', `customers/${custId}`, 'menu?status=veg&q=do', 'payments', 'payouts', 'refunds?status=done', 'cash', 'offers', 'inbox', 'campaigns', 'tickets?status=open', 'reports', 'settings', 'users', 'dashboard?city=Bengaluru']) await ok(boss('GET', `/admin/${p}`));
  assert.equal((await ok(boss('GET', '/admin/dashboard'))).now.orders > 0, true);
});
test('settings: wrong values are refused, right ones are used', async () => {
  await fails(boss('PUT', '/admin/settings', { commission_pct: 90 }), 400);
  assert.equal((await ok(boss('PUT', '/admin/settings', { commission_pct: 12.5, unknown: 1 }))).commission_pct, 12.5);
});
test('website: both languages, legal pages, contact form', async () => {
  const get = async (p: string) => { const r = await fetch(base + p); return { status: r.status, text: await r.text() }; };
  assert.match((await get('/')).text, /Two kitchens/); assert.match((await get('/?lang=hi')).text, /<html lang="hi">/);
  for (const p of ['/terms', '/privacy?lang=hi', '/fonts/inter-400.ttf', '/public/site/site.css']) assert.equal((await get(p)).status, 200, p);
  await fails(guest('POST', '/support/public', { phone: '123', body: 'x', role: 'owner', topic: 'Join as a restaurant' }), 400);
  await ok(guest('POST', '/support/public', { phone: '9811100022', body: 'Please call me', role: 'owner', topic: 'Join as a restaurant' }));
  assert.equal((await one('select subject from tickets order by id desc limit 1')).subject, 'Join as a restaurant');
});

test('trial server: the rider is only moved when a restaurant is near', async () => {
  const at = () => one('select lat, lng from riders where user_id = $1', [riderId]);
  await ok(rider('POST', '/rider/location', { lat: 12.931, lng: 77.621 }));
  (config as any).demo = true;
  try {
    await ok(rider('POST', '/rider/location', { lat: 28.6, lng: 77.2 }));
    assert.deepEqual(await at(), { lat: 12.931, lng: 77.621 }, 'far from every restaurant: ignored');
    await ok(rider('POST', '/rider/location', { lat: 12.95, lng: 77.63 }));
    assert.deepEqual(await at(), { lat: 12.95, lng: 77.63 }, 'near a restaurant: used');
  } finally { (config as any).demo = false; }
});

// ---------- found in the audit of 31 December 2026 ----------
const act = (o: Api, r: number, p: number, action: string, body: any = {}) => o('POST', `/partner/${r}/orders/${p}/${action}`, body);
const onDuty = async () => { await ok(rider2('POST', '/rider/online', { online: false })); await ok(rider('POST', '/rider/location', { lat: 12.931, lng: 77.621 })); await ok(rider('POST', '/rider/online', { online: true })); };
const quiet = async (fn: () => Promise<unknown>) => { const e = console.error; console.error = () => {}; try { await fn(); } finally { console.error = e; } };

test('a restaurant that rejects after the other part was collected does not block the delivery', async () => {
  await onDuty();
  const id = await place(), a = await partOf(id, A), b = await partOf(id, B);
  await ok(act(ownerA, A, a.id, 'accept')); await ok(act(ownerB, B, b.id, 'accept'));
  await ok(rider('POST', `/rider/offers/${(await ok(rider('GET', '/rider/home'))).offer.id}/accept`));
  await ok(act(ownerA, A, a.id, 'preparing')); await ok(act(ownerA, A, a.id, 'ready'));
  await ok(rider('POST', `/rider/orders/${id}/arrived`, { partId: a.id }));
  await ok(act(ownerA, A, a.id, 'verify-pickup', { code: a.pickup_code }));
  await ok(rider('POST', `/rider/orders/${id}/picked`, { partId: a.id }));
  assert.equal((await one('select status from orders where id = $1', [id])).status, 'on_the_way');
  await ok(act(ownerB, B, b.id, 'reject', { reason: 'Out of stock' }));
  const o = await one('select status, out_at, delivery_code, total from orders where id = $1', [id]);
  assert.equal(o.status, 'out_for_delivery'); assert.ok(o.out_at);
  await ok(rider('POST', `/rider/orders/${id}/reached`));
  assert.equal((await ok(rider('POST', `/rider/orders/${id}/deliver`, { code: o.delivery_code }))).step, 'complete');
  assert.equal((await pay(id)).amount, o.total);
  assert.equal((await one(`select amount from ledger where order_id = $1 and kind = 'cash_collected'`, [id])).amount, o.total);
  await ok(rider('POST', `/rider/orders/${id}/done`));
});

test('free delivery stays free when one restaurant rejects', async () => {
  await ok(boss('POST', '/admin/offers', { code: 'FREEDEL', title: 'Free delivery', type: 'FREE_DELIVERY' }));
  await fill();
  const c = await ok(cust('POST', '/cart/coupon', { code: 'FREEDEL' }));
  const { id } = await ok(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }));
  await ok(act(ownerA, A, (await partOf(id, A)).id, 'reject', { reason: 'Out of stock' }));
  const o = await one('select item_total, delivery_fee, packaging_fee, discount, total from orders where id = $1', [id]);
  assert.deepEqual(o, { item_total: 30000, delivery_fee: 4000, packaging_fee: 1000, discount: 4000, total: 31000 });
  await ok(cust('POST', `/orders/${id}/cancel`, { reason: 'x' }));
});

test('no rider: admin is told once, and a rider who said no is asked again later', async () => {
  await ok(rider('POST', '/rider/online', { online: false })); await ok(rider2('POST', '/rider/online', { online: false }));
  const id = await place(cod, [[itemA, 1]]), alerts = async () => (await one(`select count(*)::int n from notifications where user_id is null and link->>'alert' = 'no_rider' and link->>'id' = $1`, [String(id)])).n;
  await ok(act(ownerA, A, (await partOf(id, A)).id, 'accept'));
  await tick(); assert.equal(await alerts(), 0);
  await pool.query(`update order_parts set accepted_at = now() - interval '6 minutes' where order_id = $1`, [id]);
  await tick(); await tick(); assert.equal(await alerts(), 1);
  await onDuty(); await tick();
  await ok(rider('POST', `/rider/offers/${(await ok(rider('GET', '/rider/home'))).offer.id}/reject`));
  await tick(); assert.equal((await ok(rider('GET', '/rider/home'))).offer, null, 'not asked again at once');
  await pool.query(`update rider_offers set created_at = now() - interval '6 minutes' where order_id = $1`, [id]);
  await tick(); assert.ok((await ok(rider('GET', '/rider/home'))).offer);
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
});

test('a rider whose app went quiet is asked after the riders whose app is open', async () => {
  await onDuty();
  await ok(rider2('POST', '/rider/location', { lat: 12.96, lng: 77.62 })); await ok(rider2('POST', '/rider/online', { online: true }));
  await pool.query(`update riders set located_at = now() - interval '9 hours' where user_id = $1`, [riderId]);
  const id = await place(cod, [[itemA, 1]]);
  await ok(act(ownerA, A, (await partOf(id, A)).id, 'accept'));
  assert.ok((await ok(rider2('GET', '/rider/home'))).offer, 'farther away, but the app is open');
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  await onDuty();
});

test('a cancelled order is not shown to the rider as money earned', async () => {
  await onDuty();
  const id = await place(cod, [[itemA, 1]]);
  await ok(act(ownerA, A, (await partOf(id, A)).id, 'accept'));
  await ok(rider('POST', `/rider/offers/${(await ok(rider('GET', '/rider/home'))).offer.id}/accept`));
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  assert.equal((await ok(rider('GET', '/rider/orders'))).rows.find((o: any) => o.id === id).rider_fee, 0);
  assert.equal((await ok(rider('GET', `/rider/orders/${id}`))).riderFee, 0);
  assert.equal(await one(`select 1 from ledger where order_id = $1 and kind = 'delivery_earning'`, [id]), undefined);
});

test('background work: one broken order does not stop the others', async () => {
  const broken = await place(cod, [[itemA, 1]]), good = await place(cod, [[itemB, 1]]);
  await pool.query(`update order_parts set expires_at = now() - interval '1 second' where order_id = any($1)`, [[broken, good]]);
  const p = await pay(broken);
  await pool.query('delete from payments where id = $1', [p.id]);
  await quiet(tick);
  assert.equal((await one('select status from orders where id = $1', [good])).status, 'cancelled');
  await pool.query(`insert into payments (order_id, provider, amount, status) values ($1,'cod',$2,'cod_due')`, [broken, p.amount]);
  await tick();
  assert.equal((await one('select status from orders where id = $1', [broken])).status, 'cancelled');
});

test('settling by hand does not switch off the daily settlement', async () => {
  await pool.query(`delete from settings where key = 'last_settlement'`);
  await settle(true);
  assert.equal(await one(`select 1 from settings where key = 'last_settlement'`), undefined);
});

test('a refund whose answer got lost is not sent twice', async () => {
  const id = await place(upi);
  await ok(guest('POST', '/payments/verify', await payAt(id, 'pay_lost')));
  const before = refunds.length;
  answerLost = true;
  await quiet(async () => { await ok(cust('POST', `/orders/${id}/cancel`, { reason: 'x' })); await new Promise((r) => setTimeout(r, 200)); });
  answerLost = false;
  const f = await one('select * from refunds where order_id = $1', [id]);
  assert.equal(f.status, 'failed'); assert.equal(refunds.length, before + 1);
  await ok(finance('POST', `/admin/refunds/${f.id}/retry`));
  assert.equal(refunds.length, before + 1, 'Razorpay already had it');
  assert.equal((await one('select status from refunds where id = $1', [f.id])).status, 'done');
});

test('impossible dates and numbers never end in a server error', async () => {
  for (const p of ['/orders?days=1.5', '/orders?days=99999999999', '/orders?before=1.5', '/orders?q=%00']) assert.ok((await cust('GET', p)).status < 500, p);
  for (const p of ['dashboard?date=2026-13-45', 'dashboard?date=2026-02-31', 'orders?date=2026-13-45', 'orders?page=99999999999999999999', 'orders?page=1.5']) assert.ok((await boss('GET', `/admin/${p}`)).status < 500, p);
  for (const p of ['orders?before=1.5', 'transactions?before=1.5', 'earnings/analysis?by=daily&date=2026-13-45']) assert.ok((await ownerA('GET', `/partner/${A}/${p}`)).status < 500, p);
  assert.ok((await rider('GET', '/rider/orders?before=1.5')).status < 500);
  assert.equal((await ok(cust('PUT', '/me', { name: 'Test\u0000 Customer' }))).name, 'Test Customer');
  await fails(boss('POST', '/admin/offers', { code: 'BADDAY', title: 'x', type: 'FLAT', value: 100, ends_at: '2026-13-45' }), 400, /date/);
});

test('an admin who is switched off loses the live connection at once', async () => {
  const { id } = await ok(boss('POST', '/admin/users', { name: 'Temp', email: 'temp@example.com', username: 'temp', role: 'support', active: true, password: 'correct horse battery' }));
  const { token } = await ok(guest('POST', '/auth/admin/login', { login: 'temp', password: 'correct horse battery' }));
  const s = connect(base, { auth: { token }, transports: ['websocket'], reconnection: false });
  try {
    await new Promise<void>((yes, no) => { s.on('connect', () => yes()); s.on('connect_error', no); });
    const gone = new Promise<string>((yes) => s.on('disconnect', yes));
    await ok(boss('PUT', `/admin/users/${id}`, { name: 'Temp', email: 'temp@example.com', username: 'temp', role: 'support', active: false }));
    assert.equal(await Promise.race([gone, new Promise((r) => setTimeout(() => r('still connected'), 3000))]), 'io server disconnect');
  } finally { s.close(); }
});

test('online payment: reserved money is taken, a payment that does not fit is refused', async () => {
  // Razorpay only reserved the money: it is taken once, although the page and the webhook report together.
  const id = await place(upi), good = await payAt(id, 'pay_res', { status: 'authorized' });
  const hook = JSON.stringify({ event: 'payment.authorized', payload: { payment: { entity: { id: 'pay_res', order_id: good.razorpay_order_id } } } });
  const sent = fetch(base + '/api/payments/webhook', { method: 'POST', headers: { 'x-razorpay-signature': sign(hook, 'test_hook'), 'content-type': 'application/json' }, body: hook });
  await quiet(async () => { await Promise.all([ok(guest('POST', '/payments/verify', good)), sent]); });
  assert.deepEqual([payments.pay_res.status, payments.pay_res.captures, await orderStatus(id)], ['captured', 1, 'confirmed']);

  for (const [name, wrong] of [['failed', { status: 'failed' }], ['too little', { amount: 100 }], ['another order', { order_id: 'order_other' }], ['given back', { status: 'refunded' }]] as const) {
    const no = await place(upi);
    await quiet(async () => { await fails(guest('POST', '/payments/verify', await payAt(no, 'pay_' + name.replace(' ', ''), wrong)), 400); });
    assert.equal(await orderStatus(no), 'payment_pending', name);
    await ok(cust('POST', `/orders/${no}/cancel`, { reason: 'x' }));
  }
});

test('online payment: a paid order nobody reported is found before it is closed', async () => {
  const old = (id: number) => pool.query(`update orders set created_at = now() - interval '31 minutes' where id = $1`, [id]);
  const paid = await place(upi); await payAt(paid, 'pay_silent'); await old(paid);
  const unpaid = await place(upi); await ok(cust('POST', `/orders/${unpaid}/pay`)); await old(unpaid);
  const never = await place(upi); await old(never);
  razorpayDown = true;
  await quiet(closeUnpaid);
  assert.equal(await orderStatus(paid), 'payment_pending', 'without an answer nothing is closed');
  razorpayDown = false;
  await closeUnpaid();
  assert.deepEqual([await orderStatus(paid), await orderStatus(unpaid), await orderStatus(never)], ['confirmed', 'cancelled', 'cancelled']);

  // Paid and cancelled at the same moment: the money comes back.
  const quick = await place(upi); await payAt(quick, 'pay_quick');
  await ok(cust('POST', `/orders/${quick}/cancel`, { reason: 'x' }));
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual([await orderStatus(quick), (await one('select sum(amount)::int n from refunds where order_id = $1', [quick])).n], ['cancelled', (await pay(quick)).amount]);

  // Tapping "Open payment page" again also finds it.
  const again = await place(upi); await payAt(again, 'pay_again');
  assert.match(await (await fetch((await ok(cust('POST', `/orders/${again}/pay`))).url)).text(), /Payment received/);
  assert.equal(await orderStatus(again), 'confirmed');
});

test('a bill that a coupon covers completely needs no online payment', async () => {
  const { delivery_fee, packaging_fee } = await one('select delivery_fee, packaging_fee from restaurants where id = $1', [A]);
  await pool.query('update restaurants set delivery_fee = 0, packaging_fee = 0 where id = $1', [A]);
  await ok(boss('POST', '/admin/offers', { code: 'FULLFREE', title: 'All free', type: 'FLAT', value: 1_000_000, min_order: 0 }));
  await fill([[itemA, 1]]);
  const c = await ok(cust('POST', '/cart/coupon', { code: 'FULLFREE' }));
  assert.equal(c.bill.total, 0);
  const r = await ok(cust('POST', '/orders', { addressId: address, paymentMethodId: upi, expectedTotal: 0 }));
  assert.equal(r.needsPayment, false);
  assert.equal(await orderStatus(r.id), 'confirmed');
  await ok(cust('POST', `/orders/${r.id}/cancel`, { reason: 'x' }));
  assert.equal(await one('select 1 from refunds where order_id = $1', [r.id]), undefined);
  await pool.query('update restaurants set delivery_fee = $2, packaging_fee = $3 where id = $1', [A, delivery_fee, packaging_fee]);
});

test('the server goes on when the database closes its connections', async () => {
  const cut = async () => { const c = new pg.Client({ connectionString: config.databaseUrl }); await c.connect(); await c.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()'); await c.end(); await new Promise((r) => setTimeout(r, 100)); };
  await quiet(async () => {
    await Promise.all([1, 2, 3].map(() => pool.query('select pg_sleep(0.02)')));
    await cut();
    assert.equal((await fetch(base + '/health')).status, 200);
    // In the middle of a transaction the caller gets an error, and nothing else breaks.
    await assert.rejects(transaction(async (tx) => { await tx.query('select 1'); await cut(); await tx.query('select 1'); }));
    // The first error is reported, not the one of the failed rollback.
    await assert.rejects(transaction(async () => { await cut(); throw new Error('the real reason'); }), /the real reason/);
    assert.equal((await fetch(base + '/health')).status, 200);
  });
});

test('login codes: one message at a time, a failed message does not count, limits per day and per address', async () => {
  const real = globalThis.fetch, sent: string[] = [];
  let answer: () => Promise<Response> = async () => new Response('{"type":"success"}');
  globalThis.fetch = (async (u: any, i: any) => (String(u).startsWith('https://control.msg91.com') ? (sent.push(JSON.parse(i.body).recipients[0].otp), answer()) : real(u, i))) as typeof fetch;
  Object.assign(config.sms, { provider: 'msg91', msg91Key: 'k', msg91Template: 't' });
  try {
    const ask = (phone: string, role = 'customer') => guest('POST', '/auth/otp', { phone, role });
    // A slow service: twelve requests together send one message.
    answer = async () => { await new Promise((r) => setTimeout(r, 300)); return new Response('{"type":"success"}'); };
    const all = await Promise.all(Array.from({ length: 12 }, () => ask('9222222221')));
    assert.deepEqual([sent.length, all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 429).length], [1, 1, 11]);
    // The service answers 200 but refuses: the person is told, and can try again at once.
    answer = async () => new Response('{"type":"error","message":"Authentication failure"}');
    await quiet(async () => { await fails(ask('9222222222'), 502); await fails(ask('9222222222'), 502); });
    answer = async () => new Response('{"type":"success"}');
    await ok(ask('9222222222'));
    // The 4 digits that an older restaurant app gets cannot be guessed: after 20 wrong codes in a day even the right one is refused.
    for (let i = 0; i < 4; i++) {
      await pool.query(`update otps set created_at = created_at - interval '61 minutes' where phone = '9000000002'`);
      await ok(ask('9000000002', 'owner'));
      for (let n = 0; n < 5; n++) await fails(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: sent.at(-1) === '0000' ? '1111' : '0000' }), 400, /Wrong OTP/);
    }
    await pool.query(`update otps set created_at = created_at - interval '61 minutes' where phone = '9000000002'`);
    await ok(ask('9000000002', 'owner'));
    await fails(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: sent.at(-1) === '0000' ? '1111' : '0000' }), 429, /today/);
    await fails(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: sent.at(-1) }), 429, /today/);
    await fails(ask('9000000002', 'owner'), 429, /today/);
    await pool.query(`update otps set created_at = created_at - interval '25 hours' where phone = '9000000002'`);
    await ok(ask('9000000002', 'owner'));
    await ok(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: sent.at(-1) }));
    // One address asking for number after number. A login that works does not count.
    const limit = config.otpPerAddress;
    clearTries('otp:::1'); clearTries('otp:127.0.0.1'); clearTries(`otp:${ipKeyGenerator('::1')}`); clearTries(`otp:${ipKeyGenerator('::ffff:127.0.0.1')}`);
    config.otpPerAddress = 3;
    for (let n = 1; n <= 5; n++) { await ok(ask(`923333333${n}`)); await ok(guest('POST', '/auth/otp/verify', { phone: `923333333${n}`, role: 'customer', code: sent.at(-1) })); }
    for (let n = 1; n <= 3; n++) await ok(ask(`924444444${n}`));
    const before = sent.length;
    await fails(ask('9244444444'), 429, /one hour/);
    config.otpPerAddress = limit;
    assert.equal(sent.length, before);
  } finally { globalThis.fetch = real; config.sms.provider = 'log'; }
});

/** Asks for a login code and enters it at once. */
const byNumber = async (phone: string, role: string, more: { ask?: object; google?: object } = {}) => {
  await pool.query('delete from otps where phone = $1', [phone]); // no waiting time between two codes
  const { digits } = await ok(guest('POST', '/auth/otp', { phone, role, ...(more.ask ?? { digits: 6 }) })), code = lastCode();
  assert.equal(code.length, digits);
  return { digits: digits as number, code, ...(await ok(guest('POST', '/auth/otp/verify', { phone, role, code, google: more.google }))) };
};

test('login code of a restaurant: 6 digits, only an older app of a trial or test server still gets 4', async () => {
  const ask = (more: object = {}) => guest('POST', '/auth/otp', { phone: '9000000002', role: 'owner', ...more });
  for (const role of ['customer', 'owner', 'rider']) assert.equal((await byNumber(role === 'rider' ? '9000000003' : '9000000002', role)).digits, 6);
  // An app from before the 6 digits does not say how many boxes it has. A customer and a rider had 6 all the time.
  assert.equal((await byNumber('9000000002', 'owner', { ask: {} })).digits, 4);
  assert.equal((await byNumber('9000000003', 'rider', { ask: {} })).digits, 6);
  await fails(ask({ digits: 4 }), 400);
  // The first 4 of 6 digits are not enough.
  await pool.query(`delete from otps where phone = '9000000002'`);
  await ok(ask({ digits: 6 }));
  await fails(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: lastCode().slice(0, 4) }), 400, /Wrong OTP/);
  await ok(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code: lastCode() }));
  const real = globalThis.fetch, sent: string[] = [], clean = () => pool.query(`delete from otps where phone = '9000000002'`);
  globalThis.fetch = (async (u: any, i: any) => (String(u).startsWith('https://control.msg91.com') ? (sent.push(JSON.parse(i.body).recipients[0].otp), new Response('{"type":"success"}')) : real(u, i))) as typeof fetch;
  Object.assign(config.sms, { provider: 'msg91', msg91Key: 'k', msg91Template: 't' });
  config.production = true;
  try {
    // A live server never sends a short code, so nobody can ask for one to guess it.
    await clean();
    await fails(ask(), 400, /close the app and open it again/);
    assert.equal(sent.length, 0);
    await ok(ask({ digits: 6 }));
    assert.match(sent[0], /^\d{6}$/);
    // The trial server has public codes, one for each kind of app.
    config.demo = true;
    for (const [more, code] of [[{}, '1234'], [{ digits: 6 }, '123456']] as const) { await clean(); await ok(ask(more)); await ok(guest('POST', '/auth/otp/verify', { phone: '9000000002', role: 'owner', code })); }
  } finally { globalThis.fetch = real; config.production = config.demo = false; config.sms.provider = 'log'; }
});

test('Google login: an email that somebody only typed opens no account, the mobile number of the account connects it', async () => {
  const real = globalThis.fetch, keys = { ...config.google };
  // Stands in for Google: the code says who signed in.
  globalThis.fetch = (async (u: any, i: any) => {
    if (!String(u).startsWith('https://oauth2.googleapis.com/')) return real(u, i);
    const [sub, email] = String(i.body.get('code')).split('|');
    return Response.json({ id_token: ['{}', JSON.stringify({ aud: 'gid', email_verified: true, sub, email, name: 'Google Name' }), 's'].map((x) => Buffer.from(x).toString('base64url')).join('.') });
  }) as typeof fetch;
  Object.assign(config.google, { id: 'gid', secret: 'gsecret' });
  const visit = async (page: string, q: Record<string, string>) => { const r = await real(`${base}/api/auth/google/${page}?${new URLSearchParams(q)}`, { redirect: 'manual' }); assert.equal(r.status, 302); return new URL(r.headers.get('location')!).searchParams; };
  /** The way through the browser and back to the app. */
  const google = async (app: string, sub: string, email: string) => {
    const verifier = crypto.randomBytes(32).toString('hex'), back = app === 'admin' ? `${config.publicUrl}/admin/` : `burpsly-${app === 'owner' ? 'restaurant' : app}://auth`;
    const q = await visit('callback', { state: (await visit('start', { app, challenge: sha(verifier), back })).get('state')!, code: `${sub}|${email}` });
    return { error: q.get('error'), link: q.get('link'), proof: { code: q.get('link')!, verifier }, enter: () => guest('POST', '/auth/google/finish', { code: q.get('code'), verifier }) };
  };
  try {
    // Somebody new gets an own account, and comes back to it.
    const first = await ok((await google('customer', 'g-new', 'New.Person@example.com')).enter());
    assert.equal(first.isNew, false); assert.equal(first.user.name, 'Google Name');
    assert.equal((await ok((await google('customer', 'g-new', 'changed@example.com')).enter())).user.id, first.user.id, 'the Google account counts, not the email');

    for (const [role, phone] of [['customer', '9000000071'], ['owner', '9000000001']]) {
      const mine = await byNumber(phone, role), email = `typed.${role}@example.com`;
      await ok(client(mine.token)('PUT', '/me', { name: 'Typed It', email }));
      // The person with this Google account gets a message, no way in, and nothing that works as a login.
      const g = await google(role, `g-${role}`, email.toUpperCase());
      assert.match(g.error!, /log in with that number/); assert.ok(g.link);
      await fails(guest('POST', '/auth/google/finish', g.proof), 400, /expired/);
      // Not connected: a login on another phone, a wrong proof, or the account of another number.
      assert.equal((await byNumber(phone, role)).google, undefined);
      assert.equal((await byNumber(phone, role, { google: { ...g.proof, verifier: 'x' } })).google, false);
      const other = role === 'customer' ? '9000000072' : '9000000002';
      assert.equal((await byNumber(other, role, { google: g.proof })).google, false);
      assert.match((await google(role, `g-${role}`, email)).error!, /log in with that number/);
      assert.equal((await one('select count(*)::int n from users where google_id = $1', [`g-${role}`])).n, 0);
      // Both proofs from one app: connected, and a proof works once.
      const again = await google(role, `g-${role}`, email), now = await byNumber(phone, role, { google: again.proof });
      assert.deepEqual([now.google, now.user.id], [true, mine.user.id]);
      assert.equal((await byNumber(phone, role, { google: again.proof })).google, false);
      const opened = await ok((await google(role, `g-${role}`, email)).enter());
      assert.deepEqual([opened.user.id, opened.isNew], [mine.user.id, false]);
      // It stays connected when the email in the profile changes. The old email opens nothing.
      await ok(client(mine.token)('PUT', '/me', { name: 'Typed It', email: `later.${role}@example.com` }));
      assert.equal((await ok((await google(role, `g-${role}`, email)).enter())).user.id, mine.user.id);
      await pool.query('update users set blocked = true where id = $1', [mine.user.id]);
      assert.match((await google(role, `g-${role}`, email)).error!, /not registered/);
      await pool.query('update users set blocked = false where id = $1', [mine.user.id]);
    }
    // The email of an account without a number, typed by its owner: only the first Google account opens it.
    await ok(client(first.token)('PUT', '/me', { name: 'Google Name', email: 'second@example.com' }));
    const second = await google('customer', 'g-second', 'second@example.com');
    assert.match(second.error!, /another Google account/); assert.equal(second.link, null);
    // Restaurants are never created by Google. Admins keep the login with the email that a Super Admin entered.
    assert.match((await google('owner', 'g-nobody', 'nobody@example.com')).error!, /not registered/);
    assert.equal((await ok((await google('admin', 'g-boss', 'Boss@example.com')).enter())).admin.name, 'boss');
    assert.match((await google('admin', 'g-x', 'typed.owner@example.com')).error!, /not registered/);
  } finally { globalThis.fetch = real; Object.assign(config.google, keys); }
});

test('a new admin password ends every other login, the live connection too', async () => {
  const body = { name: 'Second Boss', email: 'boss2@example.com', username: 'boss2', role: 'super_admin', active: true, password: 'correct horse battery' };
  const { id } = await ok(boss('POST', '/admin/users', body));
  const enter = async (password: string) => (await ok(guest('POST', '/auth/admin/login', { login: 'boss2', password }))).token as string;
  const live = async (token: string) => { const s = connect(base, { auth: { token }, transports: ['websocket'], reconnection: false }); await new Promise<void>((yes, no) => { s.on('connect', () => yes()); s.on('connect_error', no); }); return s; };
  const mine = await enter(body.password), other = await enter(body.password), s1 = await live(mine), s2 = await live(other);
  try {
    // Changing the own password: this login stays, the other one ends.
    await ok(client(mine)('PUT', `/admin/users/${id}`, { ...body, password: 'a new long password' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([s1.connected, s2.connected], [true, false]);
    await ok(client(mine)('GET', '/admin/me')); await fails(client(other)('GET', '/admin/me'), 401);
    // A reset by mail ends all of them.
    await ok(guest('POST', '/auth/admin/forgot', { login: 'boss2' }));
    await ok(guest('POST', '/auth/admin/reset', { token: logs.at(-1)!.match(/token=(\S+)/)![1], password: 'one more long password' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(s1.connected, false);
    await fails(client(mine)('GET', '/admin/me'), 401);
  } finally { s1.close(); s2.close(); await ok(boss('DELETE', `/admin/users/${id}`)); }
});

test('partners hear about the approval, and the owner name can be corrected', async () => {
  const news = async (user: number) => (await many('select title from notifications where user_id = $1 order by id', [user])).map((n) => n.title);
  const r = { owner_name: 'Gama', owner_phone: '9000000021', name: 'Gamma', phone: '9000000021', address: 'Street 1', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.93, lng: 77.62, cuisines: ['Pizza'], approved: false };
  const { id } = await ok(boss('POST', '/admin/restaurants', r));
  const { owner_id } = await one('select owner_id from restaurants where id = $1', [id]);
  await ok(boss('PUT', `/admin/restaurants/${id}`, { ...r, owner_name: 'Gamma Owner', approved: true }));
  assert.equal((await one('select name from users where id = $1', [owner_id])).name, 'Gamma Owner');
  await ok(boss('PUT', `/admin/restaurants/${id}`, { ...r, owner_name: 'Gamma Owner', approved: true }));
  await ok(boss('PUT', `/admin/restaurants/${id}`, { ...r, owner_name: 'Gamma Owner', approved: false }));
  assert.deepEqual(await news(owner_id), ['Your restaurant is approved', 'Your restaurant is on hold']);

  const b = { name: 'Rider Three', phone: '9000000022', vehicle: 'Bike', plate: 'KA01AB1234', city: 'Bengaluru', verified: false };
  const v = (await ok(boss('POST', '/admin/riders', b))).id;
  const doc = await one(`insert into rider_documents (user_id, type, file) values ($1,'rc','x.png') returning id`, [v]);
  await ok(boss('POST', `/admin/documents/${doc.id}`, { status: 'rejected' }));
  await ok(boss('POST', `/admin/documents/${doc.id}`, { status: 'approved' }));
  await ok(boss('PUT', `/admin/riders/${v}`, { ...b, verified: true }));
  assert.deepEqual(await news(v), ['A document was not accepted', 'You are verified']);
  // An order that was delivered but never closed by the rider must not protect the rider from being blocked.
  const o = await place(); await pool.query(`update orders set rider_id = $2, status = 'delivered', rider_done = false where id = $1`, [o, v]);
  await ok(boss('PUT', `/admin/riders/${v}`, { ...b, verified: true, blocked: true }));
  await pool.query(`update orders set status = 'cancelled' where id = $1`, [o]);
});

test('the activity log names an order by its number, and a double reorder adds nothing twice', async () => {
  const id = await place(), { no } = await one('select no from orders where id = $1', [id]);
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test reason' }));
  assert.equal((await one(`select text from activity where text like '%by admin: Test reason'`)).text, `Order #ORD${no} cancelled by admin: Test reason`);
  await ok(cust('DELETE', '/cart'));
  await Promise.all([1, 2].map(() => ok(cust('POST', `/orders/${id}/reorder`, {}))));
  const lines = await many('select qty from cart_items where user_id = $1', [custId]);
  assert.equal(lines.length, 2, 'one line for each item');
});

test('an older database gets the missing indexes when the server starts', async () => {
  const names = async () => (await many(`select indexname from pg_indexes where schemaname = 'public' order by 1`)).map((r) => r.indexname);
  const all = await names();
  await pool.query('drop index order_items_part, orders_open');
  await createIndexes();
  assert.deepEqual(await names(), all);
});

// ---------- found when the code was read once more, 31 December 2026 ----------
/** Holds rows of a table back, so that two actions meet at a point the test chooses. */
const hold = async (sql: string, values: any[]) => { const c = await pool.connect(); await c.query('begin'); await c.query(sql, values); return async () => { await c.query('commit'); c.release(); }; };
const waiting = async (n: number) => { for (let i = 0; i < 100; i++) { if ((await one('select count(*)::int n from pg_locks where not granted')).n >= n) return; await new Promise((r) => setTimeout(r, 20)); } throw new Error('Nobody is waiting'); };

test('a rider has one order at a time, also when the admin gives one while an offer for another is open', async () => {
  await onDuty();
  const offered = await place(cod, [[itemA, 1]]);
  await ok(act(ownerA, A, (await partOf(offered, A)).id, 'accept'));
  const { offer } = await ok(rider('GET', '/rider/home'));
  assert.ok(offer);
  const given = await place(cod, [[itemB, 1]]);
  await ok(act(ownerB, B, (await partOf(given, B)).id, 'accept'));
  await ok(boss('POST', `/admin/orders/${given}/rider`, { riderId }));
  await fails(rider('POST', `/rider/offers/${offer.id}/accept`), 400, /no longer/);
  const home = await ok(rider('GET', '/rider/home'));
  assert.equal(home.offer, null, 'the open offer has ended');
  assert.equal(home.active.order.id, given);
  assert.equal((await one('select rider_id from orders where id = $1', [offered])).rider_id, null);
  await ok(rider2('POST', '/rider/location', { lat: 12.96, lng: 77.62 })); await ok(rider2('POST', '/rider/online', { online: true }));
  await tick();
  assert.ok((await ok(rider2('GET', '/rider/home'))).offer, 'the other order goes to the next rider');
  for (const id of [offered, given]) await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  await onDuty();
});

test('a rider who gets an order from the admin is told about it, once', async () => {
  await onDuty();
  for (const r of [rider, rider2]) await ok(r('POST', '/rider/online', { online: false }));
  const id = await place(cod, [[itemA, 1]]), { no } = await one('select no from orders where id = $1', [id]);
  const told = async (who: number) => (await many(`select title from notifications where user_id = $1 and body like '%' || $2 || '%' order by id`, [who, no])).map((n) => n.title);
  await ok(act(ownerA, A, (await partOf(id, A)).id, 'accept'));
  for (let i = 0; i < 2; i++) await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId: rider2Id }));
  assert.deepEqual(await told(rider2Id), ['New order for you'], 'choosing the same rider again changes nothing');
  await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId }));
  assert.deepEqual(await told(riderId), ['New order for you']);
  assert.deepEqual(await told(rider2Id), ['New order for you', 'Order cancelled'], 'the rider before knows that the order is gone');
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  await onDuty();
});

test('admin: every number under "Needs your attention" has a list of exactly the same entries', async () => {
  const [late, fresh, lonely, asked] = [await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]])];
  const list = (path: string) => ok(boss('GET', `/admin/${path}`)), ids = async (path: string) => (await list(path)).rows.map((o: any) => o.id), todo = async () => (await ok(boss('GET', '/admin/dashboard'))).todo;
  await pool.query(`update orders set confirmed_at = now() - interval '5 hours' where id = $1`, [late]);
  // The restaurant said yes to these two: one waits for a rider since six minutes, one since a moment.
  await pool.query(`update order_parts set status = 'accepted', accepted_at = now() - case when order_id = $1 then interval '6 minutes' else interval '1 minute' end where order_id in ($1,$2)`, [lonely, asked]);
  const complaint = (await ok(cust('POST', '/tickets', { subject: 'One item was missing', body: 'The roti was missing', kind: 'complaint' }))).id, thanks = (await ok(cust('POST', '/tickets', { subject: 'Nice', body: 'I like it', kind: 'feedback' }))).id;
  const refund = (await one(`insert into refunds (order_id, amount, reason, status) values ($1, 100, 'Test', 'failed') returning id`, [late])).id;
  const now = await todo(), l = await ids('orders?status=late'), r = await ids('orders?status=needs_rider'), c = await ids('tickets?status=complaints');
  assert.ok(l.includes(late) && !l.includes(fresh), 'only the late order');
  assert.ok(r.includes(lonely) && !r.includes(asked) && !r.includes(fresh), 'only the order that waits for long');
  assert.ok(c.includes(complaint) && !c.includes(thanks), 'praise needs no answer');
  assert.deepEqual([now.late, now.riders, now.complaints, now.refunds], await Promise.all(['orders?status=late', 'orders?status=needs_rider', 'tickets?status=complaints', 'refunds?status=failed'].map(async (p) => (await list(p)).total)));
  await pool.query('delete from refunds where id = $1', [refund]); await ok(boss('POST', `/admin/tickets/${complaint}/reply`, { body: 'We are sorry' }));
  for (const id of [late, fresh, lonely, asked]) await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  const after = await todo();
  assert.deepEqual([after.late, after.riders, after.complaints, after.refunds], [now.late - 1, now.riders - 1, now.complaints - 1, now.refunds - 1], 'what is done goes away');
});

test('admin: the dashboard compares today with yesterday up to the same time, and knows how fast the riders are', async () => {
  const get = (q = '') => ok(boss('GET', `/admin/dashboard${q}`)), before = await get(), made = [await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]])];
  // Yesterday: one an hour earlier than now, one later than now. Today: one delivered in 20 minutes, one three hours late.
  const at = (id: number, created: string, minutes: number | null) => pool.query(`update orders set created_at = ${created}, confirmed_at = ${created}, eta_max = 30, status = case when $2::int is null then 'cancelled' else 'delivered' end, delivered_at = ${created} + $2::int * interval '1 minute' where id = $1`, [id, minutes]);
  const total = (await one('select total from orders where id = $1', [made[0]])).total, { h, day } = await one(`select extract(hour from now())::int h, (current_date - 1)::text as day`);
  await at(made[0], `now() - interval '1 day 2 minutes'`, 1); await at(made[1], `now() - interval '1 day' + interval '2 minutes'`, 20);
  const x = await get();
  if (h > 0 && h < 23) { assert.equal(x.before.orders, before.before.orders + 1, 'only the order before this time of yesterday'); assert.equal(x.before.revenue, before.before.revenue + total); assert.equal((await get(`?date=${day}`)).now.orders - x.before.orders >= 1, true, 'the page of yesterday has both'); }
  assert.equal(x.hours.length, h + 1, 'no hour that has not come yet'); assert.equal((await get(`?date=${day}`)).hours.length, 24);
  await at(made[2], `now() - interval '20 minutes'`, 20);
  const y = await get();
  if (h > 0) { assert.equal(y.speed.delivered, x.speed.delivered + 1); assert.equal(y.speed.on_time, x.speed.on_time + 1); }
  await pool.query(`update orders set confirmed_at = now() - interval '4 hours' where id = $1`, [made[2]]);
  const z = await get();
  if (h > 0) { assert.equal(z.speed.on_time, x.speed.on_time, 'four hours are not on time'); assert.ok(z.speed.minutes > y.speed.minutes); }
  for (const id of made) await pool.query(`update orders set status = 'cancelled', delivered_at = null, cancelled_at = now() where id = $1`, [id]);
});

test('a word that every object knows is not a filter', async () => {
  for (const [who, paths] of [[boss, ['orders', 'riders', 'restaurants', 'menu', 'tickets'].map((p) => `/admin/${p}?status=constructor`)], [cust, ['/orders?tab=constructor', '/restaurants?sort=constructor']], [ownerA, [`/partner/${A}/orders?tab=constructor`, `/partner/${A}/transactions?kind=constructor`]]] as [Api, string[]][])
    for (const p of paths) assert.equal((await who('GET', p)).status, 200, p);
});

test('two customers who order from the same two restaurants at the same moment do not block each other', async () => {
  // Made by hand: the test before this one has used up the logins of this address.
  const friend = (await one(`insert into users (role, phone) values ('customer','9000000031') returning id`)).id, api = client('friend');
  await pool.query(`insert into sessions (token_hash, user_id, expires_at) values ($1,$2,now() + interval '1 hour')`, [sha('friend'), friend]);
  const cash = (await one(`insert into payment_methods (user_id, type, label, is_default) values ($1,'cod','Cash on Delivery',true) returning id`, [friend])).id;
  const at = (await ok(api('POST', '/addresses', { label: 'Home', line: 'Line 2', city: 'Bengaluru', pincode: '560034', lat: 12.935, lng: 77.625 }))).id;
  let mine: any, theirs: any;
  await ok(cust('DELETE', '/cart'));
  for (const itemId of [itemA, itemB]) mine = await ok(cust('POST', '/cart/items', { itemId, qty: 1 }));
  for (const itemId of [itemB, itemA]) theirs = await ok(api('POST', '/cart/items', { itemId, qty: 1 }));
  const release = await hold('select id from restaurants where id = $1 for update', [A]);
  const first = cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: mine.bill.total });
  await waiting(1);
  const second = api('POST', '/orders', { addressId: at, paymentMethodId: cash, expectedTotal: theirs.bill.total });
  await waiting(2).finally(release);
  const [x, y] = await Promise.all([ok(first), ok(second)]);
  for (const id of [x.id, y.id]) await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
});

test('a withdrawal while the settlement runs is not paid twice', async () => {
  await ok(ownerB('POST', '/bank-accounts', { type: 'upi', upi_id: 'beta@upi' }));
  const all = [{ api: ownerA, r: A }, { api: ownerB, r: B }].map((x) => ({ ...x, balance: async () => (await ok(x.api('GET', `/partner/${x.r}/payouts`))).balance }));
  await settle(true);
  // The settlement stops at one restaurant, and the other owner takes the money out in that moment. Then the other way round.
  for (const [held, other] of [all, [...all].reverse()]) {
    await pool.query(`insert into ledger (restaurant_id, kind, amount, note) values ($1,'bonus',20000,'Test'), ($2,'bonus',20000,'Test')`, [A, B]);
    const release = await hold('select id from restaurants where id = $1 for update', [held.r]);
    const settling = settle(true);
    await waiting(1);
    const taking = other.api('POST', `/partner/${other.r}/withdraw`, { amount: 20000, bank_account_id: (await ok(other.api('GET', '/bank-accounts')))[0].id });
    await new Promise((r) => setTimeout(r, 300));
    await release();
    await Promise.all([settling, taking]);
    assert.deepEqual([await held.balance(), await other.balance()], [0, 0], 'nobody gets more than the balance');
  }
});

test('offers that nobody can use here are not shown: used up, or of a restaurant that does not deliver here', async () => {
  const codes = async (o: Api, q = '') => (await ok(o('GET', `/offers${q}`))).map((x: any) => x.code);
  await ok(boss('POST', '/admin/offers', { code: 'ONLYONE', title: 'One', type: 'FLAT', value: 5000, usage_limit: 1 }));
  assert.ok((await codes(guest)).includes('ONLYONE'));
  await fill([[itemA, 1]]);
  const c = await ok(cust('POST', '/cart/coupon', { code: 'ONLYONE' }));
  const { id } = await ok(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }));
  assert.equal((await codes(guest)).includes('ONLYONE'), false, 'used up');
  await ok(cust('POST', `/orders/${id}/cancel`, { reason: 'x' }));
  assert.ok((await codes(guest)).includes('ONLYONE'), 'free again after a cancelled order');
  assert.ok((await codes(guest, '?near=1&lat=12.935&lng=77.625')).includes('ALPHA'));
  const far = await codes(guest, '?near=1&lat=12.3&lng=76.6');
  assert.equal(far.includes('ALPHA'), false, 'this restaurant does not deliver there'); assert.ok(far.includes('ONLYONE'), 'offers for every restaurant stay');
  assert.equal((await ok(guest('GET', '/home?lat=12.3&lng=76.6'))).offers.some((x: any) => x.code === 'ALPHA'), false);
});

test('the last use of a coupon goes to one of two customers', async () => {
  const friend = (await one(`select id from users where phone = '9000000031'`)).id, api = client('friend');
  const at = (await one('select id from addresses where user_id = $1', [friend])).id, cash = (await one('select id from payment_methods where user_id = $1', [friend])).id;
  const { id: coupon } = await ok(boss('POST', '/admin/offers', { code: 'LASTONE', title: 'Last', type: 'FLAT', value: 5000, usage_limit: 1 }));
  await fill([[itemA, 1]]); await ok(api('DELETE', '/cart')); await ok(api('POST', '/cart/items', { itemId: itemA, qty: 1 }));
  const mine = await ok(cust('POST', '/cart/coupon', { code: 'LASTONE' })), theirs = await ok(api('POST', '/cart/coupon', { code: 'LASTONE' }));
  const release = await hold('select id from coupons where id = $1 for update', [coupon]);
  const both = [cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: mine.bill.total }), api('POST', '/orders', { addressId: at, paymentMethodId: cash, expectedTotal: theirs.bill.total })];
  await waiting(2).finally(release);
  const r = await Promise.all(both);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409], 'the second one sees the new price first');
  assert.equal((await one('select count(*)::int n from coupon_uses where coupon_id = $1', [coupon])).n, 1);
  await ok(boss('POST', `/admin/orders/${r.find((x) => x.status === 200)!.body.id}/cancel`, { reason: 'Test' }));
  await ok(cust('DELETE', '/cart')); await ok(api('DELETE', '/cart'));
});

test('a dish added while the payment page was open stays in the cart', async () => {
  const id = await place(upi, [[itemA, 2]]);
  await ok(cust('POST', '/cart/items', { itemId: itemB, qty: 1 })); await ok(cust('POST', '/cart/items', { itemId: itemA, qty: 1 })); await ok(cust('POST', '/cart/items', { itemId: itemA, qty: 1, note: 'No onion' }));
  await ok(guest('POST', '/payments/verify', await payAt(id, 'pay_cart')));
  assert.equal(await orderStatus(id), 'confirmed');
  const lines = (await ok(cust('GET', '/cart'))).groups.flatMap((g: any) => g.lines).map((l: any) => [l.itemId, l.qty, l.note]);
  assert.deepEqual(lines, [[itemA, 1, ''], [itemA, 1, 'No onion'], [itemB, 1, '']]);
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' })); await ok(cust('DELETE', '/cart'));
  // Paid in cash: the whole cart was ordered, so it is empty.
  const cash = await place();
  assert.equal((await ok(cust('GET', '/cart'))).count, 0);
  assert.equal(await one('select 1 from carts where user_id = $1', [custId]), undefined);
  await ok(boss('POST', `/admin/orders/${cash}/cancel`, { reason: 'Test' }));
});

test('requests are counted for each login: people behind one address do not block each other', async () => {
  const before = process.env.RATE_LIMIT;
  process.env.RATE_LIMIT = '3';
  const small = createApp();
  process.env.RATE_LIMIT = before; setIo(io);
  await new Promise<void>((r) => small.server.listen(4997, r));
  try {
    const call = async (token?: string) => (await fetch('http://localhost:4997/api/config', { headers: token ? { authorization: `Bearer ${token}` } : {} })).status;
    for (const who of ['friend', 'neighbour', undefined]) { for (let n = 0; n < 3; n++) assert.equal(await call(who), 200); assert.equal(await call(who), 429); }
    for (let n = 0; n < 40; n++) await call(`x${n}`);
    assert.equal(await call('somebody new'), 429, 'one address can still not send without end');
  } finally { small.io.close(); small.server.close(); }
});

test('an owner with two restaurants reads for which one a message is, and the link leads there', async () => {
  const owner = (await one(`insert into users (role, name, phone) values ('owner','Gamma','9000000041') returning id`)).id, api = client('gamma');
  await pool.query(`insert into sessions (token_hash, user_id, expires_at) values ($1,$2,now() + interval '1 hour')`, [sha('gamma'), owner]);
  const add = async (name: string) => {
    const { id } = await ok(boss('POST', '/admin/restaurants', { owner_name: 'Gamma', owner_phone: '9000000041', name, phone: '9000000041', address: 'Street 1', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.93, lng: 77.62, cuisines: ['Pizza'], approved: true }));
    await pool.query(`update opening_hours set opens = '00:00', closes = '00:00' where restaurant_id = $1`, [id]); await ok(api('POST', `/partner/${id}/open`, { open: true }));
    const c = await ok(api('POST', `/partner/${id}/categories`, { name: 'Main' }));
    return { id, item: (await ok(api('POST', `/partner/${id}/items`, { category_id: c.id, name: `Rice of ${name}`, price: 20000, prep_minutes: 15, is_veg: true, groups: [] }))).id };
  };
  const news = async () => (await ok(api('GET', '/notifications')))[0], east = await add('Gamma East');
  const first = await place(cod, [[east.item, 1]]);
  assert.equal((await news()).title, 'New order received!', 'one restaurant: no name needed');
  const west = await add('Gamma West'), second = await place(cod, [[west.item, 1]]), n = await news(), part = await partOf(second, west.id);
  assert.equal(n.title, 'New order received! (Gamma West)');
  assert.deepEqual(n.link, { screen: 'order', id: part.id, outlet: west.id });
  assert.equal((await ok(api('GET', `/partner/${n.link.outlet}/orders/${n.link.id}`))).part.id, part.id, 'the link leads to the order');
  for (const id of [first, second]) await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
  const last = await ok(api('GET', '/notifications'));
  assert.deepEqual(last.slice(0, 2).map((x: any) => [x.title, x.link.outlet]), [['Order cancelled (Gamma West)', west.id], ['Order cancelled (Gamma East)', east.id]]);
});

test('after the delivery the office can still call the rider, the customer and the restaurant can not', async () => {
  const o = await one(`select o.id, u.phone, p.id part from orders o join users u on u.id = o.rider_id join order_parts p on p.order_id = o.id where o.status = 'delivered' and o.user_id = $1 and p.restaurant_id = $2 limit 1`, [custId, A]);
  assert.equal((await ok(boss('GET', `/admin/orders/${o.id}`))).rider.phone, o.phone);
  assert.equal((await ok(cust('GET', `/orders/${o.id}`))).rider.phone, null);
  assert.equal((await ok(ownerA('GET', `/partner/${A}/orders/${o.part}`))).rider?.phone ?? null, null);
});

test('a restaurant that earns more than 2.14 crore in a year can open its yearly earnings', async () => {
  try { // what came in was paid out as well, so the balance stays small
    await pool.query(`insert into ledger (restaurant_id, kind, amount, note, created_at) select $1, k.kind, k.sign * 100000000, 'big year', date_trunc('year', now()) + n * interval '1 minute' from generate_series(1, 30) n, (values ('order_earning', 1), ('payout', -1)) k(kind, sign)`, [A]);
    const year = await ok(ownerA('GET', `/partner/${A}/earnings/analysis?by=yearly`));
    assert.ok(year.total >= 3_000_000_000 && year.bars[0].amount >= 3_000_000_000, `3 crore rupees are shown: ${year.total}`);
    await ok(ownerA('GET', `/partner/${A}/earnings`));
  } finally { await pool.query(`delete from ledger where note = 'big year'`); }
});

test('a balance above 2.14 crore stops neither the pages nor the settlement of the others', async () => {
  await settle(true);
  const { last } = await one('select coalesce(max(id),0) last from payouts');
  const balance = async (o: Api, r: number) => (await ok(o('GET', `/partner/${r}/payouts`))).balance;
  try {
    await pool.query(`insert into ledger (restaurant_id, kind, amount, note) select $1, 'bonus', 100000000, 'big balance' from generate_series(1, 30)`, [A]);
    await pool.query(`insert into ledger (restaurant_id, kind, amount, note) values ($1, 'bonus', 20000, 'big balance')`, [B]);
    const amount = 3_000_000_000, [bank] = await ok(ownerA('GET', '/bank-accounts'));
    assert.equal(await balance(ownerA, A), amount);
    assert.equal((await ok(ownerA('GET', `/partner/${A}/earnings`))).balance, amount);
    assert.equal((await ok(boss('GET', '/admin/restaurants'))).rows.find((r: any) => r.id === A).balance, amount, 'the list opens for every restaurant');
    await fails(ownerA('POST', `/partner/${A}/withdraw`, { amount: 2_500_000_000, bank_account_id: bank.id }), 400, /2 crore/);
    assert.equal(await settle(true), 2);
    assert.equal(await balance(ownerB, B), 0, 'the other restaurant gets its money');
    assert.equal(await balance(ownerA, A), 1_000_000_000, 'one payout is at most 2 crore, the rest follows with the next settlement');
    await settle(true);
    assert.equal(await balance(ownerA, A), 0);
  } finally { await pool.query(`delete from ledger where note = 'big balance' or payout_id > $1`, [last]); await pool.query('delete from payouts where id > $1', [last]); }
});

test('an order that is too big gets a clear answer, not a server error', async () => {
  const { id } = await one(`insert into items (restaurant_id, category_id, name, price, prep_minutes, is_veg) select restaurant_id, category_id, 'Gold plate', 10000000, 15, true from items where id = $1 returning id`, [itemA]);
  try {
    await ok(cust('DELETE', '/cart')); for (let n = 1; n <= 12; n++) await ok(cust('POST', '/cart/items', { itemId: id, qty: 20, note: `Table ${n}` }));
    const c = await ok(cust('GET', '/cart')); assert.equal(c.bill.itemTotal, 2_400_000_000);
    await fails(cust('POST', '/orders', { addressId: address, paymentMethodId: cod, expectedTotal: c.bill.total }), 400, /too big/);
  } finally { await ok(cust('DELETE', '/cart')); await pool.query('delete from items where id = $1', [id]); }
});
test('the order list of a restaurant says what to cook, how long is left and when the rider comes', async () => {
  await pool.query(`update riders set online = false`);
  const id = await place(cod, [[itemA, 2], [itemB, 1]]), a = (await partOf(id, A)).id, b = (await partOf(id, B)).id;
  const mine = async (o: Api, r: number, tab: string, part: number) => (await ok(o('GET', `/partner/${r}/orders?tab=${tab}`))).orders.find((x: any) => x.id === part);
  let row = await mine(ownerA, A, 'new', a);
  assert.deepEqual(row.lines, [{ name: 'Dosa', qty: 2, options: [], note: '' }]);
  assert.equal(row.window, 360);
  assert.equal(row.items, 2, 'apps of before read the number of items here');
  assert.equal(row.rider, null);
  assert.equal(row.order_id, undefined);
  await ok(ownerA('POST', `/partner/${A}/orders/${a}/accept`, { minutes: 20 })); await ok(ownerB('POST', `/partner/${B}/orders/${b}/accept`, { minutes: 20 }));
  await ok(rider('POST', '/rider/location', { lat: 12.92, lng: 77.62 })); // south of Alpha (12.93), Beta comes after it (12.94)
  await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId }));
  row = await mine(ownerA, A, 'preparing', a);
  assert.deepEqual(row.rider, { name: 'Rider One', minutes: 3 }); // 1.4 km
  const far = await mine(ownerB, B, 'preparing', b);
  assert.deepEqual(far.rider, { name: 'Rider One', minutes: 7 }, 'the way leads over the other restaurant: 2.8 km');
  assert.equal((await ok(ownerB('GET', `/partner/${B}/orders/${b}`))).part.riderMinutes, 7);
  assert.doesNotMatch(JSON.stringify(far), /lat|lng|9000000003/, 'no place and no number of the rider in the list');
  await ok(rider('POST', `/rider/orders/${id}/arrived`, { partId: a }));
  row = await mine(ownerA, A, 'preparing', a);
  assert.ok(row.arrived_at); assert.equal(row.rider.minutes, null);
  assert.equal((await mine(ownerB, B, 'preparing', b)).rider.minutes, 3);
  await ok(boss('POST', `/admin/orders/${id}/cancel`, { reason: 'Test' }));
});

test('a restaurant can still reject while it prepares the food, until the rider is there', async () => {
  const start = async () => { const id = await place(cod, [[itemA, 1]]), p = (await partOf(id, A)).id; for (const k of ['accept', 'preparing']) await ok(ownerA('POST', `/partner/${A}/orders/${p}/${k}`)); return { id, p }; };
  let o = await start();
  await ok(ownerA('POST', `/partner/${A}/orders/${o.p}/reject`, { reason: 'An item is not available' }));
  assert.equal(await orderStatus(o.id), 'cancelled');
  assert.equal((await pay(o.id)).status, 'void');
  o = await start();
  await ok(boss('POST', `/admin/orders/${o.id}/rider`, { riderId }));
  await ok(rider('POST', `/rider/orders/${o.id}/arrived`, { partId: o.p }));
  await fails(ownerA('POST', `/partner/${A}/orders/${o.p}/reject`, { reason: 'An item is not available' }), 400, /rider is already here/);
  await ok(ownerA('POST', `/partner/${A}/orders/${o.p}/ready`));
  await fails(ownerA('POST', `/partner/${A}/orders/${o.p}/reject`, { reason: 'An item is not available' }), 400, /no longer/);
  await ok(boss('POST', `/admin/orders/${o.id}/cancel`, { reason: 'Test' }));
});

test('the open orders of a restaurant are in one list, the one with the least time left first', async () => {
  const ids: number[] = []; for (let i = 0; i < 3; i++) ids.push((await partOf(await place(cod, [[itemA, 1]]), A)).id);
  const list = async (tab: string) => (await ok(ownerA('GET', `/partner/${A}/orders?tab=${tab}`))).orders.map((o: any) => o.id).filter((x: number) => ids.includes(x));
  for (const [i, m] of [[0, 3], [1, 1], [2, 5]]) await pool.query(`update order_parts set expires_at = now() + $2 * interval '1 minute' where id = $1`, [ids[i], m]);
  assert.deepEqual(await list('new'), [ids[1], ids[0], ids[2]]);
  const first = (rows: any[]) => rows.slice(0, 3).map((o) => o.id); // the home page shows the same three
  assert.deepEqual(first((await ok(ownerA('GET', `/partner/${A}/dashboard`))).latest), first((await ok(ownerA('GET', `/partner/${A}/orders?tab=new`))).orders));
  for (const [i, m] of [[0, 30], [1, 20], [2, 10]]) await ok(ownerA('POST', `/partner/${A}/orders/${ids[i]}/accept`, { minutes: m }));
  assert.deepEqual(await list('preparing'), [ids[2], ids[1], ids[0]]);
  // 31 open orders: all of them are there, not only the newest 30
  const parts = await many(`insert into orders (customer_no, user_id, status, address, item_total, delivery_fee, packaging_fee, total, payment_type, payment_label, delivery_code, share_token)
    select 'MANY' || n, $1, 'confirmed', '{"line":"Line 1","city":"Bengaluru"}', 100, 0, 0, 100, 'cod', 'Cash', '0000', 'many' || n from generate_series(1, 31) n returning id`, [custId]);
  await pool.query(`insert into order_parts (order_id, restaurant_id, no, status, item_total, delivery_fee, packaging_fee, pickup_code, ready_at) select id, $2, 900000 + id, 'ready', 100, 0, 0, '0000', now() from unnest($1::bigint[]) id`, [parts.map((p) => p.id), A]);
  const all = await ok(ownerA('GET', `/partner/${A}/orders?tab=ready`));
  assert.equal(all.orders.length, 31); assert.equal(all.next, null); assert.deepEqual(all.orders[0].lines ?? [], []);
  await pool.query(`delete from orders where customer_no like 'MANY%'`);
  for (const id of ids) await ok(ownerA('POST', `/partner/${A}/orders/${id}/reject`, { reason: 'Test' }));
});

test('a restaurant that is out of an order sees neither the phone of the customer nor the rider', async () => {
  const id = await place(cod, [[itemA, 1], [itemB, 1]]), a = await partOf(id, A), b = await partOf(id, B);
  await ok(ownerA('POST', `/partner/${A}/orders/${a.id}/accept`, { minutes: 20 })); await ok(ownerB('POST', `/partner/${B}/orders/${b.id}/accept`, { minutes: 20 }));
  await pool.query('update orders set rider_id = $2, rider_assigned_at = now() where id = $1', [id, riderId]);
  const seen = await ok(ownerA('GET', `/partner/${A}/orders/${a.id}`)); assert.ok(seen.customer.phone); assert.ok(seen.rider.phone);
  const gone = await ok(ownerA('POST', `/partner/${A}/orders/${a.id}/reject`, { reason: 'Too busy' }));
  for (const o of [gone, await ok(ownerA('GET', `/partner/${A}/orders/${a.id}`))]) { assert.equal(o.part.status, 'rejected'); assert.equal(o.customer.phone, null); assert.equal(o.rider, null); assert.equal(o.riderAssignedAt, null); }
  const other = await ok(ownerB('GET', `/partner/${B}/orders/${b.id}`)); assert.ok(other.customer.phone, 'the other restaurant still cooks'); assert.ok(other.rider.phone);
  await ok(ownerB('POST', `/partner/${B}/orders/${b.id}/reject`, { reason: 'Too busy' }));
});

test('the earnings page of a restaurant: the last seven days and one line per order', async () => {
  const before = await ok(ownerA('GET', `/partner/${A}/earnings`));
  assert.equal(before.week7.days.length, 7); assert.equal(before.week7.total, before.week7.days.reduce((n: number, d: any) => n + d.amount, 0));
  const { today } = await one(`select to_char(current_date, 'YYYY-MM-DD') today`); assert.equal(before.week7.days[6].day, today);
  const id = await place(cod, [[itemA, 1]]), p = await partOf(id, A);
  await ok(ownerA('POST', `/partner/${A}/orders/${p.id}/reject`, { reason: 'Test' }));
  // Booked by hand: today, six days ago, seven days ago (the week before), and a day that is too old
  const book = (days: number, kind: string, amount: number, part: number | null) => pool.query(`insert into ledger (restaurant_id, order_id, part_id, kind, amount, note, created_at) values ($1, $2, $3, $4, $5, $6, now() - $7::int * interval '1 day')`, [A, part ? id : null, part, kind, amount, part ? `Order #${p.no}` : 'Bonus', days]);
  await book(20, 'bonus', 900, null); await book(7, 'bonus', 5000, null); await book(6, 'bonus', 300, null);
  await book(0, 'order_earning', 20000, p.id); await book(0, 'delivery_fee', 1500, p.id); await book(0, 'commission', -2000, p.id);
  const e = await ok(ownerA('GET', `/partner/${A}/earnings`));
  assert.equal(e.week7.total - before.week7.total, 19800); assert.equal(e.week7.days[6].amount - before.week7.days[6].amount, 19500); assert.equal(e.week7.days[0].amount - before.week7.days[0].amount, 300);
  assert.ok(e.week7.change != null);
  assert.deepEqual([e.recent[0].kind, e.recent[0].amount, e.recent[0].no, e.recent[0].part_id], ['order', 19500, p.no, p.id]);
  assert.equal(e.recent.filter((r: any) => r.part_id === p.id).length, 1, 'one line per order'); assert.deepEqual(e.recent.map((r: any) => +new Date(r.created_at)), e.recent.map((r: any) => +new Date(r.created_at)).sort((a: number, b: number) => b - a)); assert.equal(e.transactions.length, 5, 'the field of older apps stays');
  // The list of all transactions goes by time, also over its pages
  await pool.query(`insert into ledger (restaurant_id, kind, amount, note, created_at) select $1, 'bonus', 100, 'Bonus', now() - n * interval '1 day' from generate_series(1, 90) n`, [A]);
  const seen: any[] = []; for (let next: any = ''; next !== null;) { const r = await ok(ownerA('GET', `/partner/${A}/transactions?before=${next}`)); seen.push(...r.rows); next = r.next; }
  const { n } = await one('select count(*)::int n from ledger where restaurant_id = $1', [A]); assert.equal(seen.length, n); assert.equal(new Set(seen.map((r) => r.id)).size, n, 'nothing twice');
  assert.deepEqual(seen.map((r) => +new Date(r.created_at)), seen.map((r) => +new Date(r.created_at)).sort((a, b) => b - a));
  await pool.query(`delete from ledger where restaurant_id = $1 and (part_id = $2 or kind = 'bonus')`, [A, p.id]);
});

// ---------- deleting an account ----------
/** Somebody who is signed in, made by hand: the tests above have used up the logins of this address. */
const signedIn = async (id: number, key: string) => { await pool.query(`insert into sessions (token_hash, user_id, expires_at) values ($1,$2,now() + interval '1 hour')`, [sha(key), id]); return client(key); };
const newCustomer = async (phone: string | null, name: string, more: Record<string, any> = {}) => {
  const { id } = await one(`insert into users (role, name, phone, email, google_id, referral_code) values ('customer',$1,$2,$3,$4,$5) returning id`, [name, phone, more.email ?? null, more.google ?? null, `R${phone ?? more.google}`.toUpperCase()]);
  const cash = (await one(`insert into payment_methods (user_id, type, label, is_default) values ($1,'cod','Cash on Delivery',true) returning id`, [id])).id, api = await signedIn(id, `c${id}`);
  const at = (await ok(api('POST', '/addresses', { label: 'Home', line: more.line ?? 'Line 9', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.9351, lng: 77.6249 }))).id;
  return { id, api, order: async (items: [number, number][], method = cash, extra: object = {}) => { let c: any; for (const [itemId, qty] of items) c = await ok(api('POST', '/cart/items', { itemId, qty, note: 'less spicy, says Meenakshi' })); return (await ok(api('POST', '/orders', { addressId: at, paymentMethodId: method, expectedTotal: c.bill.total, ...extra }))).id as number; } };
};
const newRider = async (phone: string, name: string) => {
  const { id } = await ok(boss('POST', '/admin/riders', { name, phone, vehicle: 'Bike', plate: 'PB99ZZ9999', city: 'Ludhiana', verified: true })), api = await signedIn(id, `r${id}`);
  await ok(api('POST', '/rider/location', { lat: 12.931, lng: 77.621 }));
  return { id: id as number, api };
};
/** From the answer of the restaurants to the door. */
const bring = async (id: number, by: { id: number; api: Api }, owners: Record<number, Api>) => {
  const parts = await many('select id, restaurant_id r, pickup_code code from order_parts where order_id = $1 order by id', [id]);
  for (const p of parts) for (const step of ['accept', 'preparing', 'ready']) await ok(act(owners[p.r], p.r, p.id, step));
  if (!(await one('select rider_id from orders where id = $1', [id])).rider_id) await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId: by.id }));
  for (const p of parts) { await ok(by.api('POST', `/rider/orders/${id}/arrived`, { partId: p.id })); await ok(act(owners[p.r], p.r, p.id, 'verify-pickup', { code: p.code })); await ok(by.api('POST', `/rider/orders/${id}/picked`, { partId: p.id })); }
  await ok(by.api('POST', `/rider/orders/${id}/reached`)); await ok(by.api('POST', `/rider/orders/${id}/deliver`, { code: (await one('select delivery_code c from orders where id = $1', [id])).c })); await ok(by.api('POST', `/rider/orders/${id}/done`));
};
const remove = async (api: Api) => { await ok(api('POST', '/me/delete/code')); return api('POST', '/me/delete', { code: lastCode() }); };
/** Every table where one of these words is still written somewhere. */
const traces = async (...words: string[]) => {
  const out: string[] = [];
  for (const { t } of await many(`select tablename t from pg_tables where schemaname = 'public'`)) for (const w of words)
    if ((await one(`select count(*)::int n from ${t} x where x::text ilike $1`, [`%${w}%`])).n) out.push(`${t}: ${w}`);
  return out;
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const sendPhoto = async (key: string, at: string) => { const f = new FormData(); f.set('file', new Blob([new Uint8Array(png)]), 'a.png'); const r = await fetch(`${base}/api${at}`, { method: 'POST', body: f, headers: { authorization: `Bearer ${key}` } }); assert.equal(r.status, 200); return r.json(); };
const onDisk = async (file: string) => readFile(path.join(config.uploadDir, file)).then(() => true, () => false);

test('a restaurant compares a running day, week, month and year with the time before up to the same moment', async () => {
  const { id } = await ok(boss('POST', '/admin/restaurants', { owner_name: 'Compare Owner', owner_phone: '9000000013', name: 'Compare Kitchen', phone: '9000000013', address: 'Street 1', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.93, lng: 77.62, cuisines: ['Pizza'], approved: true })), owner = (await login('9000000013', 'owner')).api, get = (p: string) => ok(owner('GET', `/partner/${id}/${p}`));
  const book = (at: string, amount: number) => pool.query(`insert into ledger (restaurant_id, kind, amount, note, created_at) values ($1, 'bonus', $2, 'Bonus', ${at})`, [id, amount]);
  const { calm } = await one('select extract(hour from now()) between 1 and 22 as calm');
  for (const [unit, by] of [['day', 'daily'], ['week', 'weekly'], ['month', 'monthly'], ['year', 'yearly']]) {
    const start = `date_trunc('${unit}', now())`, prev = `(${start} - interval '1 ${unit}')`, same = `(${prev} + (now() - ${start}))`;
    await pool.query('delete from ledger where restaurant_id = $1', [id]);
    // Now 100. In the period before: 50 until this moment and 800 after it
    await book('now()', 100); await book(`least(${start} - interval '2 seconds', greatest(${prev}, ${same} - interval '1 minute'))`, 50); await book(`least(${start} - interval '1 second', ${same} + interval '1 minute')`, 800);
    const { all, day } = await one(`select ${same} >= ${start} as all, to_char(${prev}, 'YYYY-MM-DD') as day`); // on the 31st the month before is over: all of it counts
    const running = await get(`earnings/analysis?by=${by}`);
    assert.deepEqual([running.total, running.change, running.next], [100, all ? -88.2 : 100, null], by);
    if (unit === 'day') { assert.equal((await get('dashboard')).earnings.change, 100); assert.equal((await get('earnings')).todayChange, 100); }
    if (unit === 'week') { const e = await get('earnings'); assert.equal(e.weekChange, 100); if (calm) assert.equal(e.week7.change, 100); }
    // A period that is over is compared with all of the one before it
    await book(`${prev} - interval '1 second'`, 425);
    const over = await get(`earnings/analysis?by=${by}&date=${day}`);
    assert.deepEqual([over.total, over.change], [850, 100], by); assert.ok(over.next);
  }
  // Views are counted per day: seven full days against the seven before
  for (const [days, n] of [[8, 10], [1, 30], [0, 5]]) await pool.query('insert into restaurant_views (restaurant_id, day, views) values ($1, current_date - $2::int, $3)', [id, days, n]);
  const { insights } = await get('dashboard'); assert.deepEqual([insights.views, insights.viewsChange, insights.viewsByDay], [35, 200, [0, 0, 0, 0, 0, 30, 5]]);
  // Orders: one of yesterday before this moment, one after it
  const was = await ok(ownerA('GET', `/partner/${A}/dashboard`)), made = [await place(cod, [[itemA, 1]]), await place(cod, [[itemA, 1]])];
  for (const [i, sign] of [[0, '-'], [1, '+']] as const) await pool.query(`update order_parts set created_at = now() - interval '1 day' ${sign} interval '2 minutes' where order_id = $1`, [made[i]]);
  const is = await ok(ownerA('GET', `/partner/${A}/dashboard`)); if (calm) assert.equal(is.orders.diff, was.orders.diff - 1);
  for (const o of made) await ok(boss('POST', `/admin/orders/${o}/cancel`, { reason: 'Test' }));
});

test('a customer deletes the account: an open order stops it, then nothing personal is left and the bill stays', async () => {
  const me = await newCustomer('9000000051', 'Meenakshi Testwala', { email: 'meenakshi@example.com', line: 'Rose Villa 77' }), r = await newRider('9000000052', 'Helper One');
  const id = await me.order([[itemA, 1]], undefined, { instructions: 'Ring twice at Rose Villa' }), { customer_no: no, no: ordNo } = await one('select customer_no, no from orders where id = $1', [id]);
  assert.deepEqual((await ok(me.api('GET', '/me/delete'))).block, { kind: 'order', id, no });
  assert.equal((await fails(me.api('POST', '/me/delete/code'), 409)).code, 'BLOCKED');
  assert.equal((await fails(me.api('POST', '/me/delete', { code: '123456' }), 409)).code, 'BLOCKED');
  await bring(id, r, { [A]: ownerA });
  // Everything a customer can leave behind
  const first = (await sendPhoto(`c${me.id}`, '/uploads')).url, photo = (await sendPhoto(`c${me.id}`, '/uploads')).url;
  for (const p of [first, photo]) await ok(me.api('PUT', '/me', { name: 'Meenakshi Testwala', email: 'meenakshi@example.com', photo: p }));
  const off = await me.order([[itemA, 1]]); await ok(me.api('POST', `/orders/${off}/cancel`, { reason: 'Meenakshi is not at home' })); await pool.query(`insert into refunds (order_id, amount, reason, status) values ($1, 100, 'Meenakshi is not at home', 'done')`, [off]);
  await ok(me.api('POST', `/orders/${id}/rating`, { overall: 5, rider: 5, comment: 'Great, says Meenakshi', restaurants: [{ restaurantId: A, food: 4, packaging: 5 }] }));
  await ok(me.api('PUT', `/favorites/restaurants/${A}`, { on: true })).catch(() => {}); await ok(me.api('GET', '/restaurants?q=meenakshi'));
  await pool.query(`insert into recent_searches (user_id, term) values ($1,'meenakshi') on conflict do nothing`, [me.id]);
  const t = await ok(me.api('POST', '/tickets', { subject: 'Meenakshi needs help', body: 'Call 9000000051' })); await ok(support('POST', `/admin/tickets/${t.id}/reply`, { body: 'Hello Meenakshi' }));
  await pool.query(`insert into tickets (phone, role, subject) values ('9000000051','customer','Help with login')`);
  for (const blocked of [true, false]) await ok(support('POST', `/admin/customers/${me.id}/block`, { blocked }));
  const api = await signedIn(me.id, 'again'), other = await signedIn(me.id, 'second phone');
  await pool.query(`insert into points_ledger (user_id, points, reason) values ($1,140,'test')`, [me.id]); await ok(api('POST', '/points/redeem'));
  const before = await ok(api('GET', '/me/delete')); assert.deepEqual([before.phone, before.block, before.coupons, before.restaurants], ['9000000051', null, 1, 0]); assert.ok(before.points > 0);
  // The code is only for this, and only the right one works
  await ok(api('POST', '/me/delete/code')); const code = lastCode(); assert.match(logs.at(-1)!, /account deletion/);
  await fails(api('POST', '/me/delete/code'), 429, /wait/);
  assert.equal((await fails(api('POST', '/me/delete', { code: code === '000000' ? '111111' : '000000' }), 400, /Wrong OTP/)).code, 'WRONG_CODE');
  await fails(api('POST', '/me/delete', {}), 400, /full OTP/);
  await pool.query(`insert into otps (phone, role, code_hash, expires_at) values ('9000000051','customer',$1, now() + interval '5 minutes')`, [sha('9000000051:customer:777777')]);
  await fails(api('POST', '/me/delete', { code: '777777' }), 400, /Wrong OTP/);
  await fails(guest('POST', '/auth/otp/verify', { phone: '9000000051', role: 'customer', code }), 400, /Wrong OTP/);
  for (const p of [first, photo]) assert.equal(await onDisk(path.basename(p)), true);
  const both = await Promise.all([api('POST', '/me/delete', { code }), api('POST', '/me/delete', { code })]);
  assert.equal(both.filter((x) => x.status === 200).length, 1, 'a double tap deletes once');
  for (const a of [api, other]) await fails(a('GET', '/auth/me'), 401);
  assert.deepEqual(await traces('Meenakshi', '9000000051', 'Rose Villa'), []);
  for (const p of [first, photo]) assert.equal(await onDisk(path.basename(p)), false, 'the photo before the last one too');
  assert.deepEqual(await one('select o.cancel_reason, f.reason from orders o join refunds f on f.order_id = o.id where o.id = $1', [off]), { cancel_reason: 'Cancelled by the customer', reason: 'Cancelled by the customer' });
  // The business side is still complete
  const o = await ok(boss('GET', `/admin/orders/${id}`)); assert.deepEqual([o.customer.name, o.customer.phone, o.address.line, o.address.city, o.address.pincode, o.instructions, o.rating.overall, o.rating.comment], ['Deleted account', null, 'Address removed', 'Bengaluru', '560034', '', 5, '']);
  assert.ok(Math.abs(o.address.lat - 12.9351) > 0.01, 'the exact place is gone'); assert.equal(o.bill.total > 0, true);
  assert.equal((await ok(ownerA('GET', `/partner/${A}/orders/${o.parts[0].id}`))).customer.name, 'Deleted account');
  assert.equal((await ok(guest('GET', `/restaurants/${A}/reviews`))).reviews.some((x: any) => x.name === 'Deleted'), false);
  assert.equal((await ok(boss('GET', `/admin/orders?q=${ordNo}`))).rows[0].customer, 'Deleted account');
  assert.equal((await ok(boss('GET', '/admin/customers'))).rows.some((x: any) => x.id === me.id), false); assert.equal((await ok(boss('GET', '/admin/customers?status=blocked'))).rows.some((x: any) => x.id === me.id), false);
  await fails(boss('GET', `/admin/customers/${me.id}`), 404); await fails(support('POST', `/admin/customers/${me.id}/block`, { blocked: false }), 404);
  assert.equal((await ok(boss('GET', '/admin/activity'))).rows.some((x: any) => x.text === 'A customer deleted the account'), true);
  // The number is free: whoever signs in with it starts from zero
  for (const k of ['::1', '127.0.0.1', ipKeyGenerator('::1'), ipKeyGenerator('::ffff:127.0.0.1')]) clearTries(`otp:${k}`);
  const again = await login('9000000051', 'customer'); assert.equal(again.isNew, true); assert.notEqual(again.user.id, me.id); assert.deepEqual((await ok(again.api('GET', '/orders?tab=all'))).orders ?? [], []);
});

test('deleting an account: an unpaid order has to be paid or cancelled first, a Google account needs no code, an old friend gets no points', async () => {
  const me = await newCustomer(null, 'Google Only', { google: 'g-51', email: 'google.only@example.com' });
  const card = (await ok(me.api('POST', '/payment-methods', { type: 'upi', label: 'Google Pay' }))).id, id = await me.order([[itemA, 1]], card);
  assert.equal((await ok(me.api('GET', '/me/delete'))).block.kind, 'unpaid');
  await ok(me.api('POST', `/orders/${id}/cancel`, { reason: 'Changed my mind' }));
  assert.deepEqual((await ok(me.api('GET', '/me/delete'))).block, null);
  const friend = await newCustomer('9000000053', 'Friend'), r = { id: (await one(`select id from users where phone = '9000000052'`)).id, api: client(`r${(await one(`select id from users where phone = '9000000052'`)).id}`) };
  await ok(friend.api('PUT', '/me', { name: 'Friend', referral: 'RG-51' }));
  await fails(me.api('POST', '/me/delete/code'), 400, /no mobile number/);
  await ok(me.api('POST', '/me/delete'));
  assert.deepEqual(await traces('Google Only', 'google.only', 'g-51'), []);
  await bring(await friend.order([[itemA, 1]]), r, { [A]: ownerA });
  assert.deepEqual((await many(`select user_id from points_ledger where reason = 'Invite reward' and user_id = any($1)`, [[me.id, friend.id]])).map((x) => x.user_id), [friend.id]);
  assert.equal((await one('select count(*)::int n from notifications where user_id = $1', [me.id])).n, 0);
});

test('an order and the deletion of the account at the same moment: only one of them happens', async () => {
  for (const first of ['order', 'delete']) {
    const me = await newCustomer(first === 'order' ? '9000000054' : '9000000055', 'Quick'), at = (await one('select id from addresses where user_id = $1', [me.id])).id, cash = (await one('select id from payment_methods where user_id = $1', [me.id])).id;
    const c = await ok(me.api('POST', '/cart/items', { itemId: itemA, qty: 1 })); await ok(me.api('POST', '/me/delete/code'));
    const code = lastCode(), order = () => me.api('POST', '/orders', { addressId: at, paymentMethodId: cash, expectedTotal: c.bill.total }), del = () => me.api('POST', '/me/delete', { code });
    const release = await hold('select id from users where id = $1 for update', [me.id]), one1 = first === 'order' ? order() : del();
    await waiting(1); const two = first === 'order' ? del() : order(); await waiting(2).finally(release);
    const [x, y] = await Promise.all([one1, two]);
    assert.equal(x.status, 200, JSON.stringify(x.body)); assert.ok([400, 401, 409].includes(y.status), JSON.stringify(y));
    const open = (await one(`select count(*)::int n from orders where user_id = $1`, [me.id])).n; assert.equal(open, first === 'order' ? 1 : 0);
    if (first === 'order') await ok(boss('POST', `/admin/orders/${x.body.id}/cancel`, { reason: 'Test' }));
  }
});

test('a rider deletes the account: first the cash and the money, then papers, place and name are gone', async () => {
  const r = await newRider('9000000056', 'Harpreet (Testwala)'), key = `r${r.id}`, who = await newCustomer('9000000057', 'Buyer');
  await ok(who.api('PATCH', '/me/preferences', { language: 'hi' }));
  const id = await who.order([[itemA, 1], [itemB, 1]]), part = await partOf(id, A);
  await ok(act(ownerA, A, part.id, 'accept')); await ok(act(ownerB, B, (await partOf(id, B)).id, 'accept'));
  await ok(boss('POST', `/admin/orders/${id}/rider`, { riderId: r.id }));
  assert.equal((await ok(r.api('GET', '/me/delete'))).block.kind, 'order');
  await ok(r.api('POST', `/chats/${part.id}`, { body: 'Harpreet here, at the gate' })); await ok(ownerA('POST', `/chats/${part.id}`, { body: 'Come in' }));
  // Once this rider was replaced before the pickup, and the next one has the same name
  const twin = await newRider('9000000062', 'Harpreet (Testwala)'), other = await newCustomer('9000000063', 'Another'), swap = await other.order([[itemA, 1]]), sp = await partOf(swap, A);
  await ok(act(ownerA, A, sp.id, 'accept')); await pool.query('update orders set rider_id = $2, rider_assigned_at = now() where id = $1', [swap, r.id]); await ok(r.api('POST', `/chats/${sp.id}`, { body: 'On my way' }));
  await pool.query('update orders set rider_id = $2, rider_assigned_at = now() where id = $1', [swap, twin.id]); await ok(twin.api('POST', `/chats/${sp.id}`, { body: 'I come now' })); await ok(boss('POST', `/admin/orders/${swap}/cancel`, { reason: 'Test' }));
  await pool.query(`update order_parts set status = 'new' where order_id = $1`, [id]); await bring(id, r, { [A]: ownerA, [B]: ownerB });
  for (const type of ['licence', 'licence', 'aadhaar']) await sendPhoto(key, `/rider/documents/${type}`);
  const papers = (await readdir(path.join(config.uploadDir, 'private'))).filter((f) => f.startsWith(`u${r.id}-`)); assert.equal(papers.length, 3, 'the replaced paper too');
  // Customer cash, then the earnings, also when they are less than the smallest withdrawal
  const cash = (await ok(r.api('GET', '/me/delete'))).block; assert.equal(cash.kind, 'cash'); await fails(r.api('POST', '/me/delete/code'), 409);
  assert.equal((await ok(r.api('POST', '/me/delete/payout'))).block.kind, 'cash', 'no money goes out before the cash is in');
  await ok(finance('POST', `/admin/riders/${r.id}/cash`, { amount: cash.amount }));
  const rest = (await ok(r.api('GET', '/me/delete'))).block; assert.equal(rest.kind, 'balance'); assert.equal(rest.bank, null); assert.ok(rest.amount < 10000);
  await fails(r.api('POST', '/me/delete/payout'), 400, /bank account/);
  await ok(r.api('POST', '/bank-accounts', { type: 'bank', holder: 'Harpreet (Testwala)', account_no: '99887766554433', ifsc: 'HDFC0001234' })); await ok(r.api('POST', '/bank-accounts', { type: 'upi', upi_id: 'harpreet@upi' }));
  assert.equal((await ok(r.api('GET', '/me/delete'))).block.bank.last4, '4433');
  const states = await Promise.all([ok(r.api('POST', '/me/delete/payout')), ok(r.api('POST', '/me/delete/payout'))]); for (const s of states) assert.deepEqual(s.block, { kind: 'pending', amount: rest.amount });
  const sent = await many('select id, amount from payouts where rider_id = $1', [r.id]); assert.deepEqual(sent.map((p) => p.amount), [rest.amount], 'a double tap sends the money once');
  assert.match((await ok(boss('GET', '/admin/inbox'))).rows.find((n: any) => /Harpreet/.test(n.body) && n.title === 'Withdrawal request').body, /^Rider Harpreet \(Testwala\): ₹[\d.,]+\. The account is being closed\.$/);
  await ok(finance('POST', `/admin/payouts/${sent[0].id}`, { status: 'paid', reference: 'UTR777' }));
  // An order that is offered at this moment goes on to the next rider
  await ok(rider2('POST', '/rider/online', { online: false })); await ok(rider('POST', '/rider/online', { online: false })); await ok(r.api('POST', '/rider/online', { online: true }));
  const next = await who.order([[itemA, 1]]); await ok(act(ownerA, A, (await partOf(next, A)).id, 'accept'));
  assert.equal((await one(`select rider_id from rider_offers where order_id = $1 and status = 'offered'`, [next])).rider_id, r.id);
  await onDuty();
  const gone = await remove(r.api); assert.equal(gone.status, 200, JSON.stringify(gone.body));
  await tick(); assert.equal((await one(`select rider_id from rider_offers where order_id = $1 and status = 'offered'`, [next])).rider_id, riderId);
  await ok(boss('POST', `/admin/orders/${next}/cancel`, { reason: 'Test' }));
  assert.deepEqual((await many('select sender_name, body from messages where part_id = $1 order by id', [sp.id])), [{ sender_name: '', body: 'On my way' }, { sender_name: 'Harpreet (Testwala)', body: 'I come now' }], 'the other rider with this name keeps it');
  await ok(twin.api('POST', '/me/delete/code')); await ok(twin.api('POST', '/me/delete', { code: lastCode() }));
  // The other riders of these tests drive with the same plate.
  assert.deepEqual((await traces('Harpreet', '9000000056', '99887766554433')), []);
  assert.deepEqual((await readdir(path.join(config.uploadDir, 'private'))).filter((f) => f.startsWith(`u${r.id}-`)), []);
  const row = await one('select plate, city, online, verified, lat, lng from riders where user_id = $1', [r.id]); assert.deepEqual(row, { plate: '', city: '', online: false, verified: false, lat: null, lng: null });
  // What others have received does not name the rider any more, and what they wrote themselves is still there
  assert.equal((await one(`select body from notifications where user_id = $1 and link->>'screen' = 'track' and link->>'id' = $2 and body like 'राइडर%'`, [who.id, String(id)])).body.startsWith('राइडर आपका ऑर्डर #'), true);
  assert.equal((await many(`select 1 from notifications where user_id = (select owner_id from restaurants where id = $1) and body like 'The rider will collect order #%'`, [A])).length >= 1, true);
  assert.deepEqual((await ok(ownerA('GET', `/chats/${part.id}`))).messages.map((m: any) => m.body), ['Come in']);
  const seen = await ok(boss('GET', `/admin/orders/${id}`)); assert.deepEqual([seen.rider.name, seen.rider.phone, seen.rider.plate, seen.riderFee > 0], ['Deleted account', null, '', true]);
  assert.equal((await ok(boss('GET', '/admin/riders'))).rows.some((x: any) => x.id === r.id), false); await fails(boss('GET', `/admin/riders/${r.id}`), 404);
  await fails(boss('PUT', `/admin/riders/${r.id}`, { name: 'Back', phone: '9000000056', vehicle: 'Bike', plate: 'PB99ZZ9999', city: 'X', verified: true }), 404);
  const paid = (await ok(boss('GET', '/admin/payouts?status=paid'))).rows.find((p: any) => p.id === sent[0].id); assert.deepEqual([paid.name, paid.holder, paid.account_no, paid.reference], ['Deleted account', '', '', 'UTR777']);
});

test('an owner deletes the account: both restaurants leave Burpsly, an order at that moment is refused, a new owner can take over', async () => {
  const owner = (await one(`insert into users (role, name, phone) values ('owner','Farida Testwala','9000000058') returning id`)).id, api = await signedIn(owner, 'farida'), who = await newCustomer('9000000059', 'Guest'), r = { id: (await one(`select id from users where phone = '9000000052'`)).id, api: client(`r${(await one(`select id from users where phone = '9000000052'`)).id}`) };
  const add = async (name: string) => {
    const { id } = await ok(boss('POST', '/admin/restaurants', { owner_name: 'Farida Testwala', owner_phone: '9000000058', name, phone: '9000000058', address: 'Street 5', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.93, lng: 77.62, cuisines: ['Pizza'], approved: true }));
    await pool.query(`update opening_hours set opens = '00:00', closes = '00:00' where restaurant_id = $1`, [id]); await ok(api('POST', `/partner/${id}/open`, { open: true }));
    const c = await ok(api('POST', `/partner/${id}/categories`, { name: 'Main' }));
    return { id, item: (await ok(api('POST', `/partner/${id}/items`, { category_id: c.id, name: `Kebab of ${name}`, price: 20000, prep_minutes: 15, is_veg: true, groups: [] }))).id };
  };
  const [x, y] = [await add('Delta One'), await add('Delta Two')];
  assert.deepEqual((await ok(api('GET', '/me/delete'))), { phone: '9000000058', points: 0, coupons: 0, restaurants: 2, block: null });
  // Somebody is on the payment page
  const card = (await ok(who.api('POST', '/payment-methods', { type: 'upi', label: 'Google Pay' }))).id, unpaid = await who.order([[x.item, 1]], card);
  assert.deepEqual((await ok(api('GET', '/me/delete'))).block, { kind: 'paying' }); await ok(who.api('POST', `/orders/${unpaid}/cancel`, { reason: 'x' })); await ok(who.api('DELETE', '/cart'));
  // An order in each restaurant
  const id = await who.order([[x.item, 1], [y.item, 1]]), p = await partOf(id, x.id);
  assert.deepEqual((await ok(api('GET', '/me/delete'))).block, { kind: 'order', id: p.id, no: p.no, outlet: x.id });
  await bring(id, r, { [x.id]: api, [y.id]: api });
  const money = await many('select restaurant_id r, sum(amount)::int n from ledger where restaurant_id = any($1) group by 1 order by 1', [[x.id, y.id]]), all = money.reduce((n, m) => n + m.n, 0);
  assert.deepEqual((await ok(api('GET', '/me/delete'))).block, { kind: 'balance', amount: all, bank: null });
  await ok(api('POST', '/bank-accounts', { type: 'upi', upi_id: 'farida@upi' })); await ok(api('POST', '/bank-accounts', { type: 'bank', holder: 'Farida Testwala', account_no: '1122334455667', ifsc: 'HDFC0001234' }));
  assert.deepEqual((await ok(api('POST', '/me/delete/payout'))).block, { kind: 'pending', amount: all });
  const sent = await many('select id, restaurant_id r, amount n from payouts where restaurant_id = any($1) order by restaurant_id', [[x.id, y.id]]); assert.deepEqual(sent.map(({ r, n }) => ({ r, n })), money);
  for (const s of sent) await ok(finance('POST', `/admin/payouts/${s.id}`, { status: 'paid', reference: 'UTR888' }));
  // A customer taps "Place order" in the moment when the restaurant leaves
  await ok(who.api('DELETE', '/cart')); const c = await ok(who.api('POST', '/cart/items', { itemId: y.item, qty: 1 })), at = (await one('select id from addresses where user_id = $1', [who.id])).id, cash = (await one(`select id from payment_methods where user_id = $1 and type = 'cod'`, [who.id])).id;
  await ok(api('POST', '/me/delete/code')); const code = lastCode();
  const release = await hold('select id from restaurants where id = $1 for update', [x.id]), del = api('POST', '/me/delete', { code });
  await waiting(1); await release(); await ok(del);
  await fails(who.api('POST', '/orders', { addressId: at, paymentMethodId: cash, expectedTotal: c.bill.total }), 400, /Delta Two is closed now/);
  await pool.query('update restaurants set is_open = true, approved = true where id = $1', [y.id]);
  const late = await hold('update restaurants set approved = false where id = $1', [y.id]), order = who.api('POST', '/orders', { addressId: at, paymentMethodId: cash, expectedTotal: c.bill.total });
  await waiting(1).finally(late); await fails(order, 400, /Delta Two is closed now/);
  assert.deepEqual(await traces('Farida', '9000000058', '1122334455667'), []);
  await fails(guest('GET', `/restaurants/${x.id}`), 404);
  const rows = (await ok(boss('GET', '/admin/restaurants?q=Delta'))).rows; assert.deepEqual(rows.map((k: any) => [k.owner_name, k.owner_phone, k.owner_left, k.approved]), [['Deleted account', null, true, false], ['Deleted account', null, true, false]]);
  assert.equal((await ok(boss('GET', '/admin/restaurants?status=waiting&q=Delta'))).total, 0, 'nobody waits for an approval');
  assert.equal((await ok(boss('GET', '/admin/inbox'))).rows[0].body, '"Delta One", "Delta Two": the owner deleted the account.');
  assert.deepEqual((await many('select type, holder, account_no, upi_id, deleted from bank_accounts where user_id = $1', [owner])), [{ type: 'upi', holder: '', account_no: '', upi_id: '', deleted: true }], 'only the account of the payout is left, and it is empty');
  await ok(boss('PUT', `/admin/restaurants/${x.id}`, { ...rows.find((k: any) => k.id === x.id), owner_name: 'New Owner', owner_phone: '9000000060', phone: '9000000060', approved: true }));
  assert.equal((await one('select u.name from restaurants r join users u on u.id = r.owner_id where r.id = $1', [x.id])).name, 'New Owner'); assert.equal((await ok(guest('GET', `/restaurants/${x.id}`))).name ?? 'Delta One', 'Delta One');
  await ok(boss('PUT', `/admin/restaurants/${x.id}`, { ...rows.find((k: any) => k.id === x.id), owner_name: 'New Owner', owner_phone: '9000000060', phone: '9000000060', approved: false }));
});

test('trial server: the sample accounts that everybody uses cannot be deleted, an own one can', async () => {
  const sample = await newCustomer('9876543210', 'Sample'), own = await newCustomer('9000000061', 'Own');
  config.demo = true;
  try {
    assert.deepEqual((await ok(sample.api('GET', '/me/delete'))).block, { kind: 'sample' });
    await fails(sample.api('POST', '/me/delete', { code: '123456' }), 409, /sample account/);
    await ok(own.api('POST', '/me/delete/code')); await ok(own.api('POST', '/me/delete', { code: '123456' }));
  } finally { config.demo = false; }
});
