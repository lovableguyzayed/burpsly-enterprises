// Prepares a trial server (DEMO_MODE=true) before it starts: creates tables and sample data once, never erases existing data.
// Free hosting forgets files after a pause, so the sample pictures are copied again on every start.
import { config } from '../config.ts';
import { one, pool } from './pool.ts';
import { createTables } from './reset.ts';
import { copySamplePictures, seedAdmin, seedSample } from './seed.ts';

try {
  if (!config.demo) throw new Error('This command is only for a trial server. Set DEMO_MODE=true.');
  const { ADMIN_EMAIL = 'admin@example.com', ADMIN_PASSWORD = '' } = process.env;
  if (ADMIN_PASSWORD.length < 12) throw new Error('Set ADMIN_PASSWORD (12 or more characters)');
  const { tables } = await one(`select count(*)::int tables from pg_tables where schemaname = 'public'`);
  if (!tables) await createTables();
  if (!(await one('select 1 from users limit 1'))) { await seedSample(); console.log('Sample data created.'); }
  await seedAdmin(ADMIN_EMAIL, ADMIN_PASSWORD);
  copySamplePictures();
} catch (e: any) { console.error(e.message); process.exitCode = 1; }
await pool.end();
