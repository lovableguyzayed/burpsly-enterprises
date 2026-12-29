# Architecture (Phase 2)

Status: proposal, waiting for approval of the platform and database.

## What the product does

Customers order food from one or more local restaurants in one order. Each restaurant accepts and prepares its part. One rider collects everything and delivers it. Admins run the platform.

| Role | Signs in with | May do |
|---|---|---|
| Guest | - | Browse and build a cart. Must sign in to check out |
| Customer | Phone + 6-digit OTP, Google | Own profile, cart, orders, ratings, points |
| Restaurant owner | Phone + 4-digit OTP, Google, WhatsApp OTP | Only own outlets: orders, menu, offers, earnings |
| Rider | Phone + 6-digit OTP | Only orders offered or assigned to them, own wallet |
| Admin: Super Admin, Ops, Finance, Support | Email or username + password, Google | Super Admin: everything. Ops: orders, riders, restaurants, menu, offers. Finance: payments, refunds, reports. Support: customers, tickets, read-only orders |

Every check is made on the server for every request.

## Platform

**Choice: React Native for the three mobile apps, React for the admin panel, Node.js for the server.**
**Reason: the ZIP folder names and the analysis document state this stack, and one set of components serves all three apps.**

- `apps/customer`, `apps/restaurant`, `apps/rider` - React Native (Expo, native Android build, no Expo account needed)
- `apps/admin` - React + Vite
- `server` - Node.js, Express, Socket.IO, PostgreSQL
- `packages/ui`, `packages/shared` - design system, types, calculations, translations

PostgreSQL is proposed instead of the document's MongoDB: orders, refunds and earnings need transactions and exact links between records.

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

## Validation

Phone: 10 digits starting 6-9. OTP: 5-minute life, 5 attempts, resend after 25 seconds, stored hashed. Item: name 1-60, description up to 200, price above 0, preparation 1-180 minutes, photo JPG/PNG. Instructions up to 150. Feedback up to 500. PIN code, GSTIN, IFSC and UPI ID formats checked. Prices are always recalculated on the server.

## Data model

| Group | Tables (main fields) |
|---|---|
| Accounts | `users` (role, name, phone, email, google_id, photo, referral_code), `admins` (email, username, password_hash, role), `otps` (phone, purpose, code_hash, expires_at, attempts), `sessions`, `password_resets` |
| Customer | `addresses` (label, line, city, pincode, lat, lng), `payment_methods` (type, label, provider token), `favorites`, `recent_searches`, `points_ledger`, `referrals` |
| Restaurant | `restaurants` (owner_id, code, name, logo, cuisines, address, lat, lng, is_open, radius, delivery_fee, free_above, packaging_fee, gstin, commission), `opening_hours`, `restaurant_views`, `bank_accounts` |
| Menu | `categories`, `items` (price, prep_minutes, is_veg, active, highlighted, position), `item_photos`, `option_groups` (required, min, max), `options` (extra price) |
| Cart, offers | `carts`, `cart_items`, `cart_item_options`, `coupons`, `coupon_uses` |
| Orders | `orders` (numbers, customer, rider, status, address copy, totals, payment, delivery OTP), `order_parts` (restaurant, number, status, ready_at, pickup OTP), `order_items`, `order_item_options`, `order_events` |
| Delivery | `riders` (vehicle, plate, online, lat, lng, verification), `rider_documents`, `rider_offers` |
| Money | `payments`, `refunds`, `ledger_entries`, `payouts` |
| Contact | `ratings`, `restaurant_ratings`, `tickets`, `messages`, `notifications`, `device_tokens` |
| Platform | `settings`, `activity_log` |

Main links: owner 1-n restaurants 1-n categories 1-n items 1-n option groups 1-n options. Customer 1-n orders 1-n order parts 1-n order items. Rider 1-n orders. Order 1-1 payment 1-n refunds.

## API

| Area | Endpoints (`/api`) | Screens |
|---|---|---|
| Sign in | `POST /auth/otp`, `/auth/otp/verify`, `/auth/google`, `/auth/refresh`, `/auth/logout`, `/admin/auth/login`, `/admin/auth/forgot`, `/admin/auth/reset` | A2, A3, B2, B3, C1, C2, D1 |
| Discovery | `GET /home`, `/restaurants`, `/restaurants/:id`, `/restaurants/:id/reviews`, `/items/:id`, `/search`, `/offers` | A4-A6 |
| Cart | `GET, DELETE /cart`, `POST /cart/items`, `PATCH, DELETE /cart/items/:id`, `POST, DELETE /cart/coupon` | A5-A9 |
| Orders | `POST /orders`, `GET /orders`, `/orders/:id`, `/orders/:id/invoice`, `POST /orders/:id/cancel`, `/reorder`, `/rating` | A9-A15 |
| Payment | `POST /payments/:orderId/start`, `/verify`, `/payments/webhook` | A9 |
| Customer | `/me`, `/me/addresses`, `/payment-methods`, `/favorites`, `/searches`, `/points`, `/referral`, `/notifications` | A16 |
| Restaurant | `/partner/outlets`, `/dashboard`, `/orders`, `/orders/:id/accept, reject, preparing, ready, verify-pickup`, `/categories`, `/items`, `/offers`, `/earnings`, `/transactions`, `/payouts`, `/settings/*` | B4-B13 |
| Rider | `/rider/online`, `/location`, `/offers/:id/accept, reject`, `/active`, `/orders/:id/arrived, picked, reached, verify-delivery`, `/earnings`, `/orders`, `/wallet`, `/profile` | C3-C9 |
| Support | `/tickets`, `/tickets/:id/messages`, `/chats/:orderId` | Help and chat |
| Admin | `/admin/dashboard` and one list/detail/edit set per sidebar page | D2 |
| Live | Socket.IO: order status, new order, rider offer, rider location, chat, dashboard | A10, A11, B4-B7, C3-C9, D2 |

## Outside services

| Service | Used for | Without a key |
|---|---|---|
| SMS (MSG91 or Twilio) | Login and delivery OTP | Development mode prints the OTP in the server log |
| Razorpay | UPI, cards, wallets, refunds | COD works; online payment is disabled with a clear message |
| Google sign-in | A2, B2, D1 | Button explains it is not set up |
| WhatsApp Business | OTP over WhatsApp in B2 | Same |
| Firebase | Push when the app is closed | In-app notifications still work |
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

Text, warning, error and border colours, type scale, spacing and radii are fixed in Phase 3. Closest free font: Inter, with Noto Sans Devanagari for Hindi.
