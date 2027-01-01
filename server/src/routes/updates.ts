import express, { Router } from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Over-the-air updates for the Android apps (Expo Updates protocol 1). Files come from scripts/build-updates.mjs. */
export const updates = Router();
const root = fileURLToPath(new URL('../../..', import.meta.url));
const code = (id = '') => id.toLowerCase().slice(0, 18); // this part of the id stands for the code of the app

for (const app of ['customer', 'restaurant', 'rider']) {
  const dir = path.join(root, 'apps', app, 'dist-android');
  updates.get(`/updates/${app}/manifest`, async (req, res) => {
    res.set({ 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' });
    const text = await readFile(path.join(dir, 'update.json'), 'utf8').catch(() => null);
    const update = text ? JSON.parse(text) : null;
    // Nothing built, made for an app with other built-in parts, or the phone runs this code already: 204 means "no update".
    if (!update || req.get('expo-platform') !== 'android' || req.get('expo-runtime-version') !== update.runtimeVersion || code(req.get('expo-current-update-id')) === code(update.id)) return void res.status(204).end();
    res.type('application/expo+json').send(text);
  });
  updates.use(`/updates/${app}/files/_expo`, express.static(path.join(dir, '_expo'), { immutable: true, maxAge: '1y' }));
  updates.use(`/updates/${app}/files/assets`, express.static(path.join(dir, 'assets'), { immutable: true, maxAge: '1y' }));
}
