# Burpsly – Audit report

Shuru: 31 Dec 2026. Branch: `claude/festive-bohr-47fa1b`. Audit wala version: `492c159`.

## App ko maine kaise samjha

Burpsly ek local food delivery app hai. Customer ek hi order me kai restaurants se khana mangwa sakta hai aur ek hi rider sab jagah se khana utha kar deliver karta hai.
Log: customer, restaurant owner, rider aur admin (Super Admin, Ops, Finance, Support). Kaam ke hisse: 3 mobile apps (web par bhi chalte hain), admin panel, server aur PostgreSQL database.

## Abhi ki sthiti (yahan se aage shuru karein)

- STEP 1, 2, 3: poore. Critical 1 aur High 7, sab theek. Automatic tests: 42 me se 42 pass (10 naye).
- STEP 4: samples `docs/ui-samples/index.html` me. **User ke "IMPLEMENT KARO" ka intezaar hai. Tab tak UI mat badlo.**
- STEP 5: UI lagne ke baad poora re-audit.
- Hindi: teeno apps ke 15 main screens dekhe, anuvaad poora hai.

### Aage kya chahiye (user se)

1. Keys: SMS (MSG91 ya Twilio), Razorpay, Google login. Inke bina asli OTP aur online payment nahi chalenge.
2. Firebase account: app band hone par order ki khabar ke liye. Iske baad naya APK banega.
3. Asli Android phone par ek baar jaanch: map, vibration, camera, location.
4. Faisla: online order ka payment adhura chhoot jaye to coupon 30 minute tak us order me phansa rehta hai. Payment ka tarika bina pooche nahi badla.
5. Faisla: khana uthne ke baad admin order cancel kare to restaurant aur rider ko paisa milega ya nahi. Abhi nahi milta.
6. Terms aur Privacy ki likhai vakeel se dikhwana.

### Zaroori nahi, sirf sujhav

- Database badalne ka vyavasthit tarika (migrations), live hone se pehle kaam aayega.
- App ka version number abhi haath se likha hai.

## Faisla (audit ke waqt)

**Trial ke liye theek, asli grahakon ke liye abhi ready nahi.** Login, menu, cart, cash order, delivery, hisaab aur admin panel sach me chalte hain. Lekin kuch halaat me order hamesha ke liye atak jata tha, aur SMS, online payment jaisi bahari services ki keys abhi nahi lagi hain.

## Kaise test kiya

- Isi computer par server, PostgreSQL aur sample data. Live/trial server ya asli data ko haath nahi lagaya.
- Browser (Chromium) me charon apps user ki tarah chalaye: phone size 320, 360, 390 px; admin 1366 px aur 390 px.
- Automatic tests: 32 me se 32 pass. Type check: koi error nahi. Build: charon apps bane.
- Alag se galat data, double click, bina internet, bina permission aur ek-saath requests ke tests.

## Feature table (audit ke waqt)

| Feature | Kya hona chahiye | Asal me | Status | Saboot |
|---|---|---|---|---|
| Customer login (OTP) | Number + OTP se login | Login hua; galat number, galat/purana code ruka | Kaam karta hai | Browser + test |
| OTP ka SMS | Phone par SMS | Key nahi hai, code server log me chhapta hai | Test nahi ho paya | MSG91/Twilio key chahiye |
| Google login | Google se login | Saaf message: "not set up yet" | Test nahi ho paya | Google key chahiye |
| Restaurant dhundhna, category, menu | Sahi list aur menu | List, menu, khaali search sab sahi | Kaam karta hai | Browser |
| Cart, 2 restaurants | Dono ka ek bill | ₹280 + 80 + 20 = ₹380 sahi | Kaam karta hai | Browser |
| Coupon | Sahi chhoot | Lagta hai; ek restaurant ke mana karne par "Free delivery" ka hisaab galat | Adhura | Issue 4 |
| Cash order | Ek order bane | Double click par bhi ek hi order bana | Kaam karta hai | Browser + test |
| Online payment, refund | Razorpay se | Nakli Razorpay ke saath pass, asli ke saath nahi | Test nahi ho paya | Razorpay key chahiye |
| Restaurant: accept, preparing, ready, reject | Order aage badhe | Sab chalta hai; ek halat me reject se order atakta hai | Toota hua | Issue 1 |
| Rider ko order dena | Paas ka rider mile | Offer 15 second me aata hai; rider na mile to admin ko pata nahi chalta | Adhura | Issues 2, 3 |
| Pickup OTP, delivery OTP | Sahi code par hi aage | Galat code ruka, sahi code chala | Kaam karta hai | Browser |
| Live tracking | Status apne aap badle | Bina refresh badla | Kaam karta hai | Browser |
| Map ki tasveer | Naksha dikhe | Is computer se map server band hai; "Map is not available" dikha | Test nahi ho paya | Network rok |
| Rating, GreenPoints, invite | Points milein | Sahi | Kaam karta hai | Test |
| Menu manage (restaurant) | Item jodna, badalna | Sahi | Kaam karta hai | Test; screen dekhi |
| Kamai, withdrawal, settlement | Balance se zyada na nikle | Sahi; "Settle now" ke baad us din ki auto settlement nahi hoti | Adhura | Issue 6 |
| Rider wallet | Haath ka cash kat kar withdrawal | ₹3,685 me se ₹600 rok kar ₹3,085 | Kaam karta hai | Browser |
| Admin panel (14 pages) | Har page chale | Sab khule, order cancel hua | Kaam karta hai | Browser |
| Admin user banana | Saaf niyam | Screen "8 characters" kehti hai, server 12 maangta hai | Toota hua | Issue 9 |
| Permissions | Har role ka apna hissa | Bina permission sab ruka | Kaam karta hai | Test |
| Bina internet | Saaf message, dobara try | Message aur "Try again" dono chale | Kaam karta hai | Browser |
| Phone ka Back button (web app) | Pichhla page | App hi band ho jati hai | Toota hua | Issue 8 |
| Naye order ki awaaz/vibration | Restaurant aur rider ko pata chale | Kuch nahi bajta, sirf screen par | Missing | Issue 7 |
| App band hone par notification | Push notification | Nahi hai | Missing | Firebase account chahiye |
| Account delete | User khud kar sake | Nahi hai | Missing | Naya screen, pehle sample |
| Android phone par chalana | APK chale | Yahan phone nahi hai | Test nahi ho paya | Browser version hi chalaya |

Nakli (sirf dikhne wala) button ya feature nahi mila. Admin me sample data hone par upar saaf likha aata hai.

## Issues

| # | Priority | Type | File / screen | Kya dikkat aur vajah | User par asar | Status |
|---|---|---|---|---|---|---|
| 1 | Critical | Logic | `server/src/services/orders.ts` `rejectPart` | Rider ek restaurant se khana utha chuka ho aur doosra mana kar de, to status "Out for delivery" nahi banta | Rider deliver nahi kar sakta, admin bhi poora nahi kar sakta. Order cancel hi karna padta hai | **Theek.** Test + browser: order deliver hua |
| 2 | High | Logic | `orders.ts` `tick` | Rider na mile to kisi ko khabar nahi. Jis rider ne ek baar mana kiya use wo order kabhi dobara nahi milta | Customer intezaar karta rehta hai | **Theek.** Test |
| 3 | High | Logic | `orders.ts` `offerNext` | Rider ki location kitni purani hai ye nahi dekha jata | App band kiye rider ko offer jata hai, har baar 15 second barbaad | **Theek.** Test |
| 4 | High | Logic | `server/src/services/pricing.ts` `removePart` | "Free delivery" coupon ka hissa khane ke daam se bata, delivery fee se nahi | Test me bacha bill ₹310 ki jagah ₹302 bana | **Theek.** Test: ab bill ₹310 |
| 5 | High | Backend | `orders.ts` `tick` | Ek kharab order par error aaye to baaki sab orders ka background kaam ruk jata hai | Orders na expire hote, na rider milta | **Theek.** Test |
| 6 | High | Logic | `orders.ts` `settle` | "Settle now" us din ki auto settlement ko bhi "ho gayi" likh deta hai | Baad ki kamai agle din tak atki | **Theek.** Test |
| 7 | High | Functionality | Restaurant aur rider app | Naye order/offer par awaaz ya vibration nahi | Order chhoot jate hain (6 minute / 15 second ka samay) | **Theek.** Browser me awaaz bani. Asli phone par vibration test nahi hua |
| 8 | High | Functionality | `packages/mobile/src/shell.tsx` (web) | Browser ka Back app se bahar le jata hai | Phone par web app achanak band | **Theek.** Browser: Back, sheet, reload |
| 9 | Medium | UI | `apps/admin/src/login.tsx`, `business.tsx` | Password: screen 8 kehti hai, server 12 maangta hai | User banate waqt error | **Theek.** Browser |
| 10 | Medium | Backend | `services/payments.ts` `sendRefund` | Refund ka jawab na aaye aur Finance "Retry" kare to do baar refund ja sakta hai | Paise ka nuksaan | **Theek.** Test, nakli Razorpay ke saath |
| 11 | Medium | Backend | Admin, partner, rider, customer lists | Galat date/number (`2026-13-45`, `1.5`) ya NUL akshar par server error 500 | "Something went wrong", saaf message nahi | **Theek.** Test |
| 12 | Medium | Functionality | Restaurant: Offers, Delivery Settings | Galat rakam (`1.2.3`) chupchap khaali maan li jati hai | Offer bina upper limit ke ban sakta hai | **Theek.** Browser (Offers form) |
| 13 | Medium | Backend | `routes/admin.ts` | Admin user band karne par uska live connection chalta rehta hai | Live khabar (order, title) milti rehti hai | **Theek.** Test |
| 14 | Low | UI | `apps/admin/src/api.ts` | Server slow ho tab bhi "No internet connection" | Galat jaankari | **Theek.** Browser |
| 15 | Low | UI | Restaurant order page | Rider pahunchne ke baad bhi "Reject Order" dikhta hai, dabane par error | Uljhan | **Theek.** Browser |
| 16 | Low | UI | Cart | "1 items" | Bhasha ki galti | **Theek.** Browser |
| 17 | Low | UI | Admin order | Payment status `void` waise hi dikhta hai | Samajh nahi aata | **Theek.** Browser |
| 18 | Low | UI | Restaurant More | Notifications row "preferences" kehti hai, khulti list hai | Uljhan | **Theek.** Code badla, screen par alag se nahi dekha |
| 19 | Low | UI | Sab apps | Live message error message ko dhak deta hai | Error chhoot sakta hai | **Theek.** Browser: ek baar order aane par error dikhta raha |
| 23 | Low | Logic | Rider: Orders | Cancel hue order par bhi kamai (₹35) dikhti thi, wallet me nahi aati thi | Rider ko galat ummeed | **Theek.** Test |
| 20 | Medium | Design | Apps ke kai screens | Bahut likhai 10–11 px ki; Kamai ke upar ke dabbe tang | Padhne me mushkil | Sample taiyar, manzoori baaki |
| 21 | Medium | Design | Admin dashboard 1366 px | Chhota graph "vs yesterday" par chadh jata hai; city ke naam "N.", "Be…" | Padha nahi jata | Sample taiyar, manzoori baaki |
| 22 | Low | Design | Customer home 320 px | Offer ka text khane ki photo par chadhta hai | Chhote phone par kharab | Sample taiyar, manzoori baaki |
