# Architecture

Status: built. React Native and PostgreSQL were approved.

## What the product does

Customers order food from one or more local restaurants in one order. Each restaurant accepts and prepares its part. One rider collects everything and delivers it. Admins run the platform.

| Role | Signs in with | May do |
|---|---|---|
| Guest | - | Browse and build a cart. Must sign in to check out |
| Customer | Phone + 6-digit OTP, Google | Own profile, cart, orders, ratings, points |
| Restaurant owner | Phone + 6-digit OTP, Google, WhatsApp OTP | Only own outlets: orders, menu, offers, earnings |
| Rider | Phone + 6-digit OTP | Only orders offered or assigned to them, own wallet |
| Admin: Super Admin, Ops, Finance, Support | Email or username + password, Google | Super Admin: everything. Ops: orders, riders, restaurants, menu, offers. Finance: payments, refunds, reports. Support: customers, tickets, read-only orders |

Every check is made on the server for every request.

### Signing in

- **Codes:** every app has 6 boxes and says so (`digits: 6` in `/auth/otp`). Restaurant apps from before this change do not say it and have 4 boxes, so a trial or test server sends them 4 digits until they have updated themselves. A live server never sends a short code: no old app was ever built for one.
- **Google:** an email that somebody only typed into a profile opens no account. An account opens with Google only when that Google account is connected to it (`users.google_id`).
  - Email not in use: a customer gets a new account that is connected from the start. An owner has to be registered by an admin first.
  - Email already in an account with a mobile number: the app asks for a login with that number once. The app sends the proof from Google along with the code, and the server connects the two. It works only from the same app, within 10 minutes, and only if the account has that email. From then on Google alone is enough.
  - Admins open with the email of their Google account, because only a Super Admin can enter these emails.

## Platform

**Choice: React Native for the three mobile apps, React for the admin panel, Node.js for the server.**
**Reason: the ZIP folder names and the analysis document state this stack, and one set of components serves all three apps.**

- `apps/customer`, `apps/restaurant`, `apps/rider` - React Native (Expo, native Android build, no Expo account needed)
- `apps/admin` - React + Vite
- `server` - Node.js, Express, Socket.IO, PostgreSQL
- `packages/mobile` - design system, translations, login, maps and shared pages of the three apps

PostgreSQL is used instead of the document's MongoDB: orders, refunds and earnings need transactions and exact links between records.

## Navigation

```
Customer    Splash -> Sign in -> OTP -> [Home | Search | Orders | Offers | Profile]
            Home -> Restaurant -> Item -> Cart -> Checkout -> Payment -> Order placed -> Track -> Rate -> Thank you
            Orders -> Details -> Track / Invoice / Cancel / Order again
Restaurant  Splash -> Login -> OTP -> [Home | Orders | Menu | Earnings | More]
            Orders -> New detail -> Accepted detail -> Pickup OTP
            Menu -> Add/Edit item -> Select/Create category
            Earnings -> Analysis / Withdraw / Transactions
Rider       Splash -> Login -> OTP -> [Home | Earnings | Orders | Wallet | Profile]
            Offer -> Restaurant -> Pickup (repeat per restaurant) -> Customer -> OTP -> Complete
Admin       Login -> Dashboard + 13 sidebar pages
```

## Order lifecycle

| Customer sees (A10) | Set when |
|---|---|
| Confirmed | Payment verified by the server, or COD accepted |
| Preparing | First restaurant starts preparing |
| On the way | Rider has accepted and is collecting |
| Out for delivery | Rider has collected from every restaurant |
| Delivered | Delivery OTP is correct |

- Restaurant part: `new -> accepted -> preparing -> ready -> picked_up -> delivered`, or `rejected` / `cancelled`.
- Rider search starts when all restaurants have answered and at least one accepted. The nearest online rider gets a 15-second offer; on reject or timeout, the next rider gets it.
- If one restaurant rejects, its part is refunded and the rest continues. If all reject, the order is cancelled and fully refunded.
- Transitions are locked in the database, so two people cannot act on the same step.

## Calculations

All money is stored as whole paise.

```
line          = (item price + selected options) x quantity
item total    = sum of lines
delivery fee  = per restaurant; 0 when that restaurant's part reaches its free-delivery amount
packaging fee = per restaurant
discount      = FLAT, PERCENT with cap, or FREE_DELIVERY; one coupon per order
to pay        = item total + delivery fee + packaging fee - discount   (never below 0)
```

Check against A7-A9: 580 + 0 + 20 = 600, saving 80.

- Coupons in the screenshots: FIRSTBITE 50% up to ₹120, first order; 60% up to ₹150 above ₹249; SAVE100 ₹100 above ₹399; free delivery above ₹199; SHC20 20% up to ₹80 at Spice Hub.
- Restaurant balance = order earnings + delivery fee share + bonus - commission - withdrawals and settlements. Settlement runs daily at 8 PM India time.
- Rider earning = base + rate per km. Cash collected on COD is recorded as owed by the rider.
- GreenPoints: 10 for rating, 20 more for completing every rating.

## Deleting an account

Settings > Delete account in all three apps (`packages/mobile/src/closing.tsx`, `server/src/services/closing.ts`). The same page has an address for people without the app: `/app/customer/delete-account`, `/app/restaurant/delete-account` and `/app/rider/delete-account`. Google Play asks for this address in the Data safety form.

- Confirmed with a 6-digit code to the phone number of the account.
- Stopped by an open or unpaid order, cash not handed in, or a balance that is not zero. A balance is paid out from the same page, also below the minimum withdrawal.
- Removed: name, number, email, photos, addresses, saved payment methods, searches, favourites, points, support messages, own chat messages, review texts, rider papers and bank details. Restaurants go offline with their menu.
- Kept for the tax records: orders, bills, ledger, payouts and the tax details of a restaurant. They show "Deleted account" and "Address removed" instead of the person.
- On a trial server (`DEMO_MODE=true`) the sample accounts (numbers starting 98765) cannot be deleted.

## Validation

Phone: 10 digits starting 6-9. OTP: 5-minute life, 5 attempts, resend after 25 seconds, stored hashed. Item: name 1-60, description up to 200, price above 0, preparation 1-180 minutes, photo JPG/PNG. Instructions up to 150. Feedback up to 500. PIN code, GSTIN, IFSC and UPI ID formats checked. Prices are always recalculated on the server.

Photos: the content decides whether it is a JPG or PNG, never the name. Before saving, the server takes out everything that is not the picture (`server/src/services/photo.ts`): the place where it was taken, the phone, the time.

## Data model

`server/src/db/schema.sql` is the exact schema. In short:

| Group | Tables |
|---|---|
| Accounts | `users` (customers, owners, riders), `admins`, `sessions`, `otps`, `login_codes` (Google and password reset) |
| Customer | `addresses`, `payment_methods`, `favorites`, `recent_searches`, `points_ledger` |
| Restaurant | `restaurants`, `opening_hours`, `restaurant_views`, `bank_accounts` (also riders) |
| Menu | `categories`, `items`, `option_groups`, `options` |
| Cart, offers | `carts`, `cart_items`, `coupons`, `coupon_uses` |
| Orders | `orders`, `order_parts` (one per restaurant), `order_items` |
| Delivery | `riders`, `rider_documents`, `rider_offers` |
| Money | `payments`, `refunds`, `ledger`, `payouts` |
| Contact | `ratings`, `restaurant_ratings`, `tickets`, `messages`, `notifications`, `campaigns` |
| Platform | `settings`, `activity` |

Main links: owner 1-n restaurants 1-n categories 1-n items 1-n option groups 1-n options. Customer 1-n orders 1-n order parts 1-n order items. Rider 1-n orders. Order 1-1 payment 1-n refunds.

## API

| Area | Endpoints (`/api`) | Screens |
|---|---|---|
| Sign in | `/auth/otp`, `/auth/otp/verify`, `/auth/google/*`, `/auth/admin/*`, `/auth/me`, `/auth/logout` | A2, A3, B2, B3, C1, C2, D1 |
| Discovery | `/home`, `/restaurants`, `/restaurants/:id`, `/items/:id`, `/offers`, `/searches` | A4-A6 |
| Cart | `/cart`, `/cart/items`, `/cart/coupon` | A5-A9 |
| Orders | `/orders`, `/orders/:id` and `/pay`, `/cancel`, `/reorder`, `/rating`, `/invoice` below it | A9-A15 |
| Payment | `/payments/verify`, `/payments/webhook` | A9 |
| Customer | `/me`, `/addresses`, `/payment-methods`, `/favorites`, `/points`, `/referral`, `/notifications` | A16 |
| Restaurant | `/partner/outlets`, `/partner/:restaurant/*` (dashboard, orders, menu, offers, earnings, payouts, settings) | B4-B13 |
| Rider | `/rider/*` (home, online, location, offers, orders, earnings, wallet, documents) | C3-C9 |
| Support | `/tickets`, `/chats/:id` | Help and chat |
| Admin | `/admin/*`, one group per sidebar page | D2 |
| Live | Socket.IO: order status, new order, rider offer, rider location, chat, notifications | A10, A11, B4-B7, C3-C9, D2 |

## Outside services

| Service | Used for | Without a key |
|---|---|---|
| SMS (MSG91 or Twilio) | Codes for login, delivery and account deletion | Development mode prints the code in the server log |
| Razorpay | UPI, cards, wallets, refunds | COD works; online payment is disabled with a clear message |
| Google sign-in | A2, B2, D1 | Button explains it is not set up |
| WhatsApp Business | OTP over WhatsApp in B2 | Same |
| Mail relay | Admin password reset | Link is printed in the log in development |
| Map tiles and routes | A11, B7, C5, C7 | OpenStreetMap by default, address configurable |

These integrations stay marked "untested" until real keys are added.

## Design tokens sampled from pixels

| Token | Value | Sampled from |
|---|---|---|
| Primary (customer) | #076C3C | A3 button |
| Primary (dark CTA) | #026133 | A7 button |
| Primary (admin, bright) | #047A3E | D1 button |
| Header | #025D30 | B4 |
| Splash | #034E32 | A1 |
| Dark surface (rider) | #111A21 | C4 |
| Secondary (brand orange) | #FE8609 | Logo |
| Tint | #E6F2EA | A5 coupon card |
| Background | #FAFCFC | A2 |
| Cream / violet cards | #FEF7E9 / #F2ECFD | A4 offers |

All colours, sizes and shadows are in `packages/mobile/src/theme.ts` (apps) and `apps/admin/src/style.css` (admin). Closest free font: Inter, with Noto Sans Devanagari for Hindi.
