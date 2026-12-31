import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { bearer, createSession, need } from '../auth.ts';
import { config } from '../config.ts';
import { one, pool } from '../db/pool.ts';
import { AppError, bad, checkPassword, countTry, clearTries, digits, hashPassword, parse, safeEqual, sha, token, untry } from '../lib.ts';
import { dropAdmin } from '../live.ts';
import { schemas } from '../schemas.ts';
import { askCode, checkCode, RESEND_SECONDS, stopGuessing } from '../services/codes.ts';
import { sendCode, sendWhatsAppCode } from '../services/messages.ts';

export const auth = Router();
const fromAddress = (req: any) => `otp:${ipKeyGenerator(req.ip ?? '')}`;

export const me = async (id: number) => {
  const u = await one(`select id, role, name, phone, email, photo, referral_code, referred_by is not null as referred, language, notify, created_at,
    (select coalesce(sum(points),0)::int from points_ledger where user_id = users.id) points from users where id = $1`, [id]);
  return u;
};

/** Creates a customer with an invite code. */
async function newCustomer(by: { phone?: string; email?: string; googleId?: string; name?: string }) {
  const user = await one(`insert into users (role, name, phone, email, google_id, referral_code) values ('customer',$1,$2,$3,$4,$5) returning *`,
    [by.name ?? '', by.phone ?? null, by.email ?? null, by.googleId ?? null, 'BUR' + token(8).replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase().padEnd(5, digits(5))]);
  await pool.query(`insert into payment_methods (user_id, type, label, is_default) values ($1,'cod','Cash on Delivery',true)`, [user.id]);
  return user;
}

auth.post('/otp', async (req, res) => {
  const { phone, role, channel, digits: boxes } = parse(schemas.otp, req.body);
  // An older restaurant app has 4 boxes, so it gets 4 digits until it has updated itself. Such apps know only trial and test servers: a live server never sends a short code.
  const size = role === 'owner' && !boxes ? 4 : 6;
  if (size === 4 && config.production && !config.demo) throw bad('This version of the app is too old. Please close the app and open it again.');
  if (role !== 'customer') {
    const u = await one('select blocked from users where role = $1 and phone = $2', [role, phone]);
    if (!u) throw new AppError(404, 'This number is not registered. Please contact support.');
  }
  if ((await one('select blocked from users where role = $1 and phone = $2', [role, phone]))?.blocked) throw new AppError(403, 'This account is blocked. Please contact support.');
  await stopGuessing(phone, role);
  // Stops someone who asks for codes for number after number. Many people on mobile data share one address, so a login that works takes its code off the count.
  if (!config.demo) countTry(fromAddress(req), config.otpPerAddress, 60 * 60_000, 'Too many OTP requests. Please try again after one hour.');
  await askCode(phone, role, size, (code) => (channel === 'whatsapp' ? sendWhatsAppCode(phone, code) : sendCode(phone, code, 'login')));
  res.json({ resendIn: RESEND_SECONDS, digits: size });
});

auth.post('/otp/verify', async (req, res) => {
  const { phone, role, code, google } = parse(schemas.verify, req.body);
  await checkCode(phone, role, code);
  untry(fromAddress(req));
  let user = await one('select * from users where role = $1 and phone = $2', [role, phone]);
  const isNew = role === 'customer' && !user?.name;
  if (role === 'customer') user ??= await newCustomer({ phone });
  if (!user || user.blocked) throw new AppError(403, 'This account is blocked. Please contact support.');
  const connected = google ? await connectGoogle(user, google) : undefined;
  res.json({ token: await createSession({ userId: user.id }, 60), user: await me(user.id), isNew, google: connected });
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
/** Google accounts whose email somebody has typed into an account. They wait for the login with the mobile number of that account. */
const waiting = new Map<string, { app: string; challenge: string; id: string; email: string; until: number }>();
/** Both proofs came from the same app within minutes: the code to the number, and Google with the email of this account. Only then may this Google account open it from now on. */
async function connectGoogle(user: any, proof: { code: string; verifier: string }) {
  const g = waiting.get(proof.code);
  if (!g || g.until < Date.now() || g.app !== user.role || !safeEqual(g.challenge, sha(proof.verifier))) return false;
  waiting.delete(proof.code);
  return Boolean(await one(`update users u set google_id = $2 where id = $1 and lower(email) = lower($3) and not exists (select 1 from users o where o.role = u.role and o.google_id = $2 and o.id <> u.id) returning id`, [user.id, g.id, g.email]));
}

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
  if (s.app === 'admin') adminId = (await one('select id from admins where lower(email) = lower($1) and active', [p.email]))?.id; // only a Super Admin enters these emails
  else {
    // Customers and owners type any email into their profile. So the email alone opens no account, only the Google account that is connected to it.
    let user = await one('select id, blocked from users where role = $1 and google_id = $2', [s.app, p.sub]);
    const typed = user ? null : await one('select phone from users where role = $1 and lower(email) = lower($2)', [s.app, p.email]);
    if (typed && !typed.phone) return go({ error: 'This email is in an account with another Google account. Please use that one.' });
    if (typed) {
      const link = token();
      for (const [k, v] of waiting) if (v.until < Date.now()) waiting.delete(k);
      waiting.set(link, { app: s.app, challenge: s.challenge, id: p.sub, email: p.email, until: Date.now() + 600_000 });
      return go({ error: 'This email is already in an account with a mobile number. Please log in with that number now. After that, Google works too.', link });
    }
    if (!user && s.app === 'customer') user = await newCustomer({ googleId: p.sub, email: p.email, name: p.name });
    if (user && !user.blocked) userId = user.id;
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
