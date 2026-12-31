# Screen inventory (Phase 1)

Source: `Burpsly_Application.zip`: 51 PNG files (45 unique, 6 exact duplicates) and 3 Markdown files.
Every unique image was opened individually at its supplied size. No file was missing, corrupt or unreadable.

Unique images: 40 screens, 3 logos, 2 illustrations.
Folder names state the intended technology: "react native" for the three mobile apps and "React web" for the admin panel.
Files are identified by folder plus the time in the file name (`ChatGPT Image Apr 23, 2026, 06_13_28 PM.png` is `06_13_28`).
Lists marked with -> show where a control leads. *(implied)* means the destination has no screenshot.

## A. Customer app - role: customer (guest after "Skip")

Folder root: `Core Application (react native)/`

| ID | File | Screen and purpose | Visible content and fields | Controls and where they lead |
|---|---|---|---|---|
| A1 | `Splash Screen/` 06_13_28 | Splash, app start | Logo in thin white outline, "Local Food Delivered Fast", 3-segment progress | None; auto -> A2, or A4 with a session |
| A2 | `sign in page/` 06_12_35 | Sign in | "Welcome to Burpsly", "Login or sign up to continue", Mobile Number field, rider illustration | Back; Skip -> A4 as guest; Continue -> A3; Continue with Google -> A4; Terms, Privacy *(implied)* |
| A3 | `otp screen/` 06_12_02 | Verify login OTP | "Enter OTP", phone number, 6 boxes, resend timer 00:25 | Back; Skip -> A4; Change -> A2; Resend; Verify OTP -> A4; Terms, Privacy *(implied)* |
| A4 | `home screen/` 06_24_25 | Home, discovery | Greeting, GreenPoints 240, search, 4-page promo carousel, categories (Popular, Top Rated, Pure Veg, Biryani, Pizza, Burger, Desserts), offers, recent orders, popular restaurants with rating, cuisine, time and cost for one | Bell -> notifications *(implied)*; GreenPoints -> rewards *(implied)*; search; filter *(implied)*; Order Now; categories; View all offers; View all orders -> A12; Reorder -> cart; View all restaurants *(implied)*; restaurant card -> A5; tabs Home, Search, Orders, Offers, Profile |
| A5 | `restaurant open screen /` 06_11_35 | Restaurant menu | Cover, logo, name, rating, time, distance, cuisines, free delivery rule, coupon SHC20, sections Recommended and Bestsellers, item rows with veg/non-veg mark, cart bar | Back; favourite; COPY coupon; tabs Menu, Reviews (1.2K), Info *(last two implied)*; item -> A6; ADD (opens A6 if options are required); View Cart -> A7/A8 |
| A6 | `menu product detail screen/` 06_11_28 | Item detail | 4-page image carousel, veg mark, name, description, 4.5 (1.2K), 91% recommend, price, option groups Required/Optional, Special Instructions 0/150 | Back; share; favourite; collapse each group; radio (Choose Patty); checkbox (Add Cheese, Add Extras); quantity - and +; Add to Cart -> A5 with cart bar |
| A7 | `you cart screen/` 06_11_04 | Cart | Saving banner, items grouped by restaurant, promo row, Item Total, Delivery Fee (struck out, FREE), Packaging Fee, To Pay, address, payment method | Back; Delete (clear cart, confirm); Details; quantity; remove x; Promo Apply *(implied sheet)*; fee info icons; Change address *(implied)*; Change payment *(implied)*; Place Order -> A9 |
| A8 | `you cart screen/if 2 restaurant /` 06_10_03 | Cart, 2+ restaurants | As A7 plus "2 Restaurants - 4 Items", "Delivered together" | Edit (multi-remove); View details; Order info; collapse per restaurant; bin icon; Delivered together info; the rest as A7 |
| A9 | `payment checkout screen /` 06_32_47 | Checkout and pay | Restaurants and items count, summary per restaurant, address, "Delivery in 25-35 mins", payment method, bill, PCI DSS and RuPay marks | Back; Change -> cart; expand restaurant; Change address; Add delivery instructions; info icons; Change payment; Pay ₹600 -> payment -> A10; Terms, Privacy |
| A10 | `order placed screen/` 06_29_59 | Order confirmed | Order ID and time, 5-step status, restaurants with status, Delivered together, delivery partner, saving | View details -> A13; Live tracking -> A11; Call; Share live location; Delivered together info; Need help *(implied)*; Add more -> offers; tabs |
| A11 | `Track order Screen/` 06_27_58 | Live tracking | Order ID, status, ETA, rider banner, map with restaurant, rider and home, 5-step status with times, restaurants, partner | Back; Support; View Order Details -> A13; call rider; Live updates (recentre map); Call; Share live location; Chat with us *(implied)* |
| A12 | `my orders screen/` 06_29_32 | Order list | Cards for ongoing, delivered (rated) and cancelled orders | Back; search; Filter; tabs All Orders, Ongoing, Completed, Cancelled; Track Order -> A11; Bill Details, Total Paid, View Details and card -> A13; Order Again -> cart; tabs |
| A13 | `order details screen/` 06_28_57 | Order details | ID, status, ETA, partner, restaurants, 4 items, bill, saving | Back; Help; Track Order -> A11; Call; Share live location; info icons; Order Again -> cart; View Invoice *(implied PDF)*; Cancel Order (reason, confirm) |
| A14 | `Rate your order screen/` 06_27_15 | Rate a delivered order | Overall 5 stars (Very Bad to Excellent), Food Quality and Packaging per restaurant, rider rating, comment 0/500 | Back; Help; View Details -> A13; View Items; all stars; Submit Rating -> A15 |
| A15 | `feedback thank you screen/` 06_26_01 | Thanks and reward | 30 GreenPoints (10 + 20), order summary | Back; View Order -> A13; GreenPoints -> rewards; View Details -> A13; Reorder; Add to Favorites; Explore More -> A4; Invite Friends *(implied)*; Back to Home -> A4 |
| A16 | `profile screen/` 06_25_16 | Profile | Photo, name, email, phone, GreenPoints, order counts (Delivered, On the way, Preparing, Cancelled) | Bell; settings; profile card -> edit; View Rewards; View All Orders and each count -> filtered A12; Addresses, Payment Methods, Favorites, Recent Searches, GreenPoints, Invite Friends, Help & Support, About Us *(all implied)*; tabs |

## B. Restaurant partner app - role: restaurant owner

Folder root: `Restaurants application(react native)/`

| ID | File | Screen and purpose | Visible content and fields | Controls and where they lead |
|---|---|---|---|---|
| B1 | `splash screen/` 06_50_59 | Splash | Logo "RESTAURANT PARTNER", tagline, continuous progress bar | Auto -> B2 or B4 |
| B2 | `login screen/` 06_54_02 | Login | "Welcome Partner!", shop illustration, flag, +91, phone | Country code list; Send OTP -> B3; Google; WhatsApp; Terms, Privacy |
| B3 | `login otp screen/` 06_54_12 | Verify OTP | 4 boxes in the drawing, 6 in the app (approved later), phone, resend timer | Back -> B2; Resend; submits itself on the last digit -> B4 (no button drawn) |
| B4 | `home screen/` 06_50_40 | Dashboard | Greeting, outlet, OPEN status, Today's Orders, Today's Earnings, Pending Orders, Ratings, New Orders, insights (Peak Hours, Top Selling Item, Views) | Outlet picker; bell; open/closed switch; Pending Orders -> B5; Ratings -> reviews; View all -> B5; order row -> B6/B7; insights View details *(implied)*; Create Offer *(implied)*; tabs Home, Orders, Menu, Earnings, More |
| B5 | `orders screen/` 06_50_36 | Order queue | Tabs New (7), Preparing (5), Ready (3), Completed; cards with customer, items, total, distance, area, countdown; Order Summary | Search; tabs; banner -> newest order; call; Reject (reason, confirm); Accept; card -> B6; View report *(implied)*; tabs |
| B6 | `order detail screen/` 06_50_31 | New order detail | ID, time, customer, address, items with notes, packaging, delivery fee, total, order note, ready time, item count, amount, distance | Back; call; View on Map; ready time list; Reject Order; Accept Order -> B7 |
| B7 | `order detail track screen/` 06_50_26 | Accepted order, rider and handover | Rider (photo, rating, bike, plate), arrival ETA, 4-step rider status, mini map, items, bill, 4-digit pickup OTP entry, 6-step timeline | Back; collapse; call customer; View on Map; Call Rider; Chat *(implied)*; Verify OTP; Show less; Reject Order; Mark as Preparing (then Mark as Ready) |
| B8 | `menu screen/` 06_50_21 | Menu management | Total, active and inactive counts, category cards with counts, item rows | Search; bell; Add Item -> B9 (two places); Manage Categories *(implied)*; category; Reorder; active switch; item menu (edit, highlight, delete) *(implied)*; Manage Highlights *(implied)*; tabs |
| B9 | `add new item screen/` 06_50_00 | Add item | Category, photo (JPG, PNG), name 0/60 *, description 0/200, price *, preparation time in mins *, Veg/Non-Veg *, availability, customisations, tips | Back; category -> B10; Add Photo; Veg/Non-Veg; availability; Add Options *(implied)*; Cancel; Save Item -> B8 |
| B10 | `add new item screen/select category .../` 07_32_31 | Select or create category | Category cards, search, existing items | Back; Create New *(implied)*; category; search; sort; item menu; Add New Item in Burgers -> B9; Create New Category |
| B11 | `earnings screen/` 06_49_50 | Earnings overview | Today, This Week, Pending Settlement, Available Balance, last and next settlement, transactions | Period -> B12; info icons; Withdraw Now *(implied)*; Daily Settlement *(implied history)*; View All *(implied)*; Contact Support; tabs |
| B12 | `earnings screen/clicking on this week screen/` 07_23_52 | Earnings analysis | Total, Order, Other; bar chart; donut (Order, Delivery Charges, Other); transactions | Period; info; "Keep it up" banner; Daily, Weekly, Monthly, Yearly; date range; View All; tabs |
| B13 | `more screen/` 06_49_46 | Settings hub | Restaurant, ID REST123456 | View Profile; Restaurant Profile; Opening Hours; Delivery Settings; Address; Tax Information; Payout & Withdrawal; Bank Accounts; Transaction History; Commissions & Charges; Help & Support; Send Feedback; Notifications; Settings *(all implied)*; Logout (confirm); tabs |

## C. Rider app - role: rider

Folder root: `Rider Application(react native)/`

| ID | File | Screen and purpose | Visible content and fields | Controls and where they lead |
|---|---|---|---|---|
| C1 | `rider login screen/` 04_00_04 | Login | "Welcome Rider!", rider illustration, +91 phone | Country list; Send OTP -> C2; Need Help? Contact Support; Terms, Privacy |
| C2 | `rider login screen/otp screen/` 08_24_30 | Verify OTP | 6 boxes, timer 00:25 | Back; Change -> C1; Resend; Verify OTP -> C3; Terms, Privacy |
| C3 | `rider login page/` 04_58_39 (folder name is wrong, this is the home screen) | Rider home | Online state, Today's Earnings, Total Deliveries, Active Order with pickup and drop | Online switch; bell; View Order -> current step C5-C9; tabs Home, Earnings, Orders, Wallet, Profile *(last four implied)* |
| C4 | `order accepting screen/` 04_59_48 | New order offer (dark) | 15-second ring, pickup, drop, distances, earnings, COD | Back (same as reject, confirm); Accept Order -> C5; Reject Order -> C3; at 0 -> C3 |
| C5 | `restaurant arrival screen/` 05_10_40 | Go to restaurant | Restaurant, map route, distance, ETA | Back; call; Navigate; Arrived at Restaurant -> C6; Call Restaurant; Check the order details -> items *(implied)* |
| C6 | `confirm order screen/` 05_14_25 | Confirm pickup | Bag illustration, order ID, customer | Back; call; Order Picked -> C7 (or C5 for the next restaurant); Call Restaurant; Order Details *(implied)* |
| C7 | `customer reach screen/` 05_18_09 | Deliver to customer | Customer, address, map route, distance, ETA | Back; call; navigate (two places); Reached Customer -> C8; Call Customer (drawn as "Call Restaumer") |
| C8 | `order otp screen/` 05_19_23 | Verify delivery OTP | 4 boxes, security note, pickup and drop | Back; Resend OTP; submits itself on the 4th digit -> C9; Need Help? |
| C9 | `delievery complete screen /` 05_22_49 | Delivery complete | Earnings, payment type, cash collected | Back; call; Complete -> C3; Need Help? |

No rider splash screenshot is supplied, only its logo (C0 in the analysis document).

## D. Admin panel (web) - role: admin

Folder root: `Admin Panel (React web )/`

| ID | File | Screen and purpose | Visible content and fields | Controls and where they lead |
|---|---|---|---|---|
| D1 | 06_18_18 | Admin login | Logo, rider illustration, email or username, password | Show password; Remember me; Forgot Password *(implied)*; Login to Dashboard -> D2; Login with Google |
| D2 | 06_12_58 | Dashboard | 4 headline cards with trend, Orders Overview, Live Orders, Top Cities, Revenue Overview, Recent Activities, 5 lower cards | Date; location; full screen; bell; admin menu; Today lists (3); View All (2); order row; sidebar: Orders, Riders, Restaurants, Customers, Menu Management, Payments & Earnings, Wallet & Refunds, Offers & Coupons, Notifications, Support & Disputes, Reports & Analytics, Settings, System Users *(13 implied pages)*, Log Out |

## Duplicates and states

| Item | Finding |
|---|---|
| `delivery tracking(react native)/` 05_04_58 | Exact duplicate of C7 |
| Rider `Splash screen Logo/` and `app logo/` | Exact duplicates |
| Customer app logo, restaurant app logo | Each repeated once under its splash folder |
| Shop illustration | Repeated under login and OTP folders |
| Rider illustration | Same file in customer sign-in and rider login folders |
| A7 / A8 | Two states of one cart |
| B6 / B7 | Two states of one order detail |
| B11 / B12 | Overview and drill-down of Earnings |

## Conflicts found, and the version followed

| # | Conflict | Decision |
|---|---|---|
| 1 | Pickup OTP: the document says the restaurant shows it; B7 says "Ask rider for OTP" | Follow B7: the rider has the code, the restaurant types it |
| 2 | Fifth customer tab is "Profile" in A4, A16 and "Account" in A10, A12 | "Profile", the title of the screen it opens |
| 3 | A7 has two restaurants but no "together" banner; A8 has it | A8 layout for 2 or more restaurants, A7 layout for one |
| 4 | A6 shows Cheddar (+₹20) ticked but the button says ₹150 | Calculate: ₹170, which matches the cart bar in A5 |
| 5 | Order numbers differ: #SHC123456789 (customer), #1091 (restaurant), #12345 (rider), #ORD12348 (admin) | See ASSUMPTIONS.md, item 6 |
| 6 | A16 says "Learn more about GreenBite" | "Burpsly" |
| 7 | C7 button "Call Restaumer" | "Call Customer" |
| 8 | Restaurant accept timer: 15 seconds in the document, 05:30 in B5 | Minutes, as in B5. The 15-second timer is only for riders (C4) |
| 9 | Overall rating: emojis in the document, stars in A14 | Stars |
| 10 | A2, A3, B2, B3 differ from the document (no +91 in A2, Skip in A3, no back in B2, no Verify button in B3) | Follow the screenshots |
| 11 | Totals that do not add up: B8 (44 + 2 is not 48; categories sum to 40), B5 (counts exceed 24), B11 and B12 weekly earnings differ | Always calculated from saved data |
| 12 | B4 "New Orders" shows orders that are "Preparing" | Latest active orders with their real status |
| 13 | Pickup and drop pin colours change between C3, C4, C7, C8 | Pickup green and drop red on light screens; C4 as drawn |
| 14 | Rating badge is drawn twice on A4 restaurant cards; "₹0" twice in A6 | Drawing faults, shown once |
| 15 | Sidebar logo in D2 is overlapped and misspells "DELIVERED" | Use the original logo file |
| 16 | Splash green (#034E32) differs from the logo file green (#116F37) | Splash screenshot for the splash, logo file for icons |

## Logo inventory

| File | Format, size | Transparency | Pixel colours | Best use |
|---|---|---|---|---|
| Customer `App logo/` Apr 19 01_01_33 | PNG 1254x1254, 603 KB | None; near-white outside the rounded badge | Green #116F37, orange #FE8609, white | Customer launcher icon and sign-in, admin login, admin header, favicon |
| Restaurant `app logo/` Apr 23 06_54_24 | PNG 1254x1254, 399 KB | None | Green #07603D, orange, white | Restaurant launcher icon |
| Rider `app logo/` Apr 25 07_25_39 | PNG 1254x1254, 408 KB | None | Green #167940, orange, white | Rider launcher icon and splash |
| Outlined logo in A1 and B1 | Only inside screenshots | None | Background #034E32 / #034A2F | Splash. A separate file is needed |

Illustrations: rider on scooter (1339x1174) and shop front (1330x1182), PNG without transparency.

**Better files needed:** transparent PNG or SVG of all three logos; the outlined splash logo; food photos, restaurant logos and people photos. These last ones exist only inside the screenshots.
The document links to an `assets/` folder that is not in the ZIP. Nothing is lost, because the originals are present.

## Implied screens with no screenshot

- **Customer:** search and results, filter, restaurant list, offers, notifications, edit profile, addresses (list, form, map pin), payment methods, favourites, recent searches, GreenPoints and rewards, invite friends, help and tickets, support chat, reviews tab, info tab, invoice, cancel order, settings, about, terms, privacy.
- **Restaurant:** notifications, reviews, insights, offers (list, form), order report, chat, category management, item edit, customisation builder, highlights, withdraw, settlement history, transactions, the 13 pages under More.
- **Rider:** splash, Earnings, Orders, Wallet, Profile (documents, vehicle, bank), notifications, order items, help.
- **Admin:** forgot and reset password, 13 sidebar pages with list, detail and form views, admin profile.
- **All apps:** loading, empty, error, offline and success states.
