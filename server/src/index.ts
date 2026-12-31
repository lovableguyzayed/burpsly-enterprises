import { createApp } from './app.ts';
import { config } from './config.ts';
import { createIndexes } from './db/indexes.ts';
import { pool } from './db/pool.ts';
import { settle, tick } from './services/orders.ts';
import { closeUnpaid, pendingRefunds, sendRefund } from './services/payments.ts';

try { await pool.query('select 1 from orders limit 1'); } catch (e: any) {
  console.error(e.code === '42P01' ? 'The database is empty. Run: npm run db:reset' : `The database is not reachable: ${e.message}`);
  process.exit(1);
}
await createIndexes().catch((e) => console.error('An index could not be created, some pages may be slow:', e.message));
// A refund that was being sent when the server stopped may or may not have reached Razorpay. A person has to look.
await pool.query(`update refunds set status = 'failed', error = 'The server stopped while sending. Check Razorpay before trying again.' where status = 'pending' and error = 'sending'`);

const { server, io } = createApp();
const every = (ms: number, fn: () => Promise<unknown>) => setInterval(() => { fn().catch((e) => console.error('Background work:', e.message)); }, ms);
const timers = [
  every(1000, tick),
  every(15_000, closeUnpaid),
  every(60_000, () => settle()),
  every(60_000, async () => { for (const r of await pendingRefunds()) await sendRefund(r.id).catch((e) => console.error('Refund', r.id, e.message)); }),
  every(3600_000, () => pool.query(`with a as (delete from sessions where expires_at < now()), b as (delete from login_codes where expires_at < now()) delete from otps where created_at < now() - interval '1 day'`)),
];
server.listen(config.port, () => console.log(`Burpsly server: ${config.publicUrl} (port ${config.port})`));

for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => {
  timers.forEach(clearInterval);
  io.close();
  server.close(() => { pool.end().finally(() => process.exit(0)); });
  (setTimeout(() => process.exit(0), 5000) as unknown as NodeJS.Timeout).unref();
});
