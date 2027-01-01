# Burpsly

Local food delivery. One order can hold food from several restaurants; one rider brings it all.

| Part | Folder | Built with |
|---|---|---|
| Customer, restaurant and rider apps | `apps/customer`, `apps/restaurant`, `apps/rider` | React Native (Expo) |
| Shared app kit: design system, Hindi, login, maps | `packages/mobile` | React Native |
| Admin panel | `apps/admin` | React, Vite |
| Server, database schema, sample data, tests | `server` | Node.js, Express, Socket.IO, PostgreSQL |

More: [ASSUMPTIONS.md](ASSUMPTIONS.md) (decisions and limits), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SCREEN_INVENTORY.md](docs/SCREEN_INVENTORY.md), [docs/COMPLETION.md](docs/COMPLETION.md) (what was tested).

## 1. Set up

Needed: Node.js 22.18 or newer, PostgreSQL 14 or newer.

```bash
npm install
```

```bash
sudo -u postgres psql -c "create user burpsly with password 'burpsly'" -c "create database burpsly owner burpsly" -c "create database burpsly_test owner burpsly"
```

```bash
cp server/.env.example server/.env
```

Open `server/.env` and set `ADMIN_PASSWORD` (12 or more characters). Then create the tables and the **sample data**:

```bash
npm run db:reset && npm run db:seed
```

`db:reset` erases the database. `server/src/db/schema.sql` is the schema, `server/src/db/seed.ts` the sample data.

## 2. Run

```bash
npm run build:web
```

```bash
npm run server
```

| Open | Sign in with (sample data) |
|---|---|
| http://localhost:4000/ | Public website, no sign-in (Hindi: `/?lang=hi`) |
| http://localhost:4000/admin/ | username `admin`, password from `server/.env` |
| http://localhost:4000/app/customer/ | 98765 43210 |
| http://localhost:4000/app/restaurant/ | 98765 00010 (Foodies Restaurant) or 98765 00011 (Spice Hub Restaurant) |
| http://localhost:4000/app/rider/ | 98765 00001 (Bengaluru) or 98765 00002 (Noida) |

Login codes, and the codes that confirm deleting an account, appear in the terminal of the server (`[development SMS]`) until an SMS key is set.

To try a full order: order from Spice Hub as the customer, accept it in the restaurant app (98765 00011), and keep the rider app (98765 00001) online in another window. Use separate browser windows or phones. The customer app shows the delivery code; the rider app shows the pickup code.

## 3. Test

```bash
npm test
```

```bash
npm run typecheck
```

The tests use and erase only the database `burpsly_test`.

## 4. Android apps

Needed: JDK 17 and the Android SDK, with `ANDROID_HOME` set.

```bash
EXPO_PUBLIC_API_URL=https://your-server.example npm run build:apk
```

The files appear in `release/`. Without `EXPO_PUBLIC_API_URL` the app asks for the server address on its first start; for a test at home enter `http://<IP address of your computer>:4000`. Without your own key (see the top of `scripts/build-apk.sh`) the files are signed with a test key: good for installing, not for Google Play.

### Updates over the air

Phones with version 1.0.2 or newer get later changes to screens, texts and app code from your own server, without a new APK:

1. `npm run build:web` on the server also builds the update. It needs the server address in `EXPO_PUBLIC_API_URL` (on render.com the address is found automatically).
2. The app looks for an update when it opens, and at most every 15 minutes when it comes back to the front. It downloads the update, then asks "New version is ready": Restart now or Later. With Later it starts the next time the app is opened.

The last line of Settings in each app shows the running version: "App version of …". If no update arrives, compare it with the last deploy: a server that was not deployed again, or a change that did not touch this app, has nothing newer to offer. If that line is missing, an old APK is installed, and the phone needs the current one from `downloads/` once.

A new APK is still needed for: icon, app name, phone permissions, and any package with Android code. In that case raise `runtimeVersion` in the three `app.config.js` files, so that older apps ignore updates they cannot run. If an update crashes on start, the app returns to its previous version.

## 5. Put it online

1. A server with Node.js 22.18+, PostgreSQL, and Nginx or Caddy with HTTPS in front.
2. In `server/.env`: `NODE_ENV=production`, `DATABASE_URL`, `PUBLIC_URL=https://…`, `TRUST_PROXY=1`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and the SMS keys. In production nobody can log in to the apps without an SMS service.
3. Create the tables and the first admin only (no sample data):

```bash
npm ci && npm run build:web && npm run db:reset -- --yes-delete-everything && npm run db:admin
```

Run this once. `db:reset` erases everything, so never use it again on a live database.

4. Keep the server running, for example with systemd:

```ini
[Service]
WorkingDirectory=/srv/burpsly
ExecStart=/usr/bin/npm run server
Restart=always
User=burpsly
[Install]
WantedBy=multi-user.target
```

5. Nginx must pass WebSockets on:

```nginx
location / {
  proxy_pass http://127.0.0.1:4000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 10m;
}
```

6. Back up the database and the folder `server/uploads` every day. Run one server process only (see ASSUMPTIONS.md).

## 6. Free trial server, without a computer

`render.yaml` creates a trial server with sample data on render.com. Open this address, sign in, and approve:

https://render.com/deploy?repo=https://github.com/lovableguyzayed/burpsly-enterprises/tree/claude/gracious-keller-33dj4h

- The running trial server is https://burpsly-demo.onrender.com, and the supplied APK files have this address built in.
- The login code is fixed: `123456` for customers, restaurants and riders. Only a restaurant app that has not updated itself yet still shows 4 boxes: `1234`. **Anyone who knows the address can log in, so never enter real customer data.**
- After a change: open burpsly-demo on render.com, Manual Deploy, Deploy latest commit. This updates the website, the admin panel and the apps on the phones.
- The admin password is in the Render dashboard: burpsly-demo, Environment, `ADMIN_PASSWORD`.
- The free server sleeps after 15 minutes without use and needs about a minute to wake up. Uploaded photos are lost then. The free database ends after 30 days.
- The real position of the rider's phone is used when an approved restaurant is within 30 km of it. To test in your own town, first set the restaurant's place in the restaurant app (More, Address, Use my location). Otherwise the sample rider stays near the sample restaurants.
- For this test log in as rider 98765 00005: the usual sample rider 98765 00001 is still busy with a sample order.
- Anyone with the fixed codes can see the places you save there, so choose a public place nearby instead of your home.

The address itself opens the public website. Set `CUSTOMER_APP_URL`, `RESTAURANT_APP_URL` and `RIDER_APP_URL` to show Android download buttons on it.

## 7. Outside services

All keys go in `server/.env`. The code is complete, but **none of these was tested with a real account**, because no keys were available.

| Service | Variables | Without it |
|---|---|---|
| SMS: MSG91 or Twilio | `SMS_PROVIDER`, `MSG91_*`, `TWILIO_*` | Codes are printed in the terminal (development only) |
| Razorpay | `RAZORPAY_*` | Only Cash on Delivery works; the app says so |
| Google sign-in | `GOOGLE_*` | The button says it is not set up. How it decides which account to open: "Signing in" in docs/ARCHITECTURE.md |
| WhatsApp code | `WHATSAPP_*` | Same |
| Password reset mail | `RESET_WEBHOOK_URL` | Another Super Admin sets the password |
| Map pictures and routes | `MAP_TILES_URL`, `ROUTING_URL` | OpenStreetMap (light use only), straight dashed route line |
