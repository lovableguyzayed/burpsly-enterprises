import { existsSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { readToken } from './auth.ts';
import { config } from './config.ts';
import { one, pool } from './db/pool.ts';
import { AppError, sha } from './lib.ts';
import { setIo } from './live.ts';
import { admin } from './routes/admin.ts';
import { auth } from './routes/auth.ts';
import { common } from './routes/common.ts';
import { customer } from './routes/customer.ts';
import { pages, webhook } from './routes/pages.ts';
import { bank, partner } from './routes/partner.ts';
import { rider } from './routes/rider.ts';
import { site } from './routes/site.ts';
import { updates } from './routes/updates.ts';

const root = path.resolve(import.meta.dirname, '../..');
const allowed = (origin?: string) => !origin || origin === config.publicUrl || config.webOrigins.includes(origin) || (!config.production && /^http:\/\/localhost:\d+$/.test(origin));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  const local = config.production ? [] : ['http://localhost:*'];
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: true, directives: {
      'script-src': ["'self'"], 'style-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:', 'blob:', 'https:', 'http:'], 'connect-src': ["'self'", 'ws:', 'wss:', 'https:', ...local],
      'font-src': ["'self'", 'data:'], 'frame-src': ["'self'", ...local], 'frame-ancestors': ["'self'", ...config.webOrigins, ...local], 'upgrade-insecure-requests': config.publicUrl.startsWith('https') ? [] : null,
    } },
    crossOriginResourcePolicy: { policy: 'cross-origin' }, crossOriginOpenerPolicy: false, xFrameOptions: false, strictTransportSecurity: config.publicUrl.startsWith('https'),
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use((req, res, next) => {
    const o = req.headers.origin;
    if (o && allowed(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE'); }
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });

  app.get('/health', async (_req, res) => { await pool.query('select 1'); res.json({ ok: true }); });
  app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }), webhook);
  // PostgreSQL text cannot hold the character NUL, so it never gets past this point.
  app.use((req, _res, next) => next(/%00/.test(req.url) ? new AppError(400, 'The request could not be read') : undefined));
  app.use(express.json({ limit: '200kb', reviver: (_k: string, v: unknown) => (typeof v === 'string' ? v.replaceAll('\0', '') : v) }));
  const limit = (max: number, caller?: (req: Request) => string) => rateLimit({ windowMs: 60_000, limit: max, ...(caller && { keyGenerator: caller }), standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a minute.' } });
  const each = Number(process.env.RATE_LIMIT) || 600;
  // Signed-in people are counted one by one: on a mobile network a whole town can share one address.
  const person = (req: Request) => (req.headers.authorization ? sha(req.headers.authorization) : ipKeyGenerator(req.ip ?? ''));
  app.use('/api/auth', limit(Number(process.env.RATE_LIMIT) || 40));
  app.use('/api', limit(each * 10), limit(each, person));
  app.use('/api/auth', auth);
  app.use('/api', common, customer, partner, bank, rider, admin);
  app.use(pages);
  app.use('/api', (_req, _res, next) => next(new AppError(404, 'Not found')));

  // ---------- files ----------
  // Public photos are plain file names. Private documents live in the folder uploads/private and are only sent by checked routes.
  // The address is tested as it was sent, so no other way to write a folder (%70rivate, //private, x/../private) gets through.
  const photos = express.static(config.uploadDir, { index: false, maxAge: '30d', dotfiles: 'deny' });
  app.use('/uploads', (req, res, next) => (/^\/[\w-]+\.\w+$/.test(req.path) ? photos(req, res, next) : next(new AppError(404, 'Not found'))));
  app.use('/public', express.static(path.join(root, 'server/public')));
  app.use('/leaflet', express.static(path.join(path.dirname(createRequire(import.meta.url).resolve('leaflet/package.json')), 'dist'), { maxAge: '30d' }));
  const spa = (at: string, dir: string) => {
    const index = path.join(dir, 'index.html');
    app.use(at, express.static(dir, { maxAge: '1h' }), (req, res, next) => (req.method === 'GET' && existsSync(index) && !path.extname(req.path) ? res.setHeader('Cache-Control', 'no-cache').sendFile(index) : next()));
  };
  for (const id of ['customer', 'restaurant', 'rider']) spa(`/app/${id}`, path.join(root, `apps/${id}/dist`));
  spa('/admin', path.join(root, 'apps/admin/dist'));
  app.use(updates);
  app.use(site);

  app.use((_req, _res, next) => next(new AppError(404, 'Page not found')));
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const known = err instanceof AppError;
    const status = known ? err.status : err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(req.method, req.path, err);
    const body = { error: known ? err.message : status === 500 ? 'Something went wrong. Please try again.' : 'The request could not be read', code: known ? err.code : undefined };
    if (!req.path.startsWith('/api') && req.accepts('html')) return void res.status(status).type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Burpsly</title><body style="font-family:system-ui;text-align:center;padding:20vh 24px;color:#111A21"><h2>${body.error.replace(/</g, '&lt;')}</h2>`);
    res.status(status).json(body);
  });

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: (o, cb) => cb(null, allowed(o)) }, maxHttpBufferSize: 10_000 });
  io.use(async (socket, next) => {
    try {
      const who = await readToken(socket.handshake.auth?.token);
      if (who?.user) await socket.join(`user:${who.user.id}`);
      else if (who?.admin) await socket.join(['admin', `admin:${who.admin.id}`, `session:${sha(socket.handshake.auth.token)}`]);
      else return next(new Error('SIGN_IN'));
      next();
    } catch { next(new Error('Please try again')); }
  });
  setIo(io);
  return { app, server, io };
}
export const ready = () => one('select count(*)::int n from users');
