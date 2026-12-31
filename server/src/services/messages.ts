import { config } from '../config.ts';
import { many, one, type Tx } from '../db/pool.ts';
import { AppError } from '../lib.ts';
import { emit } from '../live.ts';

/** Notification texts in both languages. {x} is replaced by a value. */
const texts = {
  order_confirmed: { en: ['Order confirmed', 'Your order #{no} has been sent to the restaurant.'], hi: ['ऑर्डर कन्फर्म हो गया', 'आपका ऑर्डर #{no} रेस्टोरेंट को भेज दिया गया है।'] },
  order_preparing: { en: ['Your food is being prepared', '{name} is preparing your order #{no}.'], hi: ['आपका खाना बन रहा है', '{name} आपका ऑर्डर #{no} तैयार कर रहा है।'] },
  rider_assigned: { en: ['Delivery partner assigned', '{name} will deliver your order #{no}.'], hi: ['डिलीवरी पार्टनर मिल गया', '{name} आपका ऑर्डर #{no} पहुँचाएँगे।'] },
  order_out: { en: ['Out for delivery', 'Order #{no} is on its way. Keep the delivery code ready.'], hi: ['डिलीवरी के लिए निकल गया', 'ऑर्डर #{no} रास्ते में है। डिलीवरी कोड तैयार रखें।'] },
  rider_reached: { en: ['Your delivery partner has arrived', 'Share the code {code} to receive order #{no}.'], hi: ['डिलीवरी पार्टनर पहुँच गया है', 'ऑर्डर #{no} लेने के लिए कोड {code} बताएँ।'] },
  order_delivered: { en: ['Order delivered', 'Enjoy your meal! Rate order #{no} and earn GreenPoints.'], hi: ['ऑर्डर डिलीवर हो गया', 'खाने का आनंद लें! ऑर्डर #{no} को रेटिंग दें और GreenPoints पाएँ।'] },
  order_cancelled: { en: ['Order cancelled', 'Order #{no} was cancelled. {reason}'], hi: ['ऑर्डर कैंसल हो गया', 'ऑर्डर #{no} कैंसल हो गया। {reason}'] },
  part_rejected: { en: ['A restaurant could not accept', '{name} could not accept its part of order #{no}. The amount was removed from your bill.'], hi: ['एक रेस्टोरेंट ऑर्डर नहीं ले सका', '{name} ऑर्डर #{no} का अपना हिस्सा नहीं ले सका। वह रकम बिल से हटा दी गई है।'] },
  refund_done: { en: ['Refund sent', '{amount} for order #{no} has been refunded.'], hi: ['रिफंड भेज दिया गया', 'ऑर्डर #{no} के {amount} वापस कर दिए गए हैं।'] },
  new_order: { en: ['New order received!{at}', 'Order #{no} for {amount}. Please accept it in time.'], hi: ['नया ऑर्डर मिला!{at}', 'ऑर्डर #{no}, {amount}। कृपया समय पर स्वीकार करें।'] },
  part_cancelled: { en: ['Order cancelled{at}', 'Order #{no} was cancelled.'], hi: ['ऑर्डर कैंसल हो गया{at}', 'ऑर्डर #{no} कैंसल हो गया।'] },
  part_expired: { en: ['Order missed{at}', 'Order #{no} was not accepted in time and was rejected.'], hi: ['ऑर्डर छूट गया{at}', 'ऑर्डर #{no} समय पर स्वीकार नहीं हुआ, इसलिए रिजेक्ट हो गया।'] },
  partner_rider: { en: ['Rider assigned{at}', '{name} will collect order #{no}.'], hi: ['राइडर मिल गया{at}', '{name} ऑर्डर #{no} लेने आएँगे।'] },
  partner_arrived: { en: ['Rider has arrived{at}', '{name} is here for order #{no}.'], hi: ['राइडर पहुँच गया{at}', '{name} ऑर्डर #{no} लेने आ गए हैं।'] },
  settlement: { en: ['Settlement created{at}', '{amount} will be sent to your account.'], hi: ['सेटलमेंट बन गया{at}', '{amount} आपके खाते में भेजे जाएँगे।'] },
  payout_paid: { en: ['Payout sent{at}', '{amount} was sent. Reference: {ref}'], hi: ['पैसे भेज दिए गए{at}', '{amount} भेज दिए गए। रेफरेंस: {ref}'] },
  payout_rejected: { en: ['Payout rejected{at}', '{amount} was returned to your balance. {reason}'], hi: ['पेआउट रिजेक्ट हुआ{at}', '{amount} आपके बैलेंस में वापस आ गए। {reason}'] },
  rider_order: { en: ['New order for you', 'Burpsly has given you order #{no}. First stop: {name}.'], hi: ['आपके लिए नया ऑर्डर', 'Burpsly ने आपको ऑर्डर #{no} दिया है। सबसे पहले {name} जाएँ।'] },
  rider_order_cancelled: { en: ['Order cancelled', 'Order #{no} was cancelled.'], hi: ['ऑर्डर कैंसल हो गया', 'ऑर्डर #{no} कैंसल हो गया।'] },
  order_ready: { en: ['Order is ready', '{name} has order #{no} ready.'], hi: ['ऑर्डर तैयार है', '{name} पर ऑर्डर #{no} तैयार है।'] },
  restaurant_approved: { en: ['Your restaurant is approved', '{name} can take orders now. Open it with the switch on the home page.'], hi: ['आपका रेस्टोरेंट मंज़ूर हो गया', '{name} अब ऑर्डर ले सकता है। होम पेज के स्विच से इसे खोलें।'] },
  restaurant_on_hold: { en: ['Your restaurant is on hold', '{name} cannot take new orders right now. Please contact support.'], hi: ['आपका रेस्टोरेंट रोका गया है', '{name} अभी नए ऑर्डर नहीं ले सकता। कृपया सपोर्ट से संपर्क करें।'] },
  rider_verified: { en: ['You are verified', 'You can go online and deliver orders now.'], hi: ['आपका खाता मंज़ूर हो गया', 'अब आप ऑनलाइन होकर ऑर्डर पहुँचा सकते हैं।'] },
  rider_on_hold: { en: ['Your account is on hold', 'You cannot take new orders right now. Please contact support.'], hi: ['आपका खाता रोका गया है', 'आप अभी नए ऑर्डर नहीं ले सकते। कृपया सपोर्ट से संपर्क करें।'] },
  document_rejected: { en: ['A document was not accepted', 'Please open Documents and upload a clear photo again.'], hi: ['एक दस्तावेज़ मंज़ूर नहीं हुआ', 'कृपया दस्तावेज़ पेज खोलकर साफ़ फ़ोटो दोबारा भेजें।'] },
  points: { en: ['You earned GreenPoints', '{points} GreenPoints were added.'], hi: ['आपको GreenPoints मिले', '{points} GreenPoints जोड़े गए।'] },
  chat: { en: ['Message from {name}', '{body}'], hi: ['{name} का संदेश', '{body}'] },
  ticket_reply: { en: ['Support replied', '{body}'], hi: ['सपोर्ट का जवाब आया', '{body}'] },
} as const;

const fill = (s: string, v: Record<string, any>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export async function notify(tx: Tx, userId: number | null, key: keyof typeof texts, vars: Record<string, any> = {}, link: object | null = null) {
  if (!userId) return;
  const lang = (await one('select language from users where id = $1', [userId], tx))?.language === 'hi' ? 'hi' : 'en';
  const [title, body] = texts[key][lang];
  const n = { title: fill(title, vars), body: fill(body, vars).trim(), link };
  await tx.query('insert into notifications (user_id, title, body, link) values ($1,$2,$3,$4)', [userId, n.title, n.body, link]);
  tx.after(() => emit(`user:${userId}`, 'notification', { ...n, kind: key }));
}
/** A message for the owner of a restaurant. With more than one restaurant the title says which one it is about, and the link opens that one. */
export async function notifyOwner(tx: Tx, restaurantId: number, key: keyof typeof texts, vars: Record<string, any>, link: object) {
  const r = await one('select owner_id, name, (select count(*)::int from restaurants x where x.owner_id = r.owner_id) n from restaurants r where id = $1', [restaurantId], tx);
  await notify(tx, r.owner_id, key, { ...vars, at: r.n > 1 ? ` (${r.name})` : '' }, { ...link, outlet: restaurantId });
}
export async function notifyAdmin(tx: Tx, title: string, body: string, link: object | null = null) {
  await tx.query('insert into notifications (user_id, title, body, link) values (null,$1,$2,$3)', [title, body, link]);
  tx.after(() => emit('admin', 'notification', { title, body }));
}
export async function logActivity(tx: { query: Tx['query'] }, kind: string, text: string, adminId: number | null = null) {
  await tx.query('insert into activity (kind, text, admin_id) values ($1,$2,$3)', [kind, text, adminId]);
  emit('admin', 'activity');
}

/** refused: reads the answer of services that report an error with the status 200. */
async function post(url: string, init: RequestInit, service: string, refused: (answer: any) => boolean = () => false) {
  let res: Response, text: string, answer: any = null;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }); text = await res.text(); } catch { throw new AppError(502, `${service} is not reachable. Please try again.`); }
  try { answer = JSON.parse(text); } catch { /* not JSON: only the status counts */ }
  if (!res.ok || refused(answer)) { console.error(service, res.status, text.slice(0, 300)); throw new AppError(502, `${service} could not send the message. Please try again.`); }
}

/** Sends a short code by SMS. "log" prints it in this terminal and is for development only. */
export async function sendCode(phone: string, code: string, purpose: 'login' | 'delivery' | 'account deletion') {
  if (config.demo) return;
  const s = config.sms;
  if (s.provider === 'msg91') {
    if (!s.msg91Key || !s.msg91Template) throw new AppError(503, 'SMS is not set up yet');
    return post('https://control.msg91.com/api/v5/flow/', {
      method: 'POST', headers: { authkey: s.msg91Key, 'content-type': 'application/json' },
      body: JSON.stringify({ template_id: s.msg91Template, recipients: [{ mobiles: `91${phone}`, otp: code, purpose }] }),
    }, 'SMS service', (answer) => answer?.type === 'error');
  }
  if (s.provider === 'twilio') {
    if (!s.twilioSid || !s.twilioToken || !s.twilioFrom) throw new AppError(503, 'SMS is not set up yet');
    return post(`https://api.twilio.com/2010-04-01/Accounts/${s.twilioSid}/Messages.json`, {
      method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${s.twilioSid}:${s.twilioToken}`).toString('base64') },
      body: new URLSearchParams({ To: `+91${phone}`, From: s.twilioFrom, Body: `${code} is your Burpsly ${purpose} code. Do not share it.` }),
    }, 'SMS service');
  }
  if (config.production) throw new AppError(503, 'SMS is not set up yet');
  console.log(`[development SMS] +91${phone} ${purpose} code: ${code}`);
}

export async function sendWhatsAppCode(phone: string, code: string) {
  const w = config.whatsapp;
  if (!w.token || !w.phoneId) throw new AppError(503, 'WhatsApp login is not set up yet. Please use Send OTP.');
  await post(`https://graph.facebook.com/v21.0/${w.phoneId}/messages`, {
    method: 'POST', headers: { authorization: `Bearer ${w.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: `91${phone}`, type: 'template',
      template: { name: w.template, language: { code: 'en' }, components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }] },
    }),
  }, 'WhatsApp');
}

/** Somebody deletes the account: takes the name out of what the admins and other people have received. */
export async function forgetName(tx: Tx, u: { id: number; role: string; name: string; phone: string | null }) {
  if (u.role === 'owner') return; // these texts name the restaurant, not the owner
  // For admins: "Rider Asha accepted order #ORD12", "New rider Asha registered", "Rider Asha: ₹500", "Customer Asha blocked".
  for (const name of [u.name, u.phone]) if (name) {
    const line = [`^(${u.role === 'rider' ? 'Rider|New rider' : 'Customer'}) ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(:| accepted| went| registered| blocked| unblocked)`, '\\1\\2'];
    await tx.query('update activity set text = regexp_replace(text, $1, $2) where text ~ $1', line);
    await tx.query('update notifications set body = regexp_replace(body, $1, $2) where user_id is null and body ~ $1', line);
  }
  if (u.role !== 'rider' || !u.name) return;
  await tx.query(`delete from notifications where user_id is null and link->>'page' = 'riders' and link->>'id' = $1`, [String(u.id)]);
  // For the customers and restaurants of this rider: "Asha will deliver your order #12".
  for (const key of ['rider_assigned', 'partner_rider', 'partner_arrived'] as const) for (const lang of ['en', 'hi'] as const) {
    const after = texts[key][lang][1].replace('{name}', '').split('{no}')[0];
    await tx.query(`update notifications set body = $3 || substr(body, length($2) + 1) where starts_with(body, $2) and user_id in
      (select user_id from orders where rider_id = $1 union select r.owner_id from orders o join order_parts p on p.order_id = o.id join restaurants r on r.id = p.restaurant_id where o.rider_id = $1)`, [u.id, u.name + after, (lang === 'hi' ? 'राइडर' : 'The rider') + after]);
  }
}

export async function broadcast(tx: Tx, role: string, title: string, body: string): Promise<number> {
  const rows = await many(`insert into notifications (user_id, title, body, link)
    select id, $2, $3, '{"screen":"offers"}' from users where role = $1 and not blocked and coalesce((notify->>'offers')::boolean, true) returning user_id`, [role, title, body], tx);
  tx.after(() => { for (const r of rows) emit(`user:${r.user_id}`, 'notification', { title, body }); });
  return rows.length;
}
