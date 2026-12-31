import crypto from 'node:crypto';
import { config } from '../config.ts';
import { many, one, transaction, type Tx } from '../db/pool.ts';
import { AppError, bad, inr, notFound, safeEqual } from '../lib.ts';
import { closeIfUnpaid, confirmOrder, pushOrder } from './orders.ts';
import { notify } from './messages.ts';

export const onlineEnabled = () => Boolean(config.razorpay.id && config.razorpay.secret);

/** Without a body it only reads. */
async function razorpay(path: string, body?: object) {
  const r = config.razorpay;
  let res: Response;
  try {
    res = await fetch(r.api + path, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15_000),
      headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(`${r.id}:${r.secret}`).toString('base64') },
      body: body && JSON.stringify(body),
    });
  } catch { throw new AppError(502, 'Payment service is not reachable. Please try again.', 'NO_ANSWER'); }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Razorpay', path, res.status, data?.error?.description);
    // Broken, busy or a wrong key: that says nothing about the payment itself.
    if (res.status >= 500 || [401, 403, 429].includes(res.status)) throw new AppError(502, 'Payment service is not reachable. Please try again.', 'NO_ANSWER');
    throw new AppError(502, 'The payment service refused the request. Please try again.');
  }
  return data;
}

/** Creates (or reuses) the Razorpay order and returns the address of the payment page. */
export async function startPayment(userId: number, orderId: number) {
  if (!onlineEnabled()) throw new AppError(503, 'Online payment is not set up yet. Please choose Cash on Delivery.', 'PAYMENT_OFF');
  const o = await one(`select o.id, o.customer_no, o.status, p.amount, p.provider_order_id from orders o join payments p on p.order_id = o.id where o.id = $1 and o.user_id = $2`, [orderId, userId]);
  if (!o) throw notFound('Order not found');
  if (o.status !== 'payment_pending') throw bad('This order does not need a payment');
  let rid = o.provider_order_id;
  // Tapped again: perhaps the first payment went through and only the report of it was lost.
  if (rid) await findPayment(orderId).catch((e) => console.error('Payment check', orderId, e.message));
  else {
    rid = (await razorpay('/orders', { amount: o.amount, currency: 'INR', receipt: o.customer_no })).id;
    await one('update payments set provider_order_id = $2 where order_id = $1 and provider_order_id is null returning id', [orderId, rid]);
    rid = (await one('select provider_order_id from payments where order_id = $1', [orderId])).provider_order_id;
  }
  return { url: `${config.publicUrl}/pay/${rid}` };
}

export const validSignature = (payload: string, signature: string, secret: string) =>
  safeEqual(crypto.createHmac('sha256', secret).update(payload).digest('hex'), String(signature || ''));

/**
 * Reads the payment at Razorpay, and takes the money when it is only reserved ("authorized").
 * A signature proves who sent the report, not that the money was taken. Reserved money goes back to the customer after some days.
 */
async function takeMoney(providerOrderId: string, paymentId: string, amount: number) {
  const read = () => razorpay(`/payments/${encodeURIComponent(paymentId)}`);
  let p = await read();
  if (p.order_id === providerOrderId && p.currency === 'INR' && p.amount >= amount) {
    // The page and the webhook can both get here. The one that comes second is refused and reads what the first one did.
    if (p.status === 'authorized') p = await razorpay(`/payments/${encodeURIComponent(paymentId)}/capture`, { amount: p.amount, currency: 'INR' }).catch(async (e) => { const now = await read(); if (now.status === 'captured') return now; throw e; });
    if (p.status === 'captured') return;
  }
  console.error('Payment not accepted:', paymentId, 'for', providerOrderId, p.status, p.amount, 'expected', amount);
  throw bad('The payment could not be verified');
}

/** Marks a verified payment as paid. Safe to call twice (page and webhook both report). */
export async function paymentReceived(providerOrderId: string, paymentId: string) {
  const known = await one('select status, amount from payments where provider_order_id = $1', [providerOrderId]);
  if (!known) throw notFound('Payment not found');
  if (known.status === 'paid') return;
  await takeMoney(providerOrderId, paymentId, known.amount);
  await transaction(async (tx) => {
    const row = await one('select order_id from payments where provider_order_id = $1', [providerOrderId], tx);
    const order = await one('select * from orders where id = $1 for update', [row.order_id], tx);
    const pay = await one('select * from payments where order_id = $1 for update', [row.order_id], tx);
    if (pay.status === 'paid') return;
    await tx.query(`update payments set status = 'paid', provider_payment_id = $2, paid_at = now() where id = $1`, [pay.id, paymentId]);
    if (order.status === 'payment_pending') await confirmOrder(tx, order);
    else await addRefund(tx, order.id, pay.amount, 'Payment arrived after the order was closed');
    await pushOrder(tx, order.id);
  });
}

/** Asks Razorpay whether an order was paid without anybody reporting it: the page was closed too early, or the webhook is late. */
export async function findPayment(orderId: number): Promise<boolean> {
  const p = await one('select status, provider_order_id from payments where order_id = $1', [orderId]);
  if (!p?.provider_order_id || p.status === 'paid' || !onlineEnabled()) return false;
  const hit = (await razorpay(`/orders/${p.provider_order_id}/payments`)).items?.find((x: any) => ['captured', 'authorized'].includes(x.status));
  if (!hit) return false;
  await paymentReceived(p.provider_order_id, hit.id);
  return true;
}

let closing = false;
/** Closes orders nobody paid for within 30 minutes. Runs apart from the other background work, because Razorpay may answer slowly. */
export async function closeUnpaid() {
  if (closing) return;
  closing = true;
  try {
    for (const o of await many(`select id from orders where status = 'payment_pending' and created_at < now() - interval '30 minutes' order by id desc limit 100`)) {
      try {
        // Without an answer the order stays open and is asked again next time: closing a paid order would be worse.
        if (!(await findPayment(o.id).catch((e) => { if (e.code === 'NO_ANSWER') throw e; return false; }))) await closeIfUnpaid(o.id);
      } catch (e: any) { console.error('Unpaid order', o.id, e.message); if (e.code === 'NO_ANSWER') break; }
    }
  } finally { closing = false; }
}

export async function addRefund(tx: Tx, orderId: number, amount: number, reason: string) {
  if (amount <= 0) return;
  const { id } = await one('insert into refunds (order_id, amount, reason) values ($1,$2,$3) returning id', [orderId, amount, reason], tx);
  tx.after(() => { sendRefund(id).catch((e) => console.error('Refund', id, e.message)); });
}

/** Sends a refund to Razorpay. A failure stays visible to Finance, who can retry it. */
export async function sendRefund(id: number) {
  const r = await one(`select r.*, p.provider_payment_id, o.customer_no, o.user_id from refunds r join payments p on p.order_id = r.order_id join orders o on o.id = r.order_id
    where r.id = $1 and r.status in ('pending','failed')`, [id]);
  if (!r) return;
  // Claim it, so two clicks cannot refund twice.
  const claimed = await one(`update refunds set status = 'pending', error = 'sending' where id = $1 and status in ('pending','failed') and coalesce(error,'') <> 'sending' returning id`, [id]);
  if (!claimed) throw bad('This refund is already being sent');
  try {
    if (!onlineEnabled()) throw new Error('Online payment is not set up');
    // An earlier try may have reached Razorpay although its answer got lost. Sending again would refund twice.
    const sent = r.error ? (await razorpay(`/payments/${r.provider_payment_id}/refunds?count=100`)).items?.find((f: any) => f.notes?.refund === String(id) && f.status !== 'failed') : null;
    const res = sent ?? await razorpay(`/payments/${r.provider_payment_id}/refund`, { amount: r.amount, notes: { refund: String(id) } });
    await transaction(async (tx) => {
      await tx.query(`update refunds set status = 'done', provider_refund_id = $2, error = null, done_at = now() where id = $1`, [id, res.id]);
      await notify(tx, r.user_id, 'refund_done', { amount: inr(r.amount), no: r.customer_no }, { screen: 'order', id: r.order_id });
    });
  } catch (e: any) {
    await one(`update refunds set status = 'failed', error = $2 where id = $1 returning id`, [id, e.message]);
    throw e;
  }
}
export const pendingRefunds = () => many(`select id from refunds where status = 'pending' and error is null and created_at < now() - interval '1 minute'`);
