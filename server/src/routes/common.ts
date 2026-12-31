import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { need } from '../auth.ts';
import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { AppError, bad, countTry, notFound, parse, token } from '../lib.ts';
import { emit } from '../live.ts';
import { id as idSchema, schemas } from '../schemas.ts';
import { closingState, deleteAccount, fileOf, mustBeFree, payOutAll } from '../services/closing.ts';
import { askCode, checkCode, RESEND_SECONDS, stopGuessing, type Use } from '../services/codes.ts';
import { notify, notifyAdmin, sendCode } from '../services/messages.ts';
import { cleanPhoto } from '../services/photo.ts';
import { me } from './auth.ts';

export const common = Router();
const pid = (v: any) => parse(idSchema, v);

common.get('/config', (_req, res) => { res.json({ mapTiles: config.mapTiles, mapCredit: config.mapCredit, supportPhone: config.supportPhone, google: Boolean(config.google.id && config.google.secret), whatsapp: Boolean(config.whatsapp.token && config.whatsapp.phoneId) }); });

common.put('/me', need(), async (req, res) => {
  const p = parse(schemas.profile, req.body);
  if (p.email && (await one('select 1 from users where role = $1 and lower(email) = lower($2) and id <> $3', [req.user.role, p.email, req.user.id]))) throw bad('This email is already used by another account');
  await pool.query('update users set name = $2, email = case when $4 then $3 else email end, photo = coalesce($5, photo) where id = $1', [req.user.id, p.name, p.email ?? null, p.email !== undefined, p.photo ?? null]);
  if (p.referral && req.user.role === 'customer') {
    const by = await one('select id from users where referral_code = $1 and id <> $2', [p.referral, req.user.id]);
    if (!by) throw bad('This invite code is not valid');
    const ok = await one(`update users set referred_by = $2 where id = $1 and referred_by is null and not exists (select 1 from orders where user_id = $1 and status <> 'cancelled') returning id`, [req.user.id, by.id]);
    if (!ok) throw bad('An invite code works only before your first order');
  }
  res.json(await me(req.user.id));
});
common.patch('/me/preferences', need(), async (req, res) => {
  const p = parse(schemas.prefs, req.body);
  await pool.query('update users set language = coalesce($2, language), notify = coalesce($3, notify) where id = $1', [req.user.id, p.language ?? null, p.notify ? JSON.stringify(p.notify) : null]);
  res.json(await me(req.user.id));
});

// ---------- delete the own account: first what happens, then a code, then it is gone ----------
const closing = (u: any): Use => `delete:${u.role as 'customer' | 'owner' | 'rider'}`;
common.get('/me/delete', need(), async (req, res) => { res.json(await closingState(req.user)); });
common.post('/me/delete/payout', need('owner', 'rider'), async (req, res) => { await payOutAll(req.user.id); res.json(await closingState(req.user)); });
common.post('/me/delete/code', need(), async (req, res) => {
  const { phone } = req.user;
  if (!phone) throw bad('This account has no mobile number');
  await mustBeFree(req.user);
  await stopGuessing(phone, closing(req.user));
  await askCode(phone, closing(req.user), 6, (code) => sendCode(phone, code, 'account deletion'));
  res.json({ resendIn: RESEND_SECONDS });
});
common.post('/me/delete', need(), async (req, res) => {
  await mustBeFree(req.user);
  // Somebody who signs in with Google may have no number. Then the login is all there is to check.
  if (req.user.phone) await checkCode(req.user.phone, closing(req.user), parse(schemas.code6, req.body).code);
  await deleteAccount(req.user.id);
  res.json({ ok: true });
});

common.get('/notifications', need(), async (req, res) => { res.json(await many('select id, title, body, link, read, created_at from notifications where user_id = $1 order by id desc limit 100', [req.user.id])); });
common.post('/notifications/read', need(), async (req, res) => { await pool.query('update notifications set read = true where user_id = $1 and not read', [req.user.id]); res.json({ ok: true }); });

// ---------- uploads: the real file type is checked, never the name ----------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
export function imageType(b: Buffer) {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
}
export async function store(buffer: Buffer | undefined, folder = '', prefix = '') {
  const type = buffer && imageType(buffer), photo = type && cleanPhoto(buffer, type);
  if (!photo) throw bad('Please choose a JPG or PNG photo');
  const name = `${prefix}${token(16)}.${type}`;
  await mkdir(path.join(config.uploadDir, folder), { recursive: true });
  await writeFile(path.join(config.uploadDir, folder, name), photo);
  return name;
}
export const receive = (req: any, res: any) => new Promise<void>((ok, no) => upload(req, res, (e: any) => (e ? no(bad(e.code === 'LIMIT_FILE_SIZE' ? 'The photo must be smaller than 5 MB' : 'The photo could not be uploaded')) : ok())));
common.post('/uploads', need(), async (req, res) => {
  countTry(`upload:${req.user.id}`, 200, 60 * 60_000, 'Too many photos. Please try again after one hour.');
  await receive(req, res);
  res.json({ url: '/uploads/' + (await store(req.file?.buffer, '', fileOf(req.user.id))) });
});

// ---------- support ----------
common.get('/tickets', need(), async (req, res) => { res.json(await many(`select t.*, (select body from messages m where m.ticket_id = t.id order by id desc limit 1) last from tickets t where user_id = $1 order by updated_at desc`, [req.user.id])); });
common.post('/tickets', need(), async (req, res) => {
  const b = parse(schemas.ticket, req.body);
  countTry(`ticket:${req.user.id}`, 10, 60 * 60_000);
  if (b.orderId && !(await one(`select 1 from orders o where o.id = $1 and ($2 in (o.user_id, o.rider_id) or exists (select 1 from order_parts p join restaurants r on r.id = p.restaurant_id where p.order_id = o.id and r.owner_id = $2))`, [b.orderId, req.user.id]))) throw notFound('Order not found');
  const t = await transaction(async (tx) => {
    const row = await one('insert into tickets (user_id, phone, role, order_id, kind, subject) values ($1,$2,$3,$4,$5,$6) returning *', [req.user.id, req.user.phone, req.user.role, b.orderId ?? null, b.kind, b.subject], tx);
    await tx.query('insert into messages (ticket_id, sender, sender_name, body) values ($1,$2,$3,$4)', [row.id, req.user.role, req.user.name, b.body]);
    await notifyAdmin(tx, 'New support request', b.subject, { page: 'support', id: row.id });
    return row;
  });
  res.json(t);
});
/** For people who cannot sign in. Reply goes by phone, so no reading is possible here. */
common.post('/support/public', async (req, res) => {
  const b = parse(schemas.publicTicket, req.body);
  countTry(`public-ticket:${req.ip}`, 5, 60 * 60_000);
  await transaction(async (tx) => {
    const t = await one(`insert into tickets (phone, role, subject) values ($1,$2,$3) returning id`, [b.phone, b.role, b.topic], tx);
    await tx.query('insert into messages (ticket_id, sender, sender_name, body) values ($1,$2,$3,$4)', [t.id, b.role, `+91 ${b.phone}`, b.body]);
    await notifyAdmin(tx, 'New support request', b.topic, { page: 'support', id: t.id });
  });
  res.json({ ok: true });
});
const ownTicket = async (req: any) => {
  const t = await one('select * from tickets where id = $1 and user_id = $2', [pid(req.params.id), req.user.id]);
  if (!t) throw notFound('Request not found');
  return t;
};
common.get('/tickets/:id', need(), async (req, res) => { const t = await ownTicket(req); res.json({ ...t, messages: await many('select id, sender, sender_name, body, created_at from messages where ticket_id = $1 order by id', [t.id]) }); });
common.post('/tickets/:id/messages', need(), async (req, res) => {
  const t = await ownTicket(req), { body } = parse(schemas.message, req.body);
  if (t.status === 'resolved') throw bad('This request is closed. Please create a new one.');
  await pool.query('insert into messages (ticket_id, sender, sender_name, body) values ($1,$2,$3,$4)', [t.id, req.user.role, req.user.name, body]);
  await pool.query(`update tickets set status = 'open', updated_at = now() where id = $1`, [t.id]);
  emit('admin', 'ticket', { id: t.id });
  res.json({ ok: true });
});

// ---------- restaurant and rider chat for one order part ----------
const chatPart = async (req: any) => {
  const p = await one(`select p.id, p.no, p.status, o.no order_no, o.rider_id, r.owner_id, r.name from order_parts p join orders o on o.id = p.order_id join restaurants r on r.id = p.restaurant_id where p.id = $1 and $2 in (o.rider_id, r.owner_id)`, [pid(req.params.id), req.user.id]);
  if (!p) throw notFound('Order not found');
  return p;
};
common.get('/chats/:id', need('owner', 'rider'), async (req, res) => { const p = await chatPart(req); res.json({ open: !['delivered', 'cancelled', 'rejected'].includes(p.status), messages: await many('select id, sender, sender_name, body, created_at from messages where part_id = $1 order by id', [p.id]) }); });
common.post('/chats/:id', need('owner', 'rider'), async (req, res) => {
  const p = await chatPart(req), { body } = parse(schemas.message, req.body);
  if (['delivered', 'cancelled', 'rejected'].includes(p.status)) throw bad('This order is closed');
  if (!p.rider_id) throw bad('No rider is assigned yet');
  const mine = req.user.role === 'owner', to = mine ? p.rider_id : p.owner_id;
  await transaction(async (tx) => {
    await tx.query('insert into messages (part_id, sender, sender_name, body) values ($1,$2,$3,$4)', [p.id, req.user.role, mine ? p.name : req.user.name, body]);
    await notify(tx, to, 'chat', { name: mine ? p.name : req.user.name, body }, { screen: 'chat', id: p.id });
    tx.after(() => emit([`user:${p.rider_id}`, `user:${p.owner_id}`], 'chat', { id: p.id }));
  });
  res.json({ ok: true });
});

// ---------- road route for maps ----------
const routes = new Map<string, { at: number; points: [number, number][] }>();
/** Public routing servers allow about one request a second, so requests wait for their turn. False: too many are waiting. */
let nextTurn = 0;
async function routingTurn() {
  const now = Date.now(), at = Math.max(now, nextTurn);
  if (at - now > 3000) return false;
  nextTurn = at + 1100;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
  return true;
}
common.get('/route', async (req, res) => {
  const pts = String(req.query.points || '').split(';').map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)) as [number, number][];
  if (pts.length < 2 || pts.length > 6) throw new AppError(400, 'Route is not possible');
  const straight = { points: pts, road: false };
  if (!config.routingUrl) return void res.json(straight);
  const key = pts.map((p) => p.map((n) => n.toFixed(3)).join()).join(';');
  const hit = routes.get(key);
  if (hit && Date.now() - hit.at < 600_000) return void res.json({ points: hit.points, road: true });
  try {
    if (!(await routingTurn())) return void res.json(straight);
    const r = await fetch(`${config.routingUrl}/route/v1/driving/${pts.map(([a, b]) => `${b},${a}`).join(';')}?overview=full&geometries=geojson`, { headers: { 'user-agent': 'BurpslyServer/1.0' }, signal: AbortSignal.timeout(5000) });
    const points = ((await r.json()) as any).routes[0].geometry.coordinates.map(([x, y]: number[]) => [y, x]);
    if (routes.size > 500) routes.clear();
    routes.set(key, { at: Date.now(), points });
    res.json({ points, road: true });
  } catch { res.json(straight); }
});
