import { createStore } from './store';
import { hindi } from './hi';

export const language = createStore<'en' | 'hi'>('en');
/** English text is the key. Text that is not in the list (names, menu items) is shown as it is. */
export function t(text: string, values?: Record<string, string | number>): string {
  let s = language.get() === 'hi' ? hindi(text) : text;
  if (values) for (const [k, v] of Object.entries(values)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
const EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HI = ['जन॰', 'फ़र॰', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल॰', 'अग॰', 'सित॰', 'अक्टू॰', 'नव॰', 'दिस॰'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** All times are shown in India time, whatever the phone is set to. */
const india = (d: string | number | Date) => new Date(new Date(d).getTime() + 330 * 60_000);
const two = (n: number) => String(n).padStart(2, '0');
export const time = (d: any) => { const x = india(d), h = x.getUTCHours(); return `${h % 12 || 12}:${two(x.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`; };
export const month = (n: number) => (language.get() === 'hi' ? HI : EN)[n];
export const day = (d: any, year = false) => { const x = india(d); return `${x.getUTCDate()} ${month(x.getUTCMonth())}${year ? ` ${x.getUTCFullYear()}` : ''}`; };
export const dateTime = (d: any, year = true) => `${day(d, year)}, ${time(d)}`;
export const weekday = (n: number) => t(DAYS[n]);
/** For calendar dates without a time, written YYYY-MM-DD. */
export const plainDay = (s: string, year = false) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return `${d} ${month(m - 1)}${year ? `, ${y}` : ''}`; };
export const plainWeekday = (s: string) => weekday(new Date(s.slice(0, 10) + 'T00:00:00Z').getUTCDay());

/** Rupees from paise: ₹1,24,500 or ₹99.50 */
export function rs(paise: number, decimals = false) {
  const n = Math.abs(paise), whole = String(Math.floor(n / 100));
  const grouped = whole.length > 3 ? whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + whole.slice(-3) : whole;
  return `${paise < 0 ? '-' : ''}₹${grouped}${n % 100 || decimals ? '.' + two(n % 100) : ''}`;
}
/** Whole rupees, for charts and narrow places. */
export const rsWhole = (paise: number) => rs(Math.round(paise / 100) * 100);
export const phoneText = (p?: string | null) => (p ? `${p.slice(0, 5)} ${p.slice(5)}` : '');
/** What people typed is never translated, except for the words that stand in its place after they deleted the account. */
export const typed = (s: string) => (['Deleted account', 'Address removed'].includes(s) ? t(s) : s);
export const items = (n: number) => t(n === 1 ? '{n} Item' : '{n} Items', { n });
export const mins = (e: { min: number; max: number }) => t('{a}–{b} mins', { a: e.min, b: e.max });
