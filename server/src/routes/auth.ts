import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { bearer, createSession, need } from '../auth.ts';
import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { AppError, bad, checkPassword, countTry, clearTries, digits, hashPassword, parse, safeEqual, sha, token, untry } from '../lib.ts';
import { dropAdmin } from '../live.ts';
import { schemas } from '../schemas.ts';
import { sendCode, sendWhatsAppCode } from '../services/messages.ts';

export const auth = Router();
const RESEND_SECONDS = 25;
/** Wrong codes one number may enter in 24 hours. The restaurant code has only 4 digits, so it allows fewer. */
const WRONG_PER_DAY = { owner: 20, customer: 100, rider: 100 };
const stopGuessing = async (phone: string, role: keyof typeof WRONG_PER_DAY) => {
  if (config.demo) return; // the codes of the trial server are public
  const { wrong } = await one(`select coalesce(sum(least(attempts, 5) - used::int), 0)::int wrong from otps where phone = $1 and role = $2 and created_at > now() - interval '24 hours'`, [phone, role]);
  if (wrong > WRONG_PER_DAY[role]) throw new AppError(429, 'Too many wrong codes today. Please try again tomorrow or contact support.');
};
const fromAddress = (req: any) => `otp:${ipKeyGenerator(req.ip ?? '')}`;

export const me = async (id: number) => {
  const u = await one(`select id, role, name, phone, email, photo, referral_code, referred_by is not null as referred, language, notify, created_at,
    (select coalesce(sum(points),0)::int from points_ledger where user_id = users.id) points from users where id = $1`, [id]);
  return u;
};

/** Finds a customer by phone or creates a new one with an invite code. */
export async function findOrCreateCustomer(by: { phone?: string; email?: string; googleId?: string; name?: string }) {
  const found = by.phone ? await one(`select * from users where role = 'customer' and phone = $1`, [by.phone])
    : await one(`select * from users where role = 'customer' and (google_id = $1 or lower(email) = lower($2)) order by google_id = $1 desc nulls last limit 1`, [by.googleId, by.email]);
  if (found) return { user: found, isNew: !found.name };
  const user = await one(`insert into users (role, name, phone, email, google_id, referral_code) values ('customer',$1,$2,$3,$4,$5) returning *`,
    [by.name ?? '', by.phone ?? null, by.email ?? null, by.googleId ?? null, 'BUR' + token(8).replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase().padEnd(5, digits(5))]);
  await pool.query(`insert into payment_methods (user_id, type, label, is_default) values ($1,'cod','Cash on Delivery',true)`, [user.id]);
  return { user, isNew: true };
}

auth.post('/otp', async (req, res) => {
  const { phone, role, channel } = parse(schemas.otp, req.body);
  if (role !== 'customer') {
    const u = await one('select blocked from users where role = $1 and phone = $2', [role, phone]);
    if (!u) throw new AppError(404, 'This number is not registered. Please contact support.');
  }
  if ((await one('select blocked from users where role = $1 and phone = $2', [role, phone]))?.blocked) throw new AppError(403, 'This account is blocked. Please contact support.');
  await stopGuessing(phone, role);
  // Stops someone who asks for codes for number after number. Many people on mobile data share one address, so a login that works takes its code off the count.
  if (!config.demo) countTry(fromAddress(req), config.otpPerAddress, 60 * 60_000, 'Too many OTP requests. Please try again after one hour.');
  const size = role === 'owner' ? 4 : 6, code = config.demo ? '123456'.slice(0, size) : digits(size);
  // The code is saved before it is sent, one request at a time per number. Otherwise requests that arrive together would all be sent.
  const { id } = await transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`otp:${role}:${phone}`]);
    const recent = await many(`select extract(epoch from now() - created_at)::int age from otps where phone = $1 and role = $2 and created_at > now() - interval '1 hour' order by created_at desc`, [phone, role], tx);
    if (recent[0]?.age < RESEND_SECONDS) throw new AppError(429, 'Please wait before asking for a new OTP');
    if (recent.length >= 6) throw new AppError(429, 'Too many OTP requests. Please try again after one hour.');
    return one(`insert into otps (phone, role, code_hash, expires_at) values ($1,$2,$3, now() + interval '5 minutes') returning id`, [phone, role, sha(`${phone}:${role}:${code}`)], tx);
  });
  try { await (channel === 'whatsapp' ? sendWhatsAppCode(phone, code) : sendCode(phone, code, 'login')); } catch (e) {
    await pool.query('delete from otps where id = $1', [id]); // nothing was sent, so the next try may follow at once
    throw e;
  }
  res.json({ resendIn: RESEND_SECONDS });
});

auth.post('/otp/verify', async (req, res) => {
  const { phone, role, code } = parse(schemas.verify, req.body);
  // Counting and checking happen in one statement, so parallel guesses are all counted.
  const o = await one(`update otps set attempts = attempts + 1 where id = (select id from otps where phone = $1 and role = $2 order by created_at desc limit 1) and not used and expires_at > now() returning *`, [phone, role]);
  if (!o) throw bad('This OTP has expired. Please ask for a new one.');
  if (o.attempts > 5) throw new AppError(429, 'Too many wrong attempts. Please ask for a new OTP.');
  await stopGuessing(phone, role);
  if (!safeEqual(o.code_hash, sha(`${phone}:${role}:${code}`))) throw bad('Wrong OTP. Please check and try again.', 'WRONG_CODE');
  if (!(await one('update otps set used = true where id = $1 and not used returning id', [o.id]))) throw bad('This OTP was already used');
  untry(fromAddress(req));
  let isNew = false, user;
  if (role === 'customer') ({ user, isNew } = await findOrCreateCustomer({ phone }));
  else user = await one('select * from users where role = $1 and phone = $2', [role, phone]);
  if (!user || user.blocked) throw new AppError(403, 'This account is blocked. Please contact support.');
  res.json({ token: await createSession({ userId: user.id }, 60), user: await me(user.id), isNew });
});

auth.post('/logout', async (req, res) => {
  const t = bearer(req);
  if (t) await pool.query('delete from sessions where token_hash = $1', [sha(t)]);
  res.json({ ok: true });
});
auth.get('/me', need(), async (req, res) => { res.json(await me(req.user.id)); });

// ---------- Google sign-in: browser flow, protected with a verifier that only the requesting app knows ----------
const returnTo: Record<string, string> = { customer: 'burpsly-customer://auth', owner: 'burpsly-restaurant://auth', admin: '' };
const states = new Map<string, { app: string; challenge: string; back: string; until: number }>();

auth.get('/google/start', async (req, res) => {
  const app = String(req.query.app), challenge = String(req.query.challenge || ''), back = String(req.query.back || '');
  if (!config.google.id || !config.google.secret) throw new AppError(503, 'Google sign-in is not set up yet. Please use your mobile number.');
  if (!(app in returnTo) || !/^[a-f0-9]{64}$/.test(challenge)) throw bad('Google sign-in could not start');
  const web = [config.publicUrl, ...config.webOrigins].some((o) => back.startsWith(o + '/'));
  if (!web && back !== returnTo[app]) throw bad('Google sign-in could not start');
  for (const [k, v] of states) if (v.until < Date.now()) states.delete(k);
  const state = token();
  states.set(state, { app, challenge, back, until: Date.now() + 600_000 });
  res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: config.google.id, redirect_uri: `${config.publicUrl}/api/auth/google/callback`, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' }));
});

auth.get('/google/callback', async (req, res) => {
  const s = states.get(String(req.query.state));
  states.delete(String(req.query.state));
  // This address is opened by a browser, and without the state nobody knows which app to return to.
  if (!s || s.until < Date.now()) return void res.status(400).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Burpsly</title><body style="font-family:system-ui;text-align:center;padding:20vh 24px;color:#111A21"><h2>Google sign-in expired</h2><p>Please go back to Burpsly and try again.</p><p lang="hi">Google लॉगिन का समय निकल गया। कृपया Burpsly पर वापस जाकर दोबारा कोशिश करें।</p>');
  const go = (q: Record<string, string>) => res.redirect(s.back + (s.back.includes('?') ? '&' : '?') + new URLSearchParams(q));
  if (!req.query.code) return go({ error: 'Google sign-in was cancelled' });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: String(req.query.code), client_id: config.google.id!, client_secret: config.google.secret!, redirect_uri: `${config.publicUrl}/api/auth/google/callback`, grant_type: 'authorization_code' }), signal: AbortSignal.timeout(10_000) }).catch((e) => { console.error('Google:', e.message); return null; });
  if (!r) return go({ error: 'Google could not be reached. Please try again.' });
  if (!r.ok) return go({ error: 'Google sign-in failed' });
  // The token comes straight from Google over https, so its content can be read without checking the signature again.
  const p = JSON.parse(Buffer.from(((await r.json()) as any).id_token.split('.')[1], 'base64url').toString());
  if (p.aud !== config.google.id || !p.email_verified) return go({ error: 'Google sign-in failed' });
  let userId = null, adminId = null;
  if (s.app === 'admin') adminId = (await one('select id from admins where lower(email) = lower($1) and active', [p.email]))?.id;
  else if (s.app === 'owner') userId = (await one(`select id from users where role = 'owner' and lower(email) = lower($1) and not blocked`, [p.email]))?.id;
  else {
    const { user } = await findOrCreateCustomer({ googleId: p.sub, email: p.email, name: p.name });
    if (!user.blocked) { userId = user.id; await pool.query('update users set google_id = $2 where id = $1', [user.id, p.sub]); }
  }
  if (!userId && !adminId) return go({ error: 'This Google account is not registered. Please contact support.' });
  const code = token();
  await pool.query(`insert into login_codes (code_hash, kind, challenge, user_id, admin_id, expires_at) values ($1,'google',$2,$3,$4, now() + interval '2 minutes')`, [sha(code), s.challenge, userId, adminId]);
  go({ code });
});

auth.post('/google/finish', async (req, res) => {
  const c = await one(`delete from login_codes where code_hash = $1 and kind = 'google' and expires_at > now() returning *`, [sha(String(req.body?.code || ''))]);
  if (!c || !safeEqual(c.challenge, sha(String(req.body?.verifier || '')))) throw bad('Google sign-in expired. Please try again.');
  if (c.admin_id) return void res.json({ token: await createSession({ adminId: c.admin_id }, 1), admin: await one('select id, name, email, role from admins where id = $1', [c.admin_id]) });
  const user = await me(c.user_id);
  res.json({ token: await createSession({ userId: c.user_id }, 60), user, isNew: !user.name });
});

// ---------- admin ----------
let dummyHash: string;
auth.post('/admin/login', async (req, res) => {
  const { login, password, remember } = parse(schemas.adminLogin, req.body);
  countTry(`admin:${login.toLowerCase()}:${req.ip}`, 8, 15 * 60_000);
  const a = await one('select * from admins where (lower(email) = lower($1) or lower(username) = lower($1)) and active', [login]);
  // Same work when the account does not exist, so response time tells nothing.
  const ok = await checkPassword(password, a?.password_hash ?? (dummyHash ??= await hashPassword('x')));
  if (!a || !ok) throw new AppError(401, 'Wrong email, username or password');
  clearTries(`admin:${login.toLowerCase()}:${req.ip}`);
  await pool.query('update admins set last_login_at = now() where id = $1', [a.id]);
  res.json({ token: await createSession({ adminId: a.id }, remember ? 30 : 0.5), admin: { id: a.id, name: a.name, email: a.email, role: a.role } });
});

auth.post('/admin/forgot', async (req, res) => {
  const login = String(req.body?.login || '').trim();
  countTry(`forgot:${req.ip}`, 5, 60 * 60_000);
  if (config.production && !config.smtp.url) throw new AppError(503, 'Email is not set up yet. Ask a Super Admin to set a new password for you.');
  const a = await one('select id, email from admins where (lower(email) = lower($1) or lower(username) = lower($1)) and active', [login]);
  if (a) {
    const t = token();
    await pool.query(`insert into login_codes (code_hash, kind, admin_id, expires_at) values ($1,'reset',$2, now() + interval '30 minutes')`, [sha(t), a.id]);
    const link = `${config.publicUrl}/admin/reset?token=${t}`;
    if (config.smtp.url) await fetch(config.smtp.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: a.email, subject: 'Reset your Burpsly password', text: `Open this link within 30 minutes to set a new password:\n${link}` }), signal: AbortSignal.timeout(10_000) }).catch((e) => console.error('Reset mail:', e.message));
    else console.log(`[development mail] ${a.email} password reset: ${link}`);
  }
  res.json({ ok: true }); // the same answer whether or not the account exists
});
auth.post('/admin/reset', async (req, res) => {
  const { token: t, password } = parse(schemas.reset, req.body);
  const c = await one(`delete from login_codes where code_hash = $1 and kind = 'reset' and expires_at > now() returning admin_id`, [sha(t)]);
  if (!c) throw bad('This link has expired. Please ask for a new one.');
  await pool.query('update admins set password_hash = $2 where id = $1', [c.admin_id, await hashPassword(password)]);
  await pool.query('delete from sessions where admin_id = $1', [c.admin_id]);
  dropAdmin(c.admin_id);
  res.json({ ok: true });
});
