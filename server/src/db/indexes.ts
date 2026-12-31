import { readFileSync } from 'node:fs';
import { many, pool } from './pool.ts';

/** Creates the indexes that are missing. It never changes data, so it is safe on a live database, and it runs at every start of the server. */
export async function createIndexes() {
  const have = new Set((await many(`select indexname from pg_indexes where schemaname = 'public'`)).map((r) => r.indexname));
  // One at a time: each one locks its table only for a moment.
  for (const sql of readFileSync(new URL('./indexes.sql', import.meta.url), 'utf8').split(';')) {
    const name = sql.match(/create index if not exists (\w+)/)?.[1];
    if (name && !have.has(name)) await pool.query(sql);
  }
}
