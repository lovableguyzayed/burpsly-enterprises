import type { NextFunction, Request, Response } from 'express';
import { one, pool } from './db/pool.ts';
import { AppError, forbidden, notFound, sha, token } from './lib.ts';

export type Role = 'customer' | 'owner' | 'rider';
export type AdminRole = 'super_admin' | 'ops' | 'finance' | 'support';
declare global {
  namespace Express { interface Request { user?: any; admin?: any; outlet?: any } }
}

export async function createSession(who: { userId?: number; adminId?: number }, days: number) {
  const t = token();
  await pool.query(`insert into sessions (token_hash, user_id, admin_id, expires_at) values ($1,$2,$3, now() + $4 * interval '1 day')`, [sha(t), who.userId ?? null, who.adminId ?? null, days]);
  return t;
}

export async function readToken(t: string | undefined): Promise<{ user?: any; admin?: any } | null> {
  if (!t) return null;
  const s = await one('select user_id, admin_id from sessions where token_hash = $1 and expires_at > now()', [sha(t)]);
  if (!s) return null;
  if (s.user_id) {
    const user = await one('select * from users where id = $1', [s.user_id]);
    return user && !user.blocked ? { user } : null;
  }
  const admin = await one('select id, name, email, username, role from admins where id = $1 and active', [s.admin_id]);
  return admin ? { admin } : null;
}
export const bearer = (req: Request) => req.headers.authorization?.replace(/^Bearer /, '');

const signIn = () => new AppError(401, 'Please sign in again', 'SIGN_IN');

/** Allows only signed-in people with one of the given roles. */
export const need = (...roles: Role[]) => async (req: Request, _res: Response, next: NextFunction) => {
  const who = await readToken(bearer(req));
  if (!who?.user) throw signIn();
  if (roles.length && !roles.includes(who.user.role)) throw forbidden();
  req.user = who.user;
  next();
};
/** Reads the customer when a token is sent, but lets guests through. */
export const optional = async (req: Request, _res: Response, next: NextFunction) => {
  const who = await readToken(bearer(req));
  if (who?.user?.role === 'customer') req.user = who.user;
  next();
};

/** What each admin role may read and change. Super Admin may do everything. */
export const permissions: Record<Exclude<AdminRole, 'super_admin'>, { read: string[]; write: string[] }> = {
  ops: { read: ['dashboard', 'orders', 'riders', 'restaurants', 'customers', 'menu', 'offers', 'notifications', 'support', 'reports'], write: ['orders', 'riders', 'restaurants', 'menu', 'offers', 'notifications'] },
  finance: { read: ['dashboard', 'orders', 'riders', 'restaurants', 'payments', 'wallet', 'notifications', 'reports'], write: ['payments', 'wallet'] },
  support: { read: ['dashboard', 'orders', 'riders', 'restaurants', 'customers', 'notifications', 'support'], write: ['support', 'customers'] },
};
export const can = (role: AdminRole, area: string, write: boolean) => role === 'super_admin' || (permissions[role]?.[write ? 'write' : 'read'] ?? []).includes(area);

export const needAdmin = (area: string | null) => async (req: Request, _res: Response, next: NextFunction) => {
  const who = await readToken(bearer(req));
  if (!who?.admin) throw signIn();
  if (area && !can(who.admin.role, area, req.method !== 'GET')) throw forbidden();
  req.admin = who.admin;
  next();
};

/** Loads the restaurant in the address and checks that it belongs to the signed-in owner. */
export const ownOutlet = async (req: Request, _res: Response, next: NextFunction) => {
  const id = Number(req.params.rid);
  const r = Number.isSafeInteger(id) && (await one('select r.*, restaurant_open(r) open_now from restaurants r where id = $1 and owner_id = $2', [id, req.user.id]));
  if (!r) throw notFound('Restaurant not found');
  req.outlet = r;
  next();
};
