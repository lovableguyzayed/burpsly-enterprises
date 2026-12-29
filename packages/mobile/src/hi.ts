import customer from './hi/customer';
import partner from './hi/partner';
import shared from './hi/shared';

/** English text -> Hindi text. */
export const hi: Record<string, string> = {};
for (const line of [customer, partner, shared].join('\n').split('\n')) {
  const at = line.indexOf(' | ');
  if (at > 0) hi[line.slice(0, at).replaceAll('\\n', '\n')] = line.slice(at + 3).replaceAll('\\n', '\n');
}
/** Answers of the server that contain a value, for example "{name} is closed now". */
const patterns = shared.split('\n').filter((l) => /\{\w+\}.* \| /.test(l)).map((l) => {
  const [en, text] = l.split(' | '), names = [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  return { test: new RegExp(`^${en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.+)')}$`), text, names };
});
/** Translates a finished sentence that came from the server. */
export function hindi(message: string): string {
  if (hi[message]) return hi[message];
  for (const p of patterns) { const m = message.match(p.test); if (m) return p.names.reduce((s, n, i) => s.replace(`{${n}}`, hi[m[i + 1]] ?? m[i + 1]), p.text); }
  return message;
}
