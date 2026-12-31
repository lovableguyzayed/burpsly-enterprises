import pg from 'pg';
import { config } from '../config.ts';

// All day boundaries (today, this week, 8 PM settlement) are in India time, set on every connection below.
// bigint and numeric columns fit safely in a JS number here.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(1016, (v) => (v === '{}' ? [] : v.slice(1, -1).split(',').map(Number)));
pg.types.setTypeParser(1082, (v) => v); // dates stay "YYYY-MM-DD"

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 15, options: '-c timezone=Asia/Kolkata' });
// The database may close waiting connections (restart, sleep of a hosted database). Without this line that ends the whole server.
// The pool drops the broken connection by itself and opens a new one for the next query.
pool.on('error', (e) => console.error('Database connection lost:', e.message));
export type Db = { query: (text: string, values?: any[]) => Promise<pg.QueryResult<any>> };

export const many = async (text: string, values: any[] = [], db: Db = pool): Promise<any[]> => (await db.query(text, values)).rows;
export const one = async (text: string, values: any[] = [], db: Db = pool): Promise<any> => (await db.query(text, values)).rows[0];

/** Runs fn in a transaction. Work queued with tx.after runs only when the commit succeeds. */
export type Tx = Db & { after: (fn: () => void) => void };
export async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  const later: (() => void)[] = [];
  let broken: Error | undefined;
  // A connection that breaks between two queries reports it here. The next query then fails, and the caller gets that error.
  const lost = (e: Error) => { broken = e; };
  client.on('error', lost);
  try {
    await client.query('begin');
    const tx: Tx = { query: (t, v) => client.query(t, v), after: (f) => { later.push(f); } };
    const result = await fn(tx);
    await client.query('commit');
    for (const f of later) f();
    return result;
  } catch (err) {
    // The first error is the one that matters, also when the connection is gone and nothing can be rolled back.
    await client.query('rollback').catch((e) => { broken = e; });
    throw err;
  } finally {
    client.off('error', lost);
    client.release(broken);
  }
}
