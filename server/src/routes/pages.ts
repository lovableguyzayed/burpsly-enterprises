import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Router, type Response } from 'express';
import PDFDocument from 'pdfkit';
import { config } from '../config.ts';
import { many, one } from '../db/pool.ts';
import { bad, notFound } from '../lib.ts';
import { orderView } from '../services/orders.ts';
import { paymentReceived, validSignature } from '../services/payments.ts';
import { invoiceTokens } from './customer.ts';

/** Small web pages that the apps open: map, public tracking, payment and invoice. */
export const pages = Router();
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shell = (title: string, body: string, head = '', attrs = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${head}</head><body ${attrs}>${body}</body></html>`;

const mapPage = (track = '', lang = 'en') => shell('Burpsly', `<div id="map"></div><div class="centre"></div><div class="offline">Map is not available right now</div>${track ? '<div id="info">Loading…</div>' : ''}<script src="/leaflet/leaflet.js"></script><script src="/public/map.js"></script>`,
  `<link rel="stylesheet" href="/leaflet/leaflet.css"><style>
  html,body{margin:0;height:100%;font-family:Inter,system-ui,sans-serif;background:#EEF1EF}#map{position:absolute;top:0;right:0;bottom:0;left:0;background:#EEF1EF}
  .grey{filter:grayscale(.75) brightness(1.06) contrast(.92)}
  .halo{width:92px;height:92px;border-radius:50%;background:rgba(59,140,245,.14);display:flex;align-items:center;justify-content:center}.halo>div{width:52px;height:52px;border-radius:50%;background:rgba(59,140,245,.16);display:flex;align-items:center;justify-content:center}.halo svg{margin-top:-38px}
  .dot{width:34px;height:34px;border:2px solid #fff;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.3)}.dot.rider{border-color:#076C3C}
  .label{position:absolute;top:40px;left:19px;transform:translateX(-50%);background:#fff;border-radius:6px;padding:2px 7px;font:600 11px Inter,system-ui;white-space:nowrap;max-width:124px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 4px rgba(0,0,0,.2)}
  .leaflet-control-attribution{font-size:9px!important}.covered .leaflet-bottom{bottom:30px}.centre{display:none}
  .pick .centre{display:block;position:absolute;z-index:900;left:50%;top:50%;width:26px;height:26px;margin:-34px 0 0 -13px;background:#E53935;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-sizing:border-box;box-shadow:0 2px 6px rgba(0,0,0,.35);pointer-events:none}
  .offline{display:none;position:absolute;z-index:800;top:10px;left:50%;transform:translateX(-50%);background:#fff;color:#5B6670;font-size:12px;border-radius:8px;padding:5px 10px;white-space:nowrap}.no-tiles .offline{display:block}
  #info{position:absolute;z-index:900;left:12px;right:12px;bottom:24px;max-width:480px;margin:auto;background:#fff;border-radius:16px;padding:16px;box-shadow:0 4px 20px rgba(0,0,0,.18);display:flex;flex-direction:column;gap:6px;font-size:14px;color:#5B6670}#info b{color:#076C3C;font-size:18px}
  </style>`, `data-tiles="${esc(config.mapTiles)}" data-credit="${esc(config.mapCredit)}" ${track ? `data-track="${esc(track)}" data-lang="${esc(lang)}"` : ''}`);
pages.get('/map', (_req, res) => { res.type('html').send(mapPage()); });
pages.get('/track/:token', async (req, res) => {
  const o = await one('select u.language from orders o join users u on u.id = o.user_id where o.share_token = $1', [req.params.token]);
  res.type('html').send(mapPage(req.params.token, o?.language));
});
pages.get('/api/track/:token', async (req, res) => {
  const o = await one('select id, status, delivered_at from orders where share_token = $1', [req.params.token]);
  if (!o || o.status === 'payment_pending') throw notFound('This tracking link is not valid');
  if (['delivered', 'cancelled'].includes(o.status)) throw notFound('This order is closed, so the tracking link has ended');
  const v = await orderView(o.id, 'public');
  res.json({ status: v.status, eta: v.eta, address: { lat: v.address.lat, lng: v.address.lng }, rider: v.rider && { name: v.rider.name, lat: v.rider.lat, lng: v.rider.lng }, parts: v.parts.filter((p: any) => p.status !== 'rejected').map((p: any) => ({ id: p.id, restaurant: { name: p.restaurant.name, lat: p.restaurant.lat, lng: p.restaurant.lng } })) });
});

// ---------- payment ----------
function secure(res: Response) {
  const nonce = crypto.randomBytes(16).toString('base64');
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'nonce-${nonce}' https://checkout.razorpay.com; style-src 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.razorpay.com; frame-src https://*.razorpay.com; base-uri 'none'`);
  return nonce;
}
const box = `<style>[hidden]{display:none!important}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FAFCFC;font-family:Inter,system-ui,sans-serif;color:#111A21}main{max-width:360px;padding:24px;text-align:center}h1{font-size:22px;margin:0 0 8px}p{color:#5B6670;line-height:1.5}button{display:block;width:100%;box-sizing:border-box;border:0;border-radius:12px;background:#076C3C;color:#fff;font:600 16px Inter,system-ui;padding:16px;margin-top:16px;cursor:pointer}</style>`;
const PAY: Record<string, string[]> = {
  en: ['Burpsly payment', 'Payment received', 'This payment is closed', 'You can go back to the Burpsly app.', 'Pay', 'Order', 'Pay now', 'Checking the payment…', 'We are checking your payment', 'If money was taken, your order will be confirmed in a few minutes. You can go back to the app.', 'The payment page could not load. Please check your internet and try again.'],
  hi: ['Burpsly पेमेंट', 'पेमेंट मिल गया', 'यह पेमेंट बंद हो चुका है', 'अब आप Burpsly ऐप पर वापस जा सकते हैं।', 'पेमेंट करें', 'ऑर्डर', 'अभी पेमेंट करें', 'पेमेंट जाँचा जा रहा है…', 'हम आपका पेमेंट जाँच रहे हैं', 'अगर पैसे कट गए हैं, तो आपका ऑर्डर कुछ मिनट में पक्का हो जाएगा। आप ऐप पर वापस जा सकते हैं।', 'पेमेंट पेज नहीं खुल सका। इंटरनेट जाँचकर फिर कोशिश करें।'],
};
pages.get('/pay/:id', async (req, res) => {
  const p = await one(`select p.amount, p.status, p.provider_order_id, o.customer_no, o.status order_status, o.payment_type, u.name, u.phone, u.email, u.language from payments p join orders o on o.id = p.order_id join users u on u.id = o.user_id where p.provider_order_id = $1`, [req.params.id]);
  if (!p || !config.razorpay.id) throw notFound('Payment not found');
  const nonce = secure(res);
  const [title, received, closed, back, pay, order, now, checking, unsure, later, broken] = PAY[p.language] ?? PAY.en, lang = p.language === 'hi' ? 'hi' : 'en';
  if (p.status === 'paid' || p.order_status !== 'payment_pending') return void res.type('html').send(shell(title, `<main><h1>${p.status === 'paid' ? received : closed}</h1><p>${back}</p></main>`, box, `lang="${lang}"`));
  const options = { key: config.razorpay.id, order_id: p.provider_order_id, amount: p.amount, currency: 'INR', name: 'Burpsly', description: `Order #${p.customer_no}`, prefill: { name: p.name, contact: p.phone ? `+91${p.phone}` : undefined, email: p.email ?? undefined, method: p.payment_type }, theme: { color: '#076C3C' } };
  const amount = `₹${(p.amount / 100).toLocaleString('en-IN')}`;
  res.type('html').send(shell(title, `<main><h1 id="t">${lang === 'hi' ? `${amount} का ${pay}` : `${pay} ${amount}`}</h1><p id="m">${order} #${esc(p.customer_no)}</p><button id="b">${now}</button></main>
<script nonce="${nonce}" src="https://checkout.razorpay.com/v1/checkout.js"></script><script nonce="${nonce}">
const o=${JSON.stringify(options).replace(/</g, '\\u003c')},[received,back,checking,unsure,later,broken]=${JSON.stringify([received, back, checking, unsure, later, broken])},t=document.getElementById('t'),m=document.getElementById('m'),b=document.getElementById('b');
o.handler=async(r)=>{b.hidden=true;m.textContent=checking;try{const x=await fetch('/api/payments/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(r)});if(!x.ok)throw 0;t.textContent=received;m.textContent=back}catch(e){t.textContent=unsure;m.textContent=later}};
const open=()=>{if(!window.Razorpay){m.textContent=broken;return}new Razorpay(o).open()};b.onclick=open;open();
</script>`, box, `lang="${lang}"`));
});
pages.post('/api/payments/verify', async (req, res) => {
  const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = req.body ?? {};
  if (!config.razorpay.secret || typeof oid !== 'string' || typeof pid !== 'string' || !validSignature(`${oid}|${pid}`, sig, config.razorpay.secret)) throw bad('The payment could not be verified');
  await paymentReceived(oid, pid);
  res.json({ ok: true });
});
/** Called by Razorpay. The body is raw, because the signature covers the exact bytes. */
export async function webhook(req: any, res: Response) {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString() : '';
  if (!config.razorpay.webhookSecret || !validSignature(raw, String(req.headers['x-razorpay-signature'] ?? ''), config.razorpay.webhookSecret)) throw bad('Wrong signature');
  const e = JSON.parse(raw), p = e.payload?.payment?.entity;
  if (['payment.authorized', 'payment.captured', 'order.paid'].includes(e.event) && p?.order_id && (await one('select 1 from payments where provider_order_id = $1', [p.order_id])))
    // Razorpay repeats a report that ends in an error, and stops the webhook after a day of errors. A payment that does not fit will not fit later either.
    await paymentReceived(p.order_id, p.id).catch((err) => { if (err.status !== 400) throw err; });
  res.json({ ok: true });
}

// ---------- invoice ----------
const need = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(path.join(path.dirname(need.resolve(`${pkg}/package.json`)), file));
let fonts: Record<string, Buffer> | null = null;
pages.get('/invoice/:token', async (req, res) => {
  const t = invoiceTokens.get(req.params.token);
  if (!t || t.until < Date.now()) { invoiceTokens.delete(req.params.token); throw notFound('This link has expired. Please open the invoice again from the app.'); }
  fonts ??= {
    r: font('@expo-google-fonts/inter', '400Regular/Inter_400Regular.ttf'), b: font('@expo-google-fonts/inter', '700Bold/Inter_700Bold.ttf'),
    hr: font('@expo-google-fonts/noto-sans-devanagari', '400Regular/NotoSansDevanagari_400Regular.ttf'), hb: font('@expo-google-fonts/noto-sans-devanagari', '700Bold/NotoSansDevanagari_700Bold.ttf'),
  };
  const o = await orderView(t.orderId, 'customer');
  const legal = await many('select p.restaurant_id id, r.legal_name, r.gstin, r.fssai from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = $1', [t.orderId]);
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Burpsly invoice ${o.customerNo}` } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Burpsly-${o.customerNo}.pdf"`);
  doc.pipe(res);
  for (const [k, f] of Object.entries(fonts)) doc.registerFont(k, f);
  const pick = (s: string, bold = false) => doc.font((/[\u0900-\u097F]/.test(s) ? 'h' : '') + (bold ? 'b' : 'r'));
  const rs = (p: number) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const line = (left: string, right = '', o2: { bold?: boolean; size?: number; color?: string; indent?: number } = {}) => {
    if (doc.y > 750) doc.addPage();
    const y = doc.y, size = o2.size ?? 10;
    doc.fontSize(size).fillColor(o2.color ?? '#111A21');
    if (right) pick(right, o2.bold).text(right, 400, y, { width: 147, align: 'right' });
    pick(left, o2.bold).text(left, 48 + (o2.indent ?? 0), y, { width: right ? 345 : 499 });
    doc.moveDown(0.35);
  };
  const rule = () => { doc.moveTo(48, doc.y + 2).lineTo(547, doc.y + 2).strokeColor('#DDE3E0').stroke(); doc.y += 10; };
  line('Burpsly', 'INVOICE', { bold: true, size: 20, color: '#076C3C' });
  line(`Order #${o.customerNo}`, new Date(o.times.delivered).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }));
  line(`Bill to: ${o.customer.name}`, '', { bold: true });
  line(`${o.address.line}, ${o.address.city} - ${o.address.pincode}`, '', { color: '#5B6670' });
  for (const p of o.parts.filter((x: any) => x.status === 'delivered')) {
    const l = legal.find((x) => x.id === p.restaurant.id);
    rule();
    line(p.restaurant.name, '', { bold: true, size: 12 });
    line([l.legal_name, p.restaurant.address, l.gstin && `GSTIN ${l.gstin}`, l.fssai && `FSSAI ${l.fssai}`].filter(Boolean).join('  |  '), '', { size: 8, color: '#5B6670' });
    for (const i of p.items) { line(`${i.qty} x ${i.name}`, rs(i.qty * i.unitPrice)); if (i.options.length) line(i.options.join(', '), '', { size: 8, color: '#5B6670', indent: 14 }); }
  }
  rule();
  line('Item total', rs(o.bill.itemTotal)); line('Delivery fee', o.bill.deliveryFee ? rs(o.bill.deliveryFee) : 'FREE'); line('Packaging fee', rs(o.bill.packagingFee));
  if (o.bill.discount) line(`Discount${o.bill.couponCode ? ` (${o.bill.couponCode})` : ''}`, `-${rs(o.bill.discount)}`, { color: '#076C3C' });
  rule();
  line('Total', rs(o.bill.total), { bold: true, size: 13 });
  line(`Payment: ${o.payment.label}`, '', { color: '#5B6670' });
  line('This is an order summary. GST is not calculated separately.', '', { size: 8, color: '#5B6670' });
  doc.end();
});
