// Builds the admin panel and the web versions of the three mobile apps.
// Without names it also builds the over-the-air updates, so one deploy brings the sites and the phones up to date.
// Usage: node scripts/build-web.mjs [customer] [restaurant] [rider] [admin]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const wanted = process.argv.slice(2);
for (const app of ['customer', 'restaurant', 'rider', 'admin'].filter((a) => !wanted.length || wanted.includes(a))) {
  const args = app === 'admin' ? ['vite', 'build'] : ['expo', 'export', '--platform', 'web', '--output-dir', 'dist'];
  console.log(`\n== ${app} ==`);
  const run = spawnSync('npx', args, { cwd: `${root}apps/${app}`, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, WEB_BASE_URL: `/app/${app}`, CI: '1' } });
  if (run.status) process.exit(run.status);
}
if (!wanted.length) await import('./build-updates.mjs');
