# Completion table

Tested means: run in Chromium with the web build of the React Native apps, against the real server and PostgreSQL. The apps were also started on an Android 11 emulator without a full keyboard; see the last rows of the checks.

"Functions working" lists what the screen does; "Tested" says which of it was really tried by a flow test. "Compared" means: a picture of the built screen was placed next to your screenshot and checked. Small differences remain everywhere: Inter font, slightly larger text, sample data and dates, no iPhone status bar.

| Screen | Matches design | Functions working | Tested | Remaining issue |
|---|---|---|---|---|
| A1 Splash, app start | Yes | Session check, then Home or Sign in | Opened, compared | - |
| A2 Sign in | Yes | Number check, Skip, country, Google button | Wrong and right number; compared | Google untested without key |
| A3 Verify login OTP | Yes | Wrong code, resend timer, change number | Wrong and right code; compared | Real SMS untested without key |
| A4 Home, discovery | Yes, no FIRSTBITE banner for a customer who has ordered | Banner, categories, offers, reorder, search | Compared; phone, tablet, 320 px | Sample pictures are small cut-outs |
| A5 Restaurant menu | Yes | Veg filter, reviews, info, coupon copy, favourite, add | Search, add and favourite flow; compared | - |
| A6 Item detail | Yes | Required and optional choices, note, quantity, share | Item with options added; compared | - |
| A7 Cart | Yes | Quantity, remove, code, address, method | Wrong and right code, address, delete; compared | - |
| A8 Cart, 2+ restaurants | Yes | Same for two restaurants, edit several | Compared; calculation tests | - |
| A9 Checkout and pay | Yes, "Place Order" for cash instead of "Pay" | Bill and price recheck on the server, order | Cash order placed; compared | Razorpay untested without key |
| A10 Order confirmed | Yes | Live status, delivery code, share location | Status changed without reload; compared | - |
| A11 Live tracking | Yes | Live map, rider position, call, chat | Status and map with a moving order; compared | Dashed line until a routing server is set |
| A12 Order list | Yes | Tabs, search, filter, order again | Compared; API tests | - |
| A13 Order details | Yes | Cancel with confirmation, invoice, reorder | Cancel flow; compared | - |
| A14 Rate a delivered order | Yes | All ratings, comment | Rating saved in full-order test; compared | - |
| A15 Thanks and reward | Yes | Points, reorder, favourite, invite | Compared | - |
| A16 Profile | Yes | All rows lead to working pages | Address, support, log out flows; compared | - |
| B1 Splash | Yes | Session check | Opened, compared | - |
| B2 Login | Yes | Number check; unknown numbers refused | Unknown and right number; compared | Google and WhatsApp untested without keys |
| B3 Verify OTP | Yes | Submits itself on the last digit | Login flow; compared | - |
| B4 Dashboard | Yes | Open or close, outlets, live counts | Open and close saved; compared | - |
| B5 Order queue | Yes | Tabs, search, countdown, accept, reject | Accept flow; compared | - |
| B6 New order detail | Yes | Accept with ready time, reject with reason, map | Accept to ready; compared | - |
| B7 Accepted order, rider and handover | Yes | Rider status, pickup code | Pickup code checked in rider flow; compared | Map label can touch the map credit on narrow phones |
| B8 Menu management | Yes | Search, on and off, reorder, edit, delete | Edit, hide, delete with confirmation; compared | - |
| B9 Add item | Yes | Checks, photo, option groups | Empty and right input saved; photo type in API test; compared | - |
| B10 Select or create category | Yes | Create, edit, search, sort | Category created; compared | - |
| B11 Earnings overview | Yes | Period, settlement, withdrawal | Withdrawal over and under balance; compared | Payouts are marked paid by hand |
| B12 Earnings analysis | Yes | Day, week, month, year charts | Compared | Text is tight at 320 px |
| B13 Settings hub | Yes, two added rows | All rows lead to working pages | Hours, delivery, bank, offers saved; compared | - |
| C1 Login | Yes | Number check, support message | Login flow; compared | - |
| C2 Verify OTP | Yes | 6-digit code, resend, change | Login flow; compared | Real SMS untested without key |
| C3 Rider home | Yes | Online switch, active order | Full delivery flow; compared | - |
| C4 New order offer (dark) | Yes | 15-second offer, accept, reject | Offer accepted in flow; compared | Offer arrives only while the app is open |
| C5 Go to restaurant | Yes | Map, navigate, arrived, call | Full delivery flow; compared | Dashed line until a routing server is set |
| C6 Confirm pickup | Yes, one added row: pickup code | Pickup code, order picked, details | Full delivery flow; compared | - |
| C7 Deliver to customer | Yes, added cash line | Map, navigate, reached, call | Full delivery flow; compared | Dashed line until a routing server is set |
| C8 Verify delivery OTP | Yes, added cash line | Submits itself, resend | Wrong and right code; compared | Real SMS untested without key |
| C9 Delivery complete | Yes | Earnings, cash, complete | Full delivery flow; compared | - |
| D1 Admin login | Yes | Wrong password, remember me, reset link | Wrong and right password; compared | Google and reset mail untested without keys |
| D2 Dashboard | Yes, original logo file instead of the misspelt one | Date, city, ranges, live orders, 13 more pages | All 14 pages opened; add, edit, delete flows; compared | English only |

## Checks that were run

| Check | Result |
|---|---|
| Automated tests (`npm test`): prices, coupons, refunds, commission, permissions, order steps, uploads | 31 of 31 pass |
| Type check (`npm run typecheck`) | No errors |
| Customer and restaurant flow: login, order, accept, cancel, no internet, server restart | All steps pass |
| Restaurant flow: menu, offers, hours, bank, withdrawal, wrong input | All steps pass |
| Rider flow: offer to delivered, with a wrong code | Pass |
| Admin flow: add, edit, delete, reply, settings, CSV file, limited role | All steps pass |
| Hindi at 340 px and English at 320 px, all app screens | No overlap or cut text, except names shortened with "…" |
| Tablet size 1024 x 768 | Home screen of each app only |
| Android 11 emulator: login and home page of all three apps, search, rider order page with route | Pass. Map pictures could not load there because of its network |
| Android 11 emulator: over-the-air update of the customer app, from download to restart and next start | Pass |

Public website: English and Hindi at 1280, 390 and 340 px, contact form with wrong input, no internet and right input. All pass.

## Not tested

- The apps on a real Android phone, other pages than those above on Android, and the on-screen keyboard. The build command is `npm run build:apk`.
- SMS, Razorpay, Google, WhatsApp and reset mails with real accounts.
- iPhone, real GPS, camera and phone calls.
- Load with many users at once. No outside security review was made.
