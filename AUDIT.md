# Burpsly – Audit report

Shuru: 31 Dec 2026. Branch: `claude/festive-bohr-47fa1b`. Audit wala version: `492c159`.

## App ko maine kaise samjha

Burpsly ek local food delivery app hai. Customer ek hi order me kai restaurants se khana mangwa sakta hai aur ek hi rider sab jagah se khana utha kar deliver karta hai.
Log: customer, restaurant owner, rider aur admin (Super Admin, Ops, Finance, Support). Kaam ke hisse: 3 mobile apps (web par bhi chalte hain), admin panel, server aur PostgreSQL database.

## Abhi ki sthiti (yahan se aage shuru karein)

- Round 1 (issues 1 se 23) aur Round 2 (issues 24 se 59): backend, logic aur functionality ke saare issues theek. **Critical aur High: ek bhi baaki nahi.**
- Baaki: 20, 21, 22, 47, 48, 50 design ke hain. Samples `docs/ui-samples/index.html` me hain (1 se 11). **User ke "IMPLEMENT KARO" ka intezaar hai. Tab tak UI mat badlo.** "IMPLEMENT KARO" ka matlab: 1 se 10, har ek me "Meri salah" wala design. 11 (restaurant ka code 6 ank ka) login ka tarika badalta hai, isliye sirf "11 haan" likhne par. 49 par user ka faisla chahiye.
- Automatic tests: 51 me se 51 pass (32 purane, 19 naye). Type check saaf. Charon web apps bane.
- Ye fixes abhi sirf is branch par hain. Trial server aur phone ke apps me tab aayenge jab user branch ko trial par daalega.

### Feature table (abhi, saare fix ke baad)

| Feature | Status | Saboot |
|---|---|---|
| Customer login (OTP), galat aur purana code, code ki had | Kaam karta hai | Browser + test |
| Restaurant dhundhna, category, menu, cart, 2 restaurants ka ek order, coupon | Kaam karta hai | Browser + test |
| Cash order shuru se ant tak | Kaam karta hai | Charon apps ek saath khol kar: order ₹440, dono restaurants ne accept kiya, rider ne dono jagah code dikhaya, galat delivery code ruka, delivery, rating. Hisaab database se mila |
| Ek restaurant mana kare, order cancel ho | Kaam karta hai | 12 alag halat me teeno apps ki screens dekhi, sab bina refresh badli |
| Live tracking aur "Share live location" wala page | Kaam karta hai | Browser; internet tod kar aur jod kar bhi |
| Naya restaurant aur naya rider: shuru se approval tak | Kaam karta hai | Browser |
| Photo upload (logo, item, documents, profile) | Kaam karta hai | Browser, server ke asli suraksha niyam ke saath |
| Kamai, withdrawal, settlement, rider wallet | Kaam karta hai | Browser + test |
| Admin panel (14 pages), 4 roles, reports, CSV | Kaam karta hai | Browser; 411 orders, ₹1,00,715 database se barabar |
| Invoice PDF | Kaam karta hai | PDF khuli |
| Hindi | Kaam karta hai | Teeno apps ke andar wale pages, payment aur tracking page |
| Bina internet, browser ka Back aur Reload | Kaam karta hai | Browser |
| Zyada data par speed | Kaam karta hai | 2 lakh orders par naapa (neeche table) |
| Online payment aur refund | Test nahi ho paya (asli Razorpay) | Nakli Razorpay ke saath poora chala: payment, cancel, refund |
| OTP ka SMS | Test nahi ho paya (asli SMS) | Nakli MSG91 ke saath chala. Key chahiye |
| Google login | Test nahi ho paya (asli Google) | Nakli Google ke saath chala. Key aur issue 49 ka faisla chahiye |
| Map ki tasveer | Test nahi ho paya | Is computer se map server band hai. Nishaan aur naam sahi jagah dikhe |
| Android phone, Safari, Firefox | Test nahi ho paya | Yahan sirf Chromium browser hai |
| App band ho tab notification | Missing | Firebase account chahiye |
| Account delete | Missing | Naya screen hai, sample taiyar |

Nakli (sirf dikhne wala) feature: ek bhi nahi mila.

### Speed: 2 lakh orders ke saath

| Screen | Pehle | Ab |
|---|---|---|
| Admin dashboard | 3.0 second | 0.09 second |
| Admin dashboard, 30 din | 5.2 second | 0.56 second |
| Admin order search | 4.4 second | 0.14 second |
| Restaurant ka page | 1.4 second | 0.01 second |
| Customer home | 0.5 second | 0.03 second |
| 40 log ek saath, restaurant ka page (beech ka samay) | 13.2 second | 0.22 second |

Admin ke 65 alag jawab purane aur naye code se milaye: 0 farq.

### Aage kya chahiye (user se)

1. Keys: SMS (MSG91 ya Twilio), Razorpay, Google login. Inke bina asli OTP aur online payment nahi chalenge.
2. Firebase account: app band hone par order ki khabar ke liye. Iske baad naya APK banega.
3. Asli Android phone par ek baar jaanch: map, vibration, camera, location.
4. Faisla: online order ka payment adhura chhoot jaye to coupon 30 minute tak us order me phansa rehta hai. Payment ka tarika bina pooche nahi badla.
5. Faisla: khana uthne ke baad admin order cancel kare to restaurant aur rider ko paisa milega ya nahi. Abhi nahi milta.
6. Terms aur Privacy ki likhai vakeel se dikhwana.
7. Faisla (issue 49): Google login se purana account sirf tab khule jab us account ka email pakka kiya hua ho. Login ka tarika badalta hai, isliye pooche bina nahi kiya.
8. Fixes ko trial par daalna: branch `claude/gracious-keller-33dj4h` me milana, phir Render par "Manual Deploy".

### Zaroori nahi, sirf sujhav

- Database badalne ka vyavasthit tarika (migrations), live hone se pehle kaam aayega.
- App ka version number abhi haath se likha hai.
- Restaurant ka login code 4 ank ka hai. Ab ek din me 20 galat koshish ke baad ruk jata hai; 6 ank aur majboot hoga (sample 11). Banate waqt purani app ko 4 ank ka code hi bhejna, warna login ruk jayega.
- Web app computer par beech ki 680 px ki patti me khulta hai. Computer ke liye chauda layout baad me ban sakta hai.
- Admin list me bahut door ka page (jaise 8000) kholne me abhi bhi lagbhag 4 second lagte hain. Kam hi kaam aata hai.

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

---

# Round 2: gehri jaanch (31 Dec 2026)

Round 1 me jo nahi dekha tha wahi is baar dekha: bahari services ke nakli version (SMS, Google, Razorpay, mail), 2 lakh orders ka database, ek saath 40 log, naya restaurant aur naya rider shuru se approval tak, har andar wala page Hindi me, web apps tablet aur computer par, admin panel phone aur tablet par, aur README se bilkul nayi installation.

## Faisla (round 2 ke waqt)

**Abhi bhi trial ke liye theek, asli grahakon ke liye ready nahi.** Sabse badi baatein: database ka connection tootne par poora server band ho jata tha, web app se photo upload nahi hoti thi, aur zyada data par app bahut dheemi ho jati thi.

## Feature table (round 2 ke waqt)

| Feature | Kya hona chahiye | Asal me | Status | Saboot |
|---|---|---|---|---|
| Naya restaurant: admin banaye, owner login kare, menu banaye, approve ho, customer ko dikhe | Shuru se ant tak chale | Chala; par item ka form category chunte hi khaali ho jata hai, approve hone ki khabar nahi milti, customer ko "₹0 for one" dikhta hai | Adhura | Browser; issues 32, 38, 46 |
| Naya rider: admin banaye, documents bheje, approve ho, online jaye | Shuru se ant tak chale | Web app me document upload hi nahi hota | Toota hua | Browser; issue 26 |
| Photo upload (web): profile, logo, item, documents | Photo lage | "Failed to fetch" | Toota hua | Browser; issue 26 |
| Online payment: cart se "order placed" tak | Paisa pakka hone par hi order | Nakli Razorpay ke saath poora chala; par sirf roka hua (authorized) paisa bhi "paid" maan liya | Adhura | Browser + API; issues 29, 37, 39, 40. Asli Razorpay: Test nahi ho paya |
| OTP ka SMS (MSG91) | Ek baar me ek SMS, galti ho to saaf message | Slow service par 12 SMS gaye; MSG91 ki galti par bhi "OTP sent" | Adhura | Nakli SMS service; issues 33, 34, 35 |
| Zyada data par speed | Har screen 1 second ke andar | Dashboard 3 se 5 second; 40 log ek saath: restaurant page 13 second | Toota hua | Naap; issue 28 |
| Admin roles (Ops, Finance, Support) | Apne hi pages | Har role ke saare pages khule, koi error nahi | Kaam karta hai | Browser |
| Reports aur CSV | Database se milta hisaab | 409 orders, 367 delivered, 27 cancelled, ₹1,00,715: database se barabar | Kaam karta hai | Browser + SQL |
| Invoice PDF | PDF khule | Bani (13 KB) | Kaam karta hai | API |
| Hindi: andar ke 40+ pages | Sab Hindi me | "Order #1184" aur graph ki tareekh English me, baaki Hindi me | Adhura | Browser; issue 46 |
| Web apps tablet aur computer par | Saaf dikhe | Beech me 680 px ka column, kuch kata nahi | Kaam karta hai | Browser 820 aur 1366 px |
| Admin panel phone aur tablet par | Saaf dikhe | Saaf; tablet par orders table ki "Amount" kinare par 37 px kat jati hai | Adhura | Browser 390 aur 820 px; issue 48 |
| Browser ka reload | Wahi app khule | Andar ka page khula ho to khaali page (round 1 ke mere fix ki galti) | Toota hua | Browser; issue 25 |
| Nayi installation (README) | Kadam-kadam chale | install, database aur sample data chale | Kaam karta hai | Alag folder aur database |
| Phone par vibration ki permission | APK me ho | Teeno APK me VIBRATE hai | Kaam karta hai | APK ki manifest |

## Issues (round 2)

| # | Priority | Type | File / screen | Kya dikkat aur vajah | User par asar | Status |
|---|---|---|---|---|---|---|
| 24 | Critical | Backend | `server/src/db/pool.ts` | Database khaali pade connection band kare to error pakda nahi jata aur poora server process band ho jata hai | Sab apps ek saath band | **Theek.** Test: purane code par fail, naye par pass |
| 25 | High | Functionality | `packages/mobile/src/webBack.ts` | Reload par `history.go` do baar chalta hai. Ye round 1 ke fix (issue 8) se aaya | Web app se bahar khaali page | **Theek.** Browser: 1 aur 2 andar ke page khule hone par reload |
| 26 | High | Functionality | `server/src/app.ts`, `packages/mobile/src/api.ts` | Suraksha niyam (CSP) web app ko chuni hui photo padhne nahi deta | Web se koi photo ya document upload nahi hota, naya rider kaam shuru nahi kar sakta | **Theek.** Browser: PNG aur 11 MB ki photo gayi; photo ab chhoti hokar jati hai |
| 27 | High | Backend (security) | `server/src/app.ts` | Rider ke niji documents ki rok `/uploads/%70rivate/…` jaise pate se hat jati hai | Bina login document khul sakta hai (file ka naam andaza lagana mushkil hai) | **Theek.** Test: 9 tarah ke pate |
| 28 | High | Backend (speed) | `server/src/db/schema.sql`, `routes/admin.ts`, `customer.ts`, `partner.ts` | Zaroori indexes nahi hain, har page poora table padhta hai | 2 lakh orders par dashboard 5 second, 40 log ek saath to restaurant page 13 second | **Theek.** 29 indexes, 3 admin sawaal dobara likhe. Naap upar ki table me. Server start hote hi purane database me bhi indexes khud ban jate hain |
| 29 | High | Backend (payment) | `routes/pages.ts`, `services/payments.ts` | Sirf roka hua (authorized) payment bhi "paid" maan liya jata hai, paisa liya (capture) nahi jata | Order chala jata hai, paisa grahak ko wapas chala jata hai | **Theek.** Test + browser: paisa pehle liya jata hai, phir order pakka |
| 30 | High | Functionality | Teeno apps: `nav.navigate('Tabs')` | Neeche ki patti dabane par purana page band nahi hota, naya upar khulta hai | 6 order dekhne par 2 ki jagah 20 pages khule, har naye order par 2 ki jagah 14 calls. Din bhar me phone dheema | **Theek.** Browser: 6 order dekhne ke baad bhi 2 pages; naye order par 2 calls |
| 31 | High | Backend (security) | `routes/auth.ts` | Restaurant ka code 4 ank ka hai aur ek din me lagbhag 720 galat koshish chal jati hain | Koi andaza laga kar restaurant ke account me ghus sakta hai | **Theek.** Test: din me 20 galat koshish ke baad band |
| 32 | Medium | Functionality | Restaurant: Add New Item | Category chunne par naya khaali form khulta hai | Likha hua naam, daam sab dobara likhna padta hai | **Theek.** Browser: naam aur daam bache rahe |
| 33 | Medium | Backend | `routes/auth.ts` `/otp` | SMS bhejne ke baad hi ginti hoti hai | Ek number par ek saath 12 SMS: kharcha aur pareshani | **Theek.** 12 ek saath requests par 1 SMS |
| 34 | Medium | Backend | `services/messages.ts` | MSG91 ka "200 + error" jawab safal maan liya jata hai | "OTP sent" dikhta hai, SMS nahi aata | **Theek.** Ab saaf error aata hai (nakli MSG91) |
| 35 | Medium | Backend (security) | `routes/auth.ts` `/otp` | Ek jagah se kitne alag numbers ko OTP ja sakta hai, iski had nahi | SMS ka bill badhaya ja sakta hai | **Theek.** Test: ek jagah se ghante me 60 (`OTP_PER_ADDRESS` se badal sakta hai) |
| 36 | Medium | Backend (security) | `routes/auth.ts` `/admin/reset` | Password badalne par purana live connection chalta rehta hai | Purane login ko khabar milti rehti hai | **Theek.** Reset ke baad purana connection turant band |
| 37 | Medium | Logic | `services/orders.ts`, `payments.ts` | Coupon se bill ₹0 ho aur tarika online ho to payment ban hi nahi sakta | Order "payment pending" me atak kar cancel | **Theek.** Test: ₹0 ka bill seedha pakka |
| 38 | Medium | Missing | `routes/admin.ts`, `services/messages.ts` | Restaurant approve, rider verify ya document reject hone par koi khabar nahi | Partner ko pata nahi ki kaam shuru kar sakta hai | **Theek.** Browser: khabar aayi, screen bina refresh badli |
| 39 | Medium | UI | Payment page `/pay` | "Payment received" ke neeche bhi "Pay now" dikhta hai | Lagta hai paisa dobara dena hai | **Theek.** Browser |
| 40 | Medium | Functionality | `apps/customer/src/cart.tsx`, `device.ts` (web) | Browser nayi window roke to kuch nahi hota, message bhi nahi | Payment ya bill nahi khulta | **Theek.** Browser: "Your browser blocked the new page…" |
| 41 | Medium | Logic | `routes/admin.ts` | Order deliver hone ke baad rider ne "done" na dabaya ho to admin use block nahi kar sakta | Galat rider ko turant rokna mumkin nahi | **Theek.** API se dekha |
| 42 | Low | Functionality | Admin: Edit restaurant | Owner ka naam badalne par "Saved", par badalta nahi | Galat jaankari | **Theek.** Test |
| 43 | Low | Backend | `routes/auth.ts` Google | Google na mile ya link purana ho to browser me code jaisa error (JSON) | Samajh nahi aata | **Theek.** Google band: app me saaf message. Purana link: padhne layak page (English + Hindi) |
| 44 | Low | Backend | `routes/admin.ts` | Activity log me order ka andar wala number (411) likha hai, asli (12755) nahi | Order dhundhna mushkil | **Theek.** Test |
| 45 | Low | Backend | `routes/customer.ts` reorder | Ek saath do requests par cart me do lines | Sirf API se, button pehle se surakshit | **Theek.** Test |
| 46 | Low | UI | Kai screens | "₹0 for one" (restaurant ne daam nahi bhara), Hindi me "Order #1184" aur "25 Dec", document ka jawab bina refresh nahi dikhta | Chhoti galtiyan | **Theek.** Browser |
| 47 | Medium | Design | Sab apps | Halka grey `#8A929D` (3.1:1) aur narangi chip (2.4:1) padhne me kam saaf. Zaroorat 4.5:1 | Kamzor nazar ya dhoop me padha nahi jata | Sample 8 taiyar, manzoori baaki. Naye rang alag copy me lagakar naapa: sab 4.5 se upar, 360 px par kuch nahi kata |
| 48 | Medium | Design | Admin ki tables, tablet (Orders, Customers, Restaurants, Riders, Support) | Table screen se chaudi: 1024 px par 62 px, 900 px par 186 px, 820 px par 26 px, 768 px par 78 px. "Status" aur "Amount" bahar chale jate hain | Rakam aur status dekhne ko khiskana padta hai | Sample 9 taiyar, manzoori baaki. Alag copy me 600 se 1366 px tak 8 chaudaiyon par sab tables poori aayi |
| 49 | Medium | Backend (security) | `routes/auth.ts` Google | Google login usi account me le jata hai jisme kisi ne wahi email sirf likh diya ho | Abhi asar nahi, Google login band hai. Login ka tarika badalna hai, isliye faisla chahiye | User ka faisla |
| 50 | Low | Design | Rider: Documents | Likha hai "Take a clear photo", par sirf gallery khulti hai, camera nahi | Pehle photo khinch kar aana padta hai | Sample 10 taiyar, manzoori baaki |
| 51 | Low | Backend (security) | `routes/admin.ts` | Admin apna password badle to uske doosre login chalte rehte hain | Password chori hone par badalna kaafi nahi | **Theek.** Test |
| 52 | Medium | Functionality | "Share live location" ka page (`server/public/map.js`) | Internet ek baar toota to "Trying again…" likha aata tha, par dobara koshish hoti hi nahi thi. Page sirf English me tha | Dost ya parivaar ko purani khabar dikhti rehti | **Theek.** Browser: connection aur server lautne par page khud chala; Hindi bhi |
| 53 | Low | UI | Map (tracking page aur apps) | Restaurant ka naam kinare par kat jata tha, nishaan card ke neeche chhip jata tha | Jagah samajh nahi aati | **Theek.** 16 alag naap par sab dikha |
| 54 | Low | UI | Customer: cancel hua order | "View Invoice" button jo kabhi chal nahi sakta, "You saved ₹40", "To Pay"; mana hue order par "0 items" | Lagta hai paisa dena hai | **Theek.** Browser |
| 55 | Low | Logic | Customer: order aur tracking page | Ek restaurant ke mana karne par bhi "Your items from both restaurants will be delivered together"; payment se pehle hi "Waiting for the restaurant" | Galat baat | **Theek.** Browser, 12 halat |
| 56 | High | Backend (payment) | `services/payments.ts` | Paisa kat gaya, par app band ho gayi aur Razorpay ki khabar bhi na aayi, to order 30 minute baad cancel ho jata tha | Paisa diya, khana nahi | **Theek.** Test: band karne se pehle Razorpay se poocha jata hai. Jawab na mile to order band nahi hota |
| 57 | Low | UI | Payment page `/pay` | Hindi app me bhi page English | Samajhne me dikkat | **Theek.** Browser: 6 halat |
| 58 | Low | Backend | Photo upload ki had | Zyada upload par galat message (login wala) | Uljhan | **Theek.** Ghante me 200, apne message ke saath |
| 59 | Low | UI | Admin: Orders ki khoj | Khaane ka hint kata hua: "Order number, customer, phone or rest" | Pata nahi chalta ki restaurant se bhi khoj sakte hain | **Theek.** "Order, customer, phone or restaurant"; 4 chaudaiyon par poora dikha |

Jaanch me theek nikle: galat payment signature ruka; 3 baar ek saath "Pay" par ek hi payment; ek item 6 baar ek saath jodne par ek hi line; SMS service band ho to saaf message; CSV me formula ka khatra nahi.
