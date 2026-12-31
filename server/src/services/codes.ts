import { config } from '../config.ts';
import { many, one, pool, transaction } from '../db/pool.ts';
import { AppError, bad, digits, safeEqual, sha } from '../lib.ts';

type Role = 'customer' | 'owner' | 'rider';
/** What a code is for. A code for the login never deletes an account, and the other way round. */
export type Use = Role | `delete:${Role}`;

export const RESEND_SECONDS = 25;
/** Wrong codes one number may enter in 24 hours. An older restaurant app still gets a login code of 4 digits, so a restaurant may enter fewer. */
const wrongPerDay = (use: Use) => (use === 'owner' ? 20 : 100);
export async function stopGuessing(phone: string, use: Use) {
  if (config.demo) return; // the codes of the trial server are public
  const { wrong } = await one(`select coalesce(sum(least(attempts, 5) - used::int), 0)::int wrong from otps where phone = $1 and role = $2 and created_at > now() - interval '24 hours'`, [phone, use]);
  if (wrong > wrongPerDay(use)) throw new AppError(429, 'Too many wrong codes today. Please try again tomorrow or contact support.');
}

/** Makes a new code and sends it. */
export async function askCode(phone: string, use: Use, size: number, send: (code: string) => Promise<void>) {
  const code = config.demo ? '123456'.slice(0, size) : digits(size);
  // The code is saved before it is sent, one request at a time per number. Otherwise requests that arrive together would all be sent.
  const { id } = await transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`otp:${use}:${phone}`]);
    const recent = await many(`select extract(epoch from now() - created_at)::int age from otps where phone = $1 and role = $2 and created_at > now() - interval '1 hour' order by created_at desc`, [phone, use], tx);
    if (recent[0]?.age < RESEND_SECONDS) throw new AppError(429, 'Please wait before asking for a new OTP');
    if (recent.length >= 6) throw new AppError(429, 'Too many OTP requests. Please try again after one hour.');
    return one(`insert into otps (phone, role, code_hash, expires_at) values ($1,$2,$3, now() + interval '5 minutes') returning id`, [phone, use, sha(`${phone}:${use}:${code}`)], tx);
  });
  try { await send(code); } catch (e) {
    await pool.query('delete from otps where id = $1', [id]); // nothing was sent, so the next try may follow at once
    throw e;
  }
}

/** Accepts the newest code once, or says what is wrong with it. */
export async function checkCode(phone: string, use: Use, code: string) {
  // Counting and checking happen in one statement, so parallel guesses are all counted.
  const o = await one(`update otps set attempts = attempts + 1 where id = (select id from otps where phone = $1 and role = $2 order by created_at desc limit 1) and not used and expires_at > now() returning *`, [phone, use]);
  if (!o) throw bad('This OTP has expired. Please ask for a new one.');
  if (o.attempts > 5) throw new AppError(429, 'Too many wrong attempts. Please ask for a new OTP.');
  await stopGuessing(phone, use);
  if (!safeEqual(o.code_hash, sha(`${phone}:${use}:${code}`))) throw bad('Wrong OTP. Please check and try again.', 'WRONG_CODE');
  if (!(await one('update otps set used = true where id = $1 and not used returning id', [o.id]))) throw bad('This OTP was already used');
}
