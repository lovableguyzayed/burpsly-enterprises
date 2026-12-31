import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { ZodType } from 'zod';

export class AppError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}
export const bad = (message: string, code?: string) => new AppError(400, message, code);
export const notFound = (what = 'Not found') => new AppError(404, what);
export const forbidden = () => new AppError(403, 'You do not have permission for this');

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const custom = issue.code === 'custom' || !/^(Invalid|Too|Unrecognized)/.test(issue.message);
  throw bad(custom ? issue.message : `Please check: ${issue.path.join(' ') || 'form'}`);
}

/** Whole number above zero from an address, or null. */
export const whole = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
/** One entry of a fixed list. A word that every object knows, such as "constructor", is not in the list. */
export const choose = <T>(list: Record<string, T>, key: unknown): T | undefined => (Object.hasOwn(list, String(key)) ? list[String(key)] : undefined);
/** A real calendar day as YYYY-MM-DD, or null. */
export const realDay = (v: unknown) => { const s = String(v ?? ''), d = new Date(`${s}T00:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) ? s : null; };

export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const digits = (n: number) => Array.from({ length: n }, () => crypto.randomInt(10)).join('');
export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const scrypt = promisify(crypto.scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const got = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

/** Rupee text in Indian grouping, from paise. */
export const inr = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

type Point = { lat: number; lng: number };
/** Straight-line distance in km. */
export function airKm(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** Estimated road distance: air distance plus 30%, one decimal. */
export const roadKm = (a: Point, b: Point) => Math.round(airKm(a, b) * 13) / 10;

/** In-memory counter for wrong codes. Throws when the limit is passed. */
const tries = new Map<string, { n: number; until: number }>();
export function countTry(key: string, max = 5, windowMs = 5 * 60_000, message = 'Too many wrong attempts. Please wait 5 minutes.') {
  const now = Date.now();
  if (tries.size > 10_000) for (const [k, v] of tries) if (v.until < now) tries.delete(k);
  const t = tries.get(key);
  if (!t || t.until < now) { tries.set(key, { n: 1, until: now + windowMs }); return; }
  if (++t.n > max) throw new AppError(429, message);
}
export const clearTries = (key: string) => { tries.delete(key); };
/** Takes one try back that turned out to be fine. */
export const untry = (key: string) => { const t = tries.get(key); if (t?.n) t.n--; };
