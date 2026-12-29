import { many, one, type Db, pool } from '../db/pool.ts';

/** Platform rules an admin can change in Settings. Money is in paise. */
export const defaults = {
  commission_pct: 10,
  delivery_fee_share_pct: 100,
  accept_minutes: 6,
  offer_seconds: 15,
  rider_radius_km: 10,
  rider_base: 1600,
  rider_per_km: 500,
  delay_minutes: 15,
  settlement_hour: 20,
  min_withdrawal: 10000,
  points_rating: 10,
  points_complete: 20,
  points_referral: 50,
  reward_points: 100,
  reward_value: 2500,
};
export type Settings = typeof defaults;

let cache: { at: number; value: Settings } | null = null;
export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  const value: any = { ...defaults };
  for (const r of await many('select key, value from settings')) if (r.key in defaults) value[r.key] = Number(r.value);
  cache = { at: Date.now(), value };
  return value;
}
export async function saveSettings(patch: Partial<Settings>) {
  for (const [k, v] of Object.entries(patch))
    await pool.query('insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = $2, updated_at = now()', [k, JSON.stringify(v)]);
  cache = null;
}
export const flag = async (key: string, db: Db = pool) => (await one('select value from settings where key = $1', [key], db))?.value;
