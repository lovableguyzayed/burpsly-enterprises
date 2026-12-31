// Deletes ALL data in the configured database and creates empty tables.
import { readFileSync } from 'node:fs';
import { createIndexes } from './indexes.ts';
import { pool } from './pool.ts';
import { config } from '../config.ts';

export async function createTables() {
  await pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  await createIndexes();
}
export async function createSchema() {
  await pool.query('drop schema public cascade; create schema public;');
  await createTables();
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (config.production && !process.argv.includes('--yes-delete-everything')) {
    console.error('Refusing to erase a production database. Add --yes-delete-everything if you are sure.');
    process.exit(1);
  }
  await createSchema();
  console.log('Database is empty and ready.');
  await pool.end();
}
