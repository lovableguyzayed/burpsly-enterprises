// Builds the over-the-air updates: the newest screens and code for phones that already have the app.
// Usage: EXPO_PUBLIC_API_URL=https://your-server node scripts/build-updates.mjs [customer] [restaurant] [rider]
// The server offers the result at /updates/<app>/manifest (server/src/routes/updates.ts).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// The address goes into the code, so an update without it would disconnect every phone.
const api = (process.env.EXPO_PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const wanted = process.argv.slice(2);
const apps = ['customer', 'restaurant', 'rider'].filter((a) => !wanted.length || wanted.includes(a));
if (!api) { console.log('\nNo server address (EXPO_PUBLIC_API_URL): app updates are not built.'); process.exit(0); }

const hash = (kind, data, form) => createHash(kind).update(data).digest(form);
/** Time of the last change to the app code. Phones only take an update that is newer than what they have. */
function changedAt() {
  try {
    const at = execFileSync('git', ['log', '-1', '--format=%cI', '--', 'apps', 'packages', 'package-lock.json'], { cwd: root, encoding: 'utf8' }).trim();
    if (at) return new Date(at).toISOString();
  } catch { /* no git here: use the time of this build */ }
  return new Date().toISOString();
}
const createdAt = changedAt();
const shell = process.platform === 'win32';

for (const app of apps) {
  console.log(`\n== ${app} update ==`);
  const cwd = `${root}apps/${app}`, out = `${cwd}/dist-android`, env = { ...process.env, EXPO_PUBLIC_API_URL: api, WEB_BASE_URL: '', CI: '1' };
  rmSync(out, { recursive: true, force: true });
  execFileSync('npx', ['expo', 'export', '--platform', 'android', '--output-dir', 'dist-android'], { cwd, env, shell, stdio: 'inherit' });
  const expoClient = JSON.parse(execFileSync('npx', ['expo', 'config', '--type', 'public', '--json'], { cwd, env, shell, encoding: 'utf8' }));
  const { bundle, assets } = JSON.parse(readFileSync(`${out}/metadata.json`, 'utf8')).fileMetadata.android;
  const file = (path, ext, contentType) => {
    const data = readFileSync(`${out}/${path}`);
    return { hash: hash('sha256', data, 'base64url'), key: hash('md5', data, 'hex'), contentType, fileExtension: `.${ext}`, url: `files/${path.replaceAll('\\', '/')}` };
  };
  const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ttf: 'font/ttf' };
  const body = { runtimeVersion: expoClient.runtimeVersion, launchAsset: file(bundle, 'bundle', 'application/javascript'), assets: assets.map((a) => file(a.path, a.ext, types[a.ext] ?? 'application/octet-stream')) };
  const h = hash('sha256', createdAt + JSON.stringify(body), 'hex');
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  writeFileSync(`${out}/update.json`, JSON.stringify({ id, createdAt, ...body, metadata: {}, extra: { expoClient } }));
  console.log(`${id}  ${createdAt}  ${assets.length} files`);
}
