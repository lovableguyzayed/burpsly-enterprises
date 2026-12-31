import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.ts';
import { many, one, pool, transaction, type Db, type Tx } from '../db/pool.ts';
import { AppError, bad, inr } from '../lib.ts';
import { dropUser } from '../live.ts';
import { forgetName, logActivity, notifyAdmin } from './messages.ts';
import { createPayout, LIVE_PART, MAX_PAYOUT, riderWallet } from './orders.ts';

// Deleting an account. Bills, payouts and tax data have to stay. So the row in "users" stays as well, but empty: nothing says any more whose it was.

/** A deleted account: no number and no Google account, so nobody can sign in to it. u is the table users. */
export const DELETED = '(u.blocked and u.phone is null and u.google_id is null)';
/** Shown wherever an old order or payout names the person, and in place of the reason that the person gave for a cancelled order. */
const NAME = 'Deleted account', CANCELLED = 'Cancelled by the customer';

/** What each restaurant of an owner, or a rider, still has to get. */
const balances = async (u: any, db: Db): Promise<{ id: number | null; n: number }[]> => (u.role === 'rider' ? [{ id: null, n: (await riderWallet(u.id, db)).balance }]
  : many('select r.id, coalesce(sum(l.amount),0)::float n from restaurants r left join ledger l on l.restaurant_id = r.id where r.owner_id = $1 group by r.id order by r.id', [u.id], db));
/** The same account that the daily settlement uses. */
const bankOf = (u: any, db: Db) => one('select id, type, right(account_no,4) last4, upi_id from bank_accounts where user_id = $1 and not deleted order by is_default desc, id limit 1', [u.id], db);

/** The first thing that has to be finished before the account can go, or null. */
async function whatIsOpen(u: any, db: Db): Promise<any> {
  // Everybody who tries a trial server shares its sample accounts, and the codes are public.
  if (config.demo && /^98765/.test(u.phone ?? '')) return { kind: 'sample' };
  if (u.role === 'customer') {
    const o = await one(`select id, customer_no no, status from orders where user_id = $1 and status not in ('delivered','cancelled') order by status = 'payment_pending', id limit 1`, [u.id], db);
    return o ? { kind: o.status === 'payment_pending' ? 'unpaid' : 'order', id: o.id, no: o.no } : null;
  }
  if (u.role === 'owner') {
    const p = await one(`select p.id, p.no, p.restaurant_id outlet, o.status from order_parts p join restaurants r on r.id = p.restaurant_id join orders o on o.id = p.order_id
      where r.owner_id = $1 and p.status = any($2) and o.status not in ('delivered','cancelled') order by o.status = 'payment_pending', p.id limit 1`, [u.id, LIVE_PART], db);
    if (p) return p.status === 'payment_pending' ? { kind: 'paying' } : { kind: 'order', id: p.id, no: p.no, outlet: p.outlet };
  } else {
    const o = await one(`select id, no from orders where rider_id = $1 and status not in ('delivered','cancelled') limit 1`, [u.id], db);
    if (o) return { kind: 'order', id: o.id, no: o.no };
    const { cash } = await riderWallet(u.id, db);
    if (cash > 0) return { kind: 'cash', amount: cash };
  }
  const rest = await balances(u, db), sum = (list: { n: number }[]) => list.reduce((n, x) => n + x.n, 0), plus = sum(rest.filter((x) => x.n > 0));
  if (plus) return { kind: 'balance', amount: plus, bank: (await bankOf(u, db)) ?? null };
  const { n } = await one(`select coalesce(sum(amount),0)::float n from payouts where status = 'pending' and (rider_id = $1 or restaurant_id in (select id from restaurants where owner_id = $1))`, [u.id], db);
  if (n) return { kind: 'pending', amount: n };
  return sum(rest) < 0 ? { kind: 'minus', amount: -sum(rest) } : null;
}

/** What the page shows before anything happens. */
export async function closingState(u: any) {
  const lost = await one('select (select coalesce(sum(points),0)::int from points_ledger where user_id = $1) points, (select count(*)::int from coupons c where user_id = $1 and active and (ends_at is null or ends_at > now()) and not exists (select 1 from coupon_uses x where x.coupon_id = c.id)) coupons, (select count(*)::int from restaurants where owner_id = $1) restaurants', [u.id]);
  return { phone: u.phone, ...lost, block: await whatIsOpen(u, pool) };
}
export async function mustBeFree(u: any, db: Db = pool) {
  const open = await whatIsOpen(u, db);
  if (open) throw new AppError(409, open.kind === 'sample' ? 'Everybody uses this sample account, so it cannot be deleted.' : 'Something is still open, so the account cannot be deleted yet.', 'BLOCKED');
}

/** Whatever could still change this account waits here: an order being placed, an order given to this rider, a payout. */
async function lock(tx: Tx, id: number) {
  await tx.query('select 1 from riders where user_id = $1 for update', [id]);
  await tx.query('select 1 from restaurants where owner_id = $1 order by id for no key update', [id]);
  const u = await one(`select u.*, ${DELETED} deleted from users u where id = $1 for no key update`, [id], tx);
  if (u.deleted) throw new AppError(401, 'Please sign in again', 'SIGN_IN');
  return u;
}

/** Sends the whole balance to the bank, also less than the smallest withdrawal. Otherwise a few rupees would keep the account open for ever. */
export const payOutAll = (id: number) => transaction(async (tx) => {
  const u = await lock(tx, id), open = await whatIsOpen(u, tx);
  if (open?.kind !== 'balance') return; // a second tap: the money is on its way already
  if (!open.bank) throw bad('Please add a bank account first');
  for (const b of await balances(u, tx)) for (let left = b.n; left > 0; left -= MAX_PAYOUT)
    await createPayout(tx, b.id ? { restaurant_id: b.id } : { rider_id: u.id }, open.bank.id, Math.min(left, MAX_PAYOUT), 'withdrawal');
  const who = u.role === 'rider' ? `Rider ${u.name}` : (await one('select string_agg(name, $2 order by id) names from restaurants where owner_id = $1', [u.id, ', '], tx)).names;
  await notifyAdmin(tx, 'Withdrawal request', `${who}: ${inr(open.amount)}. The account is being closed.`, { page: 'payments' });
});

/** Removes the person and keeps the business records without a name. */
export async function deleteAccount(id: number) {
  const { photo, papers } = await transaction(async (tx) => {
    const u = await lock(tx, id);
    await mustBeFree(u, tx);
    const run = (sql: string, ...more: unknown[]) => tx.query(sql, [u.id, ...more]);

    // Only this person used these.
    for (const table of ['sessions', 'login_codes', 'addresses', 'payment_methods', 'recent_searches', 'points_ledger', 'favorites', 'cart_items', 'carts', 'notifications']) await run(`delete from ${table} where user_id = $1`);
    await run('delete from coupons c where user_id = $1 and not exists (select 1 from orders o where o.coupon_id = c.id)');
    if (u.phone) await tx.query('delete from otps where phone = $1 and role = any($2)', [u.phone, [u.role, `delete:${u.role}`]]);
    const tickets = (await run('delete from tickets where user_id = $1 or (user_id is null and phone = $2 and role = $3) returning id', u.phone, u.role)).rows.map((t) => String(t.id));
    await tx.query(`delete from notifications where user_id is null and link->>'page' = 'support' and link->>'id' = any($1)`, [tickets]);

    // The bills stay, with the town but without the house, and without what the person wrote.
    await run(`update orders set instructions = '', address = address || '{"id":null,"label":"","line":"Address removed"}' || jsonb_build_object('lat', round((address->>'lat')::numeric, 1), 'lng', round((address->>'lng')::numeric, 1)) where user_id = $1`);
    await run(`update order_items i set note = '' from order_parts p, orders o where p.id = i.part_id and o.id = p.order_id and o.user_id = $1 and i.note <> ''`);
    await run(`update ratings set comment = '' where user_id = $1`);
    await run(`update refunds f set reason = $2 from orders o where o.id = f.order_id and o.user_id = $1 and o.cancelled_by = 'customer' and f.reason = o.cancel_reason`, CANCELLED);
    await run(`update orders set cancel_reason = $2 where user_id = $1 and cancelled_by = 'customer'`, CANCELLED);

    // What a rider or a restaurant wrote in the chat of an order, and the notification that repeats it to the other one.
    await run(`delete from messages m using order_parts p, orders o, restaurants r where p.id = m.part_id and o.id = p.order_id and r.id = p.restaurant_id
      and ((m.sender = 'owner' and r.owner_id = $1) or (m.sender = 'rider' and o.rider_id = $1 and m.created_at >= o.rider_assigned_at))`);
    await run(`delete from notifications n using order_parts p, orders o, restaurants r where n.link->>'screen' = 'chat' and n.link->>'id' = p.id::text and o.id = p.order_id and r.id = p.restaurant_id
      and ((o.rider_id = $1 and n.user_id = r.owner_id) or (r.owner_id = $1 and n.user_id = o.rider_id))`);
    // Another rider took over the order later: the old messages say only the name.
    if (u.role === 'rider') await run(`update messages set sender_name = '' where part_id is not null and sender = 'rider' and sender_name = $2 and id not in (select m.id from messages m join order_parts p on p.id = m.part_id join orders o on o.id = p.order_id where m.sender = 'rider' and o.rider_id <> $1 and m.created_at >= o.rider_assigned_at)`, u.name);
    await forgetName(tx, u);

    // A rider: papers, vehicle and place. An order offered at this moment goes to the next rider within a second.
    await run(`update rider_offers set status = 'expired' where rider_id = $1 and status = 'offered'`);
    await run(`update riders set plate = '', city = '', online = false, verified = false, lat = null, lng = null, located_at = null where user_id = $1`);
    const papers = (await run('delete from rider_documents where user_id = $1 returning file')).rows.map((d) => d.file as string);
    // An owner: nobody can order there any more. Name, address and tax numbers of the restaurant stay for the bills.
    const shops = (await run(`update restaurants set is_open = false, approved = false, phone = '' where owner_id = $1 returning name`)).rows.map((r) => `"${r.name}"`).join(', ');
    await run('delete from bank_accounts b where user_id = $1 and not exists (select 1 from payouts p where p.bank_account_id = b.id)');
    await run(`update bank_accounts set holder = '', account_no = '', ifsc = '', upi_id = '', is_default = false, deleted = true where user_id = $1`);

    await run('update users set name = $2, phone = null, email = null, google_id = null, photo = null, referral_code = null, blocked = true where id = $1', NAME);
    await logActivity(tx, u.role === 'owner' ? 'restaurant' : u.role === 'rider' ? 'rider' : 'user', `A ${u.role === 'owner' ? 'restaurant owner' : u.role} deleted the account`);
    if (shops) await notifyAdmin(tx, 'Restaurant left Burpsly', `${shops}: the owner deleted the account.`, { page: 'restaurants' });
    tx.after(() => dropUser(u.id));
    return { photo: u.photo as string | null, papers };
  });
  // The files go last: when the database says no, nothing is lost. A file that cannot be removed must not make the answer an error.
  await removeFiles(id, photo, papers).catch((e) => console.error('Files of a deleted account:', id, e.message));
}

/** The name of every file that somebody uploads starts with this. So the ones that were replaced later can be found as well. */
export const fileOf = (userId: number) => `u${userId}-`;
async function removeFiles(id: number, photo: string | null, papers: string[]) {
  // Older files have only the 22 random letters. One of them may start like this by chance, but then it is shorter.
  const mine = new RegExp(`^${fileOf(id)}[\\w-]{22}\\.\\w+$`), own = async (folder: string) => (await readdir(path.join(config.uploadDir, folder)).catch(() => [] as string[])).filter((f) => mine.test(f));
  for (const f of new Set([...papers, ...await own('private')])) await rm(path.join(config.uploadDir, 'private', path.basename(f)), { force: true });
  // What a restaurant, a dish or an old order still shows has to stay. Any photo on the server can be chosen as profile photo, also the one of a restaurant.
  const files = [...(photo?.startsWith('/uploads/') ? [photo] : []), ...(await own('')).map((f) => `/uploads/${f}`)];
  const used = new Set((await many(`select photo from users where photo = any($1) union select unnest(array[logo, cover]) from restaurants where array[logo, cover] && $1::text[] union select unnest(photos) from items where photos && $1::text[]
    union select photo from categories where photo = any($1) union select photo from order_items where photo = any($1)`, [files])).map((r) => r.photo as string));
  for (const f of new Set(files)) if (!used.has(f)) await rm(path.join(config.uploadDir, path.basename(f)), { force: true });
}
