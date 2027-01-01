# Burpsly – Audit report

Shuru: 31 Dec 2026. Branch: `claude/festive-bohr-47fa1b`. Audit wala version: `492c159`.

## App ko maine kaise samjha

Burpsly ek local food delivery app hai. Customer ek hi order me kai restaurants se khana mangwa sakta hai aur ek hi rider sab jagah se khana utha kar deliver karta hai.
Log: customer, restaurant owner, rider aur admin (Super Admin, Ops, Finance, Support). Kaam ke hisse: 3 mobile apps (web par bhi chalte hain), admin panel, server aur PostgreSQL database.

## Abhi ki sthiti (yahan se aage shuru karein)

- **Faisla:** trial ke liye taiyar. Asli grahakon ke liye tab, jab SMS ki key lag jaye aur asli phone par ek baar jaanch ho jaye (Android emulator par asli APK chal chuki hai, Round 5). Online payment ke liye Razorpay ki key bhi chahiye; tab tak cash order chalte hain.
- User ne 31 Dec 2026 ko "IMPLEMENT KARO" likha, phir 11, 14 aur issue 49 par "haan, teeno bana do". **Saare 14 samples app me ban gaye**, har ek me "Meri salah" wala design (neeche "Round 3" aur "Round 4"). Purani screen, sample aur asli app ek saath: `docs/ui-samples/index.html`.
- Issues 1 se 118: **sab thik kiye. Critical, High ya Medium: ek bhi khula nahi.** Khula sirf 119 (Low): free server neend se uthte waqt 502 de, to app khud dobara koshish nahi karti. 93 (asli Google) yahan test nahi ho paya. Jo bacha hai wo user ke faisle, keys aur asli phone ki jaanch hai ("Aage kya chahiye").
- Automatic tests: 82 me se 82 pass (32 purane, 50 naye). Type check saaf. Charon web apps bane.
- **Phone me update kyun nahi aaya (1 Jan 2027):** trial server abhi bhi 29 Dec raat 9:55 baje wala version chala raha hai. Wo APK 1.0.3 se purana hai, isliye apps sahi hi kuch nahi dikhate. Render par `burpsly-demo` me "Manual Deploy" > "Deploy latest commit" karna hai (auto deploy band hai). Poori baat: "Round 5".
- Trial branch `claude/gracious-keller-33dj4h`: user ki haan ("Ok karo", 31 Dec 2026 aur 1 Jan 2027) par issue 118 tak sab usme hai (Round 5 ke 11 fix bhi). Nayi APK nahi chahiye: Render par deploy ke baad ye sab update se phone me pahunchega.

### Feature table (abhi, saare fix ke baad)

| Feature | Status | Saboot |
|---|---|---|
| Login ka code (customer, restaurant, rider: 6 ank), galat aur purana code, code ki had | Kaam karta hai | Browser + test. Purani restaurant app ko 4 ank ka code milta hai, jab tak wo update na ho |
| Restaurant dhundhna, category, menu, cart, 2 restaurants ka ek order, coupon | Kaam karta hai | Browser + test |
| Cash order shuru se ant tak | Kaam karta hai | Charon apps ek saath khol kar: order ₹440, dono restaurants ne accept kiya, rider ne dono jagah code dikhaya, galat delivery code ruka, delivery, rating. Hisaab database se mila |
| 4 restaurants ka ek order | Kaam karta hai | Browser: ₹1,485; ek ne mana kiya to ₹840; teen jagah pickup code, delivery, commission 10%, rider ki kamai database se mili |
| Restaurant: naye, bante hue, taiyar aur poore order | Kaam karta hai | Browser + test: list se hi Accept, Preparing, Ready; reject; galat pickup code; do baar dabana; purane order |
| Rider ko order: apne aap aur admin ke haath se | Kaam karta hai | Browser + test. "Accept Order" 360 × 640 par 4 restaurants tak hamesha dikhta hai |
| Rating aur GreenPoints | Kaam karta hai | Browser: rating bachi, points jude |
| Ek owner ke kai restaurants | Kaam karta hai | Browser + test: har page par sirf chune hue restaurant ka data |
| Khulne-band hone ka samay, raat 12 ke baad bhi | Kaam karta hai | 12 tarah ke samay, hafte ke har 15 minute par jaancha |
| Bada menu (241 dishes) | Kaam karta hai | Browser, 6 guna dheema processor: menu 1.2 second me khula |
| Ek restaurant mana kare, order cancel ho | Kaam karta hai | 12 alag halat me teeno apps ki screens dekhi, sab bina refresh badli |
| Live tracking aur "Share live location" wala page | Kaam karta hai | Browser; internet tod kar aur jod kar bhi |
| Naya restaurant aur naya rider: shuru se approval tak | Kaam karta hai | Browser |
| Photo upload: camera ya gallery (logo, item, documents, profile) | Kaam karta hai | Browser, aur asli Android app me (emulator): ijazat dena aur mana karna, camera, kaatna, gallery. Profile, dish aur rider ka licence server tak pahunche. Trial par abhi toota hua hai (issue 108), deploy ke baad chalega |
| Kamai, withdrawal, settlement, rider wallet | Kaam karta hai | Browser + test |
| Admin panel (14 pages), 4 roles, reports, CSV | Kaam karta hai | Browser; 411 orders, ₹1,00,715 database se barabar |
| Invoice PDF | Kaam karta hai | PDF khuli |
| Hindi | Kaam karta hai | Teeno apps ke andar wale pages, payment aur tracking page |
| Bina internet, browser ka Back aur Reload | Kaam karta hai | Browser: patti har page par turant aati hai aur kuch nahi dhakti |
| Zyada data par speed | Kaam karta hai | 2 lakh orders par naapa (neeche table) |
| Online payment aur refund | Test nahi ho paya (asli Razorpay) | Nakli Razorpay ke saath poora chala: payment, cancel, refund |
| OTP ka SMS | Test nahi ho paya (asli SMS) | Nakli MSG91 ke saath chala. Key chahiye |
| Google login | Test nahi ho paya (asli Google) | Nakli Google ke saath chala: naya account, purane account se jodna, galat email. Key chahiye |
| Map ki tasveer | Test nahi ho paya | Is computer se map server band hai. Nishaan, raasta aur naam sahi jagah dikhe, Android app me bhi |
| Phone ke apps ka apne aap update | Kaam karta hai | Android emulator, asli APK 1.0.3: teeno app ne update khud dhoondha, "Restart now" aur "Later" dono chale, login bana raha |
| Android app (APK) | Kaam karta hai | Android 7.0 emulator, chhoti screen (360 × 640): teeno app me login, order, pickup code, delivery, form, chat, Hindi, account delete ("Round 5") |
| Asli phone, naye Android version, Safari, Firefox | Test nahi ho paya | Yahan sirf Chromium browser aur Android 7.0 ka emulator hai |
| App band ho tab notification | Missing | Firebase account chahiye |
| Account delete (customer, restaurant, rider) | Kaam karta hai | Browser + 6 test: chalu order, haath ka cash, baaki paisa, galat code, aur Google Play ke liye web link |
| Phone me pade purane apps, naye server ke saath | Kaam karta hai | Purane version (`492c159`) ke teeno apps se poora order chala, saare page khule |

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

1. Keys: SMS (MSG91 ya Twilio), Razorpay, Google login. Server ki settings me daalni hain, chat me nahi. Inke bina asli OTP aur online payment nahi chalenge.
2. Firebase account: app band hone par order ki khabar ke liye. Iske baad naya APK banega.
3. Asli phone par ek baar jaanch: map ki tasveer, vibration, asli location, call. Camera, ijazat aur photo kaatna Android emulator par chal chuke hain. Camera khula ho aur Android app band kar de to photo dobara leni pad sakti hai; tab gallery se chunein.
4. Faisla: online order ka payment adhura chhoot jaye to coupon 30 minute tak us order me phansa rehta hai. Payment ka tarika bina pooche nahi badla.
5. Faisla: khana uthne ke baad admin order cancel kare to restaurant aur rider ko paisa milega ya nahi. Abhi nahi milta.
6. Faisla: account delete karke usi number se naya account banane par pehle order ka offer, coupon aur invite ke points dobara mil sakte hain. Rokna ho to delete ke baad bhi number ki ek pehchaan rakhni padegi. Abhi nahi rakhte.
7. Faisla: pehle upload hui photos. Unme khinchne ki jagah (GPS) chhupi ho sakti hai (issue 94), aur badle hue purane documents aur profile photos bhi server par padi hain. Unhe saaf ya delete karna hai? Data ka mamla hai, isliye pooche bina haath nahi lagaya. Trial server par ye sawaal nahi banta: wahan upload hui files har restart par khud mit jati hain. Ye tabhi lagu hai jab koi asli server pehle se chal raha ho.
8. Terms aur Privacy ki likhai vakeel se dikhwana. Privacy me account delete wala hissa naya hai.
9. Play Store ke "Data safety" form me account delete ka pata dena: `<server>/app/customer/delete-account`, rider app ke liye `/app/rider/delete-account`, restaurant app ke liye `/app/restaurant/delete-account`.
10. Trial server ko naya karna: Render par service `burpsly-demo` khol kar "Manual Deploy" > "Deploy latest commit". **1 Jan 2027, dopahar 12:19 tak nahi hua tha, isi wajah se phone me update nahi aaya.** Issue 118 tak ka sab kuch trial branch me hai, isliye ek hi deploy kaafi hai.

### Zaroori nahi, sirf sujhav

- Database badalne ka vyavasthit tarika (migrations), live hone se pehle kaam aayega.
- App ka version number abhi haath se likha hai.
- Google se bana customer account bina mobile number ke hota hai: rider call nahi kar sakta aur delivery code ka SMS nahi jata (code app me dikhta hai). Google ki key lagane se pehle, pehle order par number maangna accha rahega. Nayi screen hai, isliye pehle sample.
- Web app computer par beech ki 680 px ki patti me khulta hai. Computer ke liye chauda layout baad me ban sakta hai.
- Admin list me bahut door ka page (jaise 8000) kholne me abhi bhi lagbhag 4 second lagte hain. Kam hi kaam aata hai.
- Cash on Delivery ki koi upri had nahi hai: ₹20 lakh ka cash order bhi ban sakta hai. Had lagana accha rahega.
- Cash ka bill poore rupaye me gol karna (abhi ₹299.50 bhi ho sakta hai).
- Customer ke Home par "aapka order raaste me hai" ka chhota card.
- Admin ke Orders page par "Without a rider" aur "Late" ka filter hamesha dikhe. Abhi sirf dashboard se kholne par dikhta hai.
- Search aur restaurant ki list ke card bhi Home jaise ho jayein. Sample 4 sirf Home ka tha, isliye wahan purana card hi hai.
- Jiska phone number kho gaya ho, uske kehne par admin account delete kar sake. Abhi sirf user khud, apne number ke code se.
- 4 restaurants bahut paas-paas hon to map par unke naam ek doosre par chadhte hain.
- Admin ke menu me "Support & Disputes" ki ginti 10 ya usse upar ho to uska gol nishaan 9 px bahar nikalta hai. Padha jata hai. Thik karne me menu ka look thoda badlega.
- Kisi ne aapka email apne account me pehle se likh diya ho to aap Google se login nahi kar paate, mobile number se kar lete hain. Tab support us account se email hata sake, ye button admin me ban sakta hai.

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
| 20 | Medium | Design | Apps ke kai screens | Bahut likhai 10–11 px ki; Kamai ke upar ke dabbe tang | Padhne me mushkil | **Theek** (samples 1, 2, 3, 8). Naapa: 12 px se chhoti likhai nahi, 345 px se chhote phone par 11 px |
| 21 | Medium | Design | Admin dashboard 1366 px | Chhota graph "vs yesterday" par chadh jata hai; city ke naam "N.", "Be…" | Padha nahi jata | **Theek** (sample 5). Browser: 1366, 1144, 1024, 820 aur 390 px |
| 22 | Low | Design | Customer home 320 px | Offer ka text khane ki photo par chadhta hai | Chhote phone par kharab | **Theek** (sample 4). Browser: 320, 360, 390 px, Hindi bhi |

---

# Round 2: gehri jaanch (31 Dec 2026)

Round 1 me jo nahi dekha tha wahi is baar dekha, phir code ko dobara shuru se padha: bahari services ke nakli version (SMS, Google, Razorpay, mail), 2 lakh orders ka database, ek saath 40 log, naya restaurant aur naya rider shuru se approval tak, har andar wala page Hindi me, web apps tablet aur computer par, admin panel phone aur tablet par, aur README se bilkul nayi installation.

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
| 47 | Medium | Design | Sab apps | Halka grey `#8A929D` (3.1:1) aur narangi chip (2.4:1) padhne me kam saaf. Zaroorat 4.5:1 | Kamzor nazar ya dhoop me padha nahi jata | **Theek** (sample 8). Sab rang 4.5 se upar; teeno app ke saare page 320, 360 aur 390 px par naape, kuch nahi kata |
| 48 | Medium | Design | Admin ki tables, tablet (Orders, Customers, Restaurants, Riders, Support) | Table screen se chaudi: 1024 px par 62 px, 900 px par 186 px, 820 px par 26 px, 768 px par 78 px. "Status" aur "Amount" bahar chale jate hain | Rakam aur status dekhne ko khiskana padta hai | **Theek** (sample 9). Browser: 600 se 1366 px tak sab tables poori |
| 49 | Medium | Backend (security) | `routes/auth.ts` Google | Google login usi account me le jata tha jisme kisi ne wahi email sirf likh diya ho | Google ki key lagte hi koi doosre ke account me ja sakta tha | **Theek** (user ki haan, round 4). Test + browser, nakli Google ke saath: sirf juda hua Google account kholta hai, pehli baar mobile number ka code maanga jata hai |
| 50 | Low | Design | Rider: Documents | Likha hai "Take a clear photo", par sirf gallery khulti hai, camera nahi | Pehle photo khinch kar aana padta hai | **Theek** (sample 10). Browser: camera ya gallery, reject, internet band, camera mana. Asli phone par Test nahi ho paya |
| 51 | Low | Backend (security) | `routes/admin.ts` | Admin apna password badle to uske doosre login chalte rehte hain | Password chori hone par badalna kaafi nahi | **Theek.** Test |
| 52 | Medium | Functionality | "Share live location" ka page (`server/public/map.js`) | Internet ek baar toota to "Trying again…" likha aata tha, par dobara koshish hoti hi nahi thi. Page sirf English me tha | Dost ya parivaar ko purani khabar dikhti rehti | **Theek.** Browser: connection aur server lautne par page khud chala; Hindi bhi |
| 53 | Low | UI | Map (tracking page aur apps) | Restaurant ka naam kinare par kat jata tha, nishaan card ke neeche chhip jata tha | Jagah samajh nahi aati | **Theek.** 16 alag naap par sab dikha |
| 54 | Low | UI | Customer: cancel hua order | "View Invoice" button jo kabhi chal nahi sakta, "You saved ₹40", "To Pay"; mana hue order par "0 items" | Lagta hai paisa dena hai | **Theek.** Browser |
| 55 | Low | Logic | Customer: order aur tracking page | Ek restaurant ke mana karne par bhi "Your items from both restaurants will be delivered together"; payment se pehle hi "Waiting for the restaurant" | Galat baat | **Theek.** Browser, 12 halat |
| 56 | High | Backend (payment) | `services/payments.ts` | Paisa kat gaya, par app band ho gayi aur Razorpay ki khabar bhi na aayi, to order 30 minute baad cancel ho jata tha | Paisa diya, khana nahi | **Theek.** Test: band karne se pehle Razorpay se poocha jata hai. Jawab na mile to order band nahi hota |
| 57 | Low | UI | Payment page `/pay` | Hindi app me bhi page English | Samajhne me dikkat | **Theek.** Browser: 6 halat |
| 58 | Low | Backend | Photo upload ki had | Zyada upload par galat message (login wala) | Uljhan | **Theek.** Ghante me 200, apne message ke saath |
| 59 | Low | UI | Admin: Orders ki khoj | Khaane ka hint kata hua: "Order number, customer, phone or rest" | Pata nahi chalta ki restaurant se bhi khoj sakte hain | **Theek.** "Order, customer, phone or restaurant"; 4 chaudaiyon par poora dikha |
| 60 | High | Backend (paisa) | `services/orders.ts` `settle` | Din ka hisaab (settlement) chalte waqt owner paisa nikaale to dono ek doosre ko nahi dekhte | Wahi paisa do baar chala jata hai | **Theek.** Test: purane code par fail, naye par pass |
| 61 | High | Logic | `orders.ts` `answerOffer`, `assignRider` | Rider ke saamne ek offer khula ho aur admin use doosra order de de, to dono mil jate hain | App ek hi order dikhati hai, doosra customer intezaar karta hai | **Theek.** Test + browser: ek waqt par ek hi order |
| 62 | Medium | Backend | `orders.ts` `placeOrder` | Do customer ek saath wahi do restaurants ulti tarteeb me chunein to database atak jata hai | Ek customer ko "Something went wrong" | **Theek.** Test |
| 63 | Medium | Logic | `orders.ts` `placeOrder` | Had wale coupon ka aakhri mauka do log ek saath le lete hain | Had se zyada chhoot | **Theek.** Test |
| 64 | Medium | Logic | `routes/customer.ts` offers | Khatam ho chuke coupon, aur un restaurants ke coupon jo is pate par nahi aate, dono dikhte hain | Lagane par error | **Theek.** Test |
| 65 | Medium | Logic | `orders.ts` `confirmOrder` | Payment page khula ho tab cart me joda khaana payment ke baad mit jata hai | Dobara jodna padta hai | **Theek.** Test |
| 66 | High | Backend | `server/src/app.ts` | Requests ki had internet pate se ginti thi. Mobile internet par bahut log ek hi pate se aate hain | Bheed ke waqt ek doosre ki wajah se sab ruk jate hain | **Theek.** Test: ab har login ki apni ginti |
| 67 | Low | Backend | Rider ke documents ka upload | Koi had nahi thi | Koi server ki disk bhar sakta hai | **Theek.** Ghante me 200 |
| 68 | Medium | Functionality | `orders.ts` `assignRider`, rider app | Admin rider ko order de to rider ko na khabar, na awaaz | Order chupchap pada rehta hai | **Theek.** Test + browser: message, awaaz, "View Order" |
| 69 | Medium | Logic | `packages/mobile/src/Map.tsx` | Rider badalne par map par purane rider ki jagah dikhti rehti hai | Galat doori (0.7 km ki jagah asal me 2.7 km) | **Theek.** Browser |
| 70 | Medium | Functionality | Admin: phone ka khana | Ek ank zyada dabane par pehla ank gir jata hai (`98765432109` se `8765432109`) | Galat number save, owner ya rider login nahi kar pata | **Theek.** Browser: ab `9876543210` |
| 71 | Low | Functionality | Admin dashboard | Lagataar khabar aati rahe to dashboard taaza hi nahi hota | Bheed ke waqt purane number | **Theek.** 5 second me 32 khabar: pehle 0 baar, ab 10 baar taaza hua |
| 72 | Low | Functionality | Cart | Error ke baad bhi hataya hua dish cart me dikhta hai | Uljhan | **Theek.** Browser |
| 73 | Low | UI | Offer ka card | Restaurant ke coupon me kam se kam rakam ho to restaurant ka naam nahi likha | Coupon doosri jagah lagane par error | **Theek.** Likhai me naam juda, look wahi |
| 74 | Low | Functionality | Restaurant: Menu "Reorder" | Khoj ke dauraan sirf mile hue dishes ki tarteeb badalti hai; ek dish mile to button band | Tarteeb galat bachti hai | **Theek.** Browser: hamesha poori category |
| 75 | Medium | Functionality | Admin dashboard ke dabbe | "Delayed", "Pending", "Complaints", "Rider Issues" dabane par saare orders khulte hain | Late order dhundhna mushkil | **Theek.** Browser: dabbe ki ginti aur list barabar (7 = 7, 15 = 15, 2 = 2) |
| 76 | Low | Backend | Admin lists | `?status=constructor` jaise shabd par server error 500 | "Something went wrong" | **Theek.** Test |
| 77 | High | Functionality | `apps/restaurant/src/parts.tsx`, `services/messages.ts` | Ek owner ke do restaurant hon to doosre restaurant ke order ki khabar dabane par "Order not found". Khabar me restaurant ka naam bhi nahi | Accept karne ka samay nikal jata hai, order chhoot jata hai | **Theek.** Test + browser: sahi order khulta hai, khabar me naam, chuna hua restaurant app band karne par bhi yaad |
| 78 | Low | Functionality | Admin: order details | Delivery ke baad rider ka phone "–" | Shikayat aane par rider ko call nahi kar sakte | **Theek.** Test. Customer aur restaurant ko number ab bhi nahi dikhta |
| 79 | Medium | Design | Customer: Home, Search, Offers, restaurant list | Bhara hua cart sirf restaurant ke page se khulta hai | Do restaurants se order banate waqt cart gum lagta hai | **Theek** (sample 12). Browser: Home, Search, Offers aur restaurant ki list; 320, 360, 390 px, Hindi |
| 80 | High | Design | Rider: New Order | 360 × 640 phone par 2 restaurants ke order me "Accept Order" screen ke neeche chhupta hai (320 × 568 par bhi; bade phone par 3 ya 4 restaurants me). Pate bhi alag se likhe hain, kaun sa kiska hai pata nahi chalta | 15 second me order chhoot sakta hai | **Theek** (sample 13). Browser: 4 phone size, 1 se 4 restaurants, button har baar dikha |
| 81 | Medium | Backend | `routes/partner.ts` (Home, Earnings, Analysis), `services/orders.ts` | Kamai ka jod ₹2.14 crore se aage nahi gin sakta tha. ₹2.14 crore se bade order par error 500 | Roz ₹59,000 kamane wale restaurant ka "Yearly" page "Something went wrong" dikhata | **Theek.** 2 test (purane code par fail). ₹3.2 crore ke saal ke saath browser me dekha. ₹1 crore se bade order par saaf jawab |
| 82 | Medium | UI | Restaurant: Home, Earnings, Analysis. Rider: Home. Admin: graph | "Today’s Earnings ₹25,430.50" 360 px par "₹25,43…" dikhta tha. Lambi rakam do line me toot-ti thi. Mahine ke ₹15 lakh se upar graph par "₹3037.0365K". Admin graph me phone par "12 AM" aur "04 AM" chipke the | Kamai galat padhi ja sakti thi | **Theek.** Lambi rakam chhote akshar me poori, graph me gol ank (K, L, Cr). 320 aur 360 px par ₹25,000 roz, ₹32 lakh aur ₹3.2 crore saal ke saath dekha. Aam rakam pehle jaisi |
| 83 | Low | Design | Restaurant: Manage Categories | 320 px phone par "Recommended" jaisa lamba naam beech se toot kar do line me jata hai | Padhne me ajeeb | **Theek** (sample 8). 320 aur 360 px par teeno app ke page English aur Hindi me naape: koi shabd nahi toota |
| 84 | Medium | Backend | `services/orders.ts` `settle`, `routes/partner.ts`, `admin.ts`, `rider.ts` | Kisi ek restaurant ka bina nikala balance ₹2.14 crore se upar jaye to error 500: uska Earnings page, admin ki poori restaurant list aur **sabhi restaurants ka** daily settlement | Ek restaurant ki wajah se kisi ko settlement nahi milta. Bahut kam hoga (jaise bank account na jodne wala bada restaurant) | **Theek.** Test (purane code par fail). Ek payout zyada se zyada ₹2 crore ka, baaki agle settlement me. ₹3 crore ke balance ke saath browser me dekha |

Jaanch me theek nikle: galat payment signature ruka; 3 baar ek saath "Pay" par ek hi payment; ek item 6 baar ek saath jodne par ek hi line; SMS service band ho to saaf message; CSV me formula ka khatra nahi; hold par rakha restaurant apna khula order poora kar sakta hai; ek hi phone number customer aur owner dono ho to roles alag rehte hain.

---

# Round 3: manzoori ke baad (31 Dec 2026)

User ne "IMPLEMENT KARO" likha. Samples 1 se 10, 12 aur 13 app me banaye, har screen ko uske sample ke saath rakh kar milaya, phir naya code dobara padha aur poori app dobara chalayi.

## Kya bana

| Sample | Kya bana | Kaise jaancha |
|---|---|---|
| 1, 3 | Restaurant: order ki list (Design A) aur order ka page | Browser, 320 se 390 px, Hindi bhi: naye se delivery tak, reject, cancel, galat code, do baar dabana, purane order |
| 2 | Restaurant: Earnings (Design B) | Browser, 320 se 390 px: aam data, bahut badi rakam, ₹0, kam balance, bank account nahi, withdrawal; 2 test |
| 4 | Customer: Home (Design A) | Browser, 320 se 760 px, Hindi bhi: login ke saath aur bina login, lambe naam, koi restaurant nahi |
| 5 | Admin: Dashboard (Design B) | Browser, 390 se 1366 px: khaali, aam aur bahut bade number; chaaron role; dabbe ki ginti aur khuli list barabar; test |
| 6 | Loading, khaali aur error screens | Browser: teeno haalat, restaurant Orders aur customer Home |
| 7 | Account delete: customer, restaurant, rider, web link | Browser: chalu order, haath ka cash, baaki paisa, galat code; 6 test |
| 8 | Gehre rang, badi likhai | Teeno app ke saare page naape: 320, 360, 390 px, English aur Hindi |
| 9 | Admin ki tables tablet par | Browser: 600 se 1366 px |
| 10 | Camera ya gallery, har document ki haalat | Browser: 320, 360, 390 px, Hindi bhi; internet band, camera mana, server ka inkaar |
| 12 | Cart ki patti Home, Search, Offers aur restaurant list par | Browser: 320, 360, 390 px, Hindi |
| 13 | Rider: naya order, dono button neeche tike | Browser: 4 phone size, 1 se 4 restaurants |

Aakhir me: naye apps se poora order (galat code, double tap, rating, admin tak) pass; purane apps (`492c159`) naye server ke saath poora order pass; 80 me se 80 test pass.

**Trial ka update, pehle yahin chala kar dekha:** purane version (`492c159`) se sample data aur ek chalu order banaya, phir usi database par naya version Render wali hi commands aur Node 22.18.0 ke saath chalaya. Data wahi raha, purane login chalte rahe, purane version par shuru hua order naye par deliver hua, phone ke teeno updates bane aur unka code APK 1.0.3 ke engine se mel khata hai. Asli trial server ko haath nahi lagaya. Update ke baad admin ko purane atke hue orders ke liye ek-ek baar "No rider found" ki khabar aayegi, ye sahi hai.

## Sample se chhote farak

- **1, 3 Orders:** Accept ke baad order par "Accepted" aur button "Mark as Preparing" aata hai, phir "Mark as Ready". Ye kadam app me pehle se tha, sample me nahi dikhaya tha. "New order received!" aur "Order Summary" ke dabbe hat gaye; "View report" ab Done tab me "Report of the last 7 days" link hai. Call ka button sirf order ke page par hai. Rider se chat doosra gol button hai. Pata, map, gaadi aur status "Address and order status" dabane par khulte hain. Order ke page par neeche ki tab patti nahi hai, uski jagah tike hue button hain.
- **2 Earnings:** "Today", "This week", "Settlement information" aur "Need help" ke dabbe hat gaye, jaisa sample me tha. "it reaches your bank" ki jagah "it goes to your bank", kyunki bank me pahunchne ka samay bank par hai.
- **4 Home:** Kai offer hon to side me khiskaye ja sakte hain. Bina login wale ko "Sign in" dikhta hai. "Offers for you" wali doosri list hat gayi, sab offers "Offers" tab me hain. Search aur restaurant list ke card purane hi hain.
- **5 Dashboard:** Tareekh ke saath city, ghanti, poori screen aur account ke button upar rahe. Revenue ka graph, 7 ya 30 din ka chunav aur gol graph hat gaye, ye sab "Reports & Analytics" me hain. "Recent Activities" ab naam ke menu me hai. Ginti 0 ho to dabba safed aur "All good". Har role ko sirf wahi dabbe dikhte hain jo wo khol sakta hai.
- **7 Account delete:** Kam se kam withdrawal se chhoti rakam bhi account band karte waqt bank me jati hai. Support ke message, chat aur review ki likhai hat jati hai, star rehte hain. Bill bina naam ke rehte hain. Trial server ke sample account delete nahi hote.
- **9 Tablet:** Chhote tablet par kai restaurant ke naam do line me aate hain.
- **10 Documents:** Computer par file ki window seedhe khulti hai (wahan camera ka chunav nahi).

## Issues (round 3)

| # | Priority | Type | File / screen | Kya dikkat aur vajah | User par asar | Status |
|---|---|---|---|---|---|---|
| 85 | Medium | Logic | Restaurant: order ka page | Khana bante waqt "Reject Order" dikhta tha, par server hamesha mana karta tha | Khana khatam ho jaye to restaurant order chhod nahi sakta tha | **Theek.** Test + browser: rider ke pahunchne tak reject ho sakta hai |
| 86 | Low | UI | Restaurant: poore ho chuke order | Purane din ke order par sirf samay tha, tareekh nahi | Kis din ka order hai, pata nahi | **Theek.** Browser |
| 87 | Medium | Backend (security) | `routes/partner.ts` | Jis restaurant ne apna hissa mana kar diya, use bhi customer ka phone aur rider ki jaankari milti rehti thi | Niji jaankari bina zaroorat bahar | **Theek.** Test |
| 88 | Medium | Logic | Restaurant: Orders | Khule order me sabse naya upar aata tha, aur ek baar me sirf 30 | Bheed me sabse zaroori order neeche dab jata | **Theek.** Test: sabse kam samay wala upar, saare khule order ek saath |
| 89 | Low | Logic | Restaurant: Transactions | List samay ke hisaab se nahi lagi thi | Hisaab milana mushkil | **Theek.** Test |
| 90 | Medium | Logic | Admin: Dashboard | Aaj ab tak ki tulna kal ke poore din se hoti thi. "Delayed" me deliver ho chuke order bhi gine jate the | Subah hamesha ghata dikhta, late order ki ginti galat | **Theek.** Test: kal ke usi samay tak ki tulna |
| 91 | Low | UI | Customer: deliver hua order | "We hope you enjoyed your food" Hindi me bhi English rehta tha | Adhuri Hindi | **Theek.** Browser |
| 92 | Medium | Logic | `services/orders.ts` | Theek usi pal hold par rakhe gaye restaurant ko bhi naya order mil sakta tha | Order jise koi nahi banayega | **Theek.** Test |
| 93 | Low | Functionality | Web app: Google login | Google ka jawab der se aaye to login page par hi atka rehta tha (code padh kar mila) | Dobara login karna padta | Theek kiya. Asli Google ke bina: Test nahi ho paya |
| 94 | High | Backend (security) | Photo upload, `services/photo.ts` | Phone apni photo me khinchne ki jagah (GPS), samay aur phone ka naam chhupa kar likhta hai. Android app se bheji photo isi tarah khule folder me rakhi jati thi | Koi bhi photo download karke ghar ki jagah nikal sakta tha | **Theek.** Test: 13 tarah ki photo, aur asli upload. Pehle se rakhi photos waisi hi hain, faisla chahiye. Asli phone par Test nahi ho paya |
| 95 | Medium | Functionality | Rider: Documents (Android) | Kaagaz ki photo hamesha 4:3 me kat jati thi | Kinare kat jate, document reject ho sakta tha | **Theek** (sample 10). Android emulator: licence ki photo camera se bina kaate gayi (Round 5) |
| 96 | Low | Functionality | Photo wale form | Photo jaate waqt "Save" dabane par kuch nahi hota tha, message bhi nahi | Lagta hai button kharab hai | **Theek.** Browser |
| 97 | Low | UI | Sab apps | Khuli sheet ke peeche message chhup jata tha; sawaal ka dabba sheet ke neeche khul sakta tha | Error dikhta hi nahi | **Theek.** Browser |
| 98 | Medium | Logic | Restaurant: Home, Earnings | Aaj ab tak ki kamai kal ke poore din se, aur chalu hafta, mahina, saal pichhle poore wale se milaya jata tha | Har subah ghata dikhta tha | **Theek.** Test (purane code par fail) |
| 99 | Low | UI | Admin: Orders ki table | Ek order me kai lambe naam wale restaurant hon to table 768 px par 53 px aur 1024 px par 37 px chaudi | "Amount" kinare par kat jata | **Theek.** Browser |
| 100 | Low | Functionality | Restaurant: Orders | Purane order load hote waqt "Accept" aur "Reject" dabane par kuch nahi hota tha | Naya order lene me der | **Theek.** Browser |
| 101 | Low | UI | Restaurant: Earnings | "Nothing is sent when the balance is below the smallest amount" likha tha. Asal me har rakam jati hai | Galat jaankari | **Theek.** Galat vaakya hat gaya |
| 102 | Low | Functionality | Restaurant: Orders | Ek kadam ke baad agla button usi jagah aata hai, isliye do baar jaldi dabane par order ek kadam aage nikal sakta tha | "Accept" ke saath "Preparing" bhi | **Theek.** Browser: 0.8 second tak doosra tap nahi ginta |
| 103 | Low | Design | Teeno app, internet band | "No internet connection" wali patti page ka title aur upar ke button aadhe dhak deti thi | Title padha nahi jata tha | **Theek** (sample 14, round 4). Browser: teeno app ke andar ke pages, login, chalu order ke har kadam; 390, 360 aur 320 px, Hindi bhi |

---

# Round 4: sample 11, sample 14 aur issue 49 (31 Dec 2026)

User ne likha: "haan, teeno bana do". Teeno bane, asli app sample se milayi, phir naya code dobara padha. Isi me 104 se 107 mile aur thik hue.

## Kya bana

| Kaam | Ab kya hota hai | Kaise jaancha |
|---|---|---|
| Sample 11 | Restaurant ka login code bhi 6 ank ka, jaise customer aur rider ka | Browser 390 px English aur 320 px Hindi: sahi code, galat code, 4 ank likhne par kuch nahi jata. Tasveer sample jaisi |
| Purani restaurant app | Trial server use 4 ank ka code (`1234`) deta hai jab tak wo update na ho | Purane version (`492c159`) ki teeno apps, naye server ke saath: login chala. Nayi app purane server ke saath: 4 dabbe dikhte hain aur login chalta hai (agar kabhi Render par purane version par lautna pade) |
| Sample 14 | Internet band hone par poora page patti ke neeche khisak jata hai | Browser, internet band karke: teeno app ke andar ke page (390 px English, 320 px Hindi), login aur code page, aur chalu order ke har kadam (360 × 640: rider, tracking, chat). Patti ke neeche ek bhi likhai ya button nahi. Jaanch khud bhi parkhi: page jaan kar upar kiya to usne pakda |
| Issue 49 | Google sirf usi account ko kholta hai jisse wo juda ho. Email pehle se kisi account me likha ho to app ek baar us account ke mobile number se login karwati hai, phir Google jud jata hai | Test, customer aur restaurant dono ke liye: galat saboot, doosre number ka account, wahi saboot do baar, email baad me badalna, block account, admin. Browser me nakli Google ke saath, English aur Hindi: jodna, agli baar sirf Google se login, doosre number se login (nahi judta, saaf message) |

## Ek faisla jo maine khud liya

4 ank ka code sirf trial aur test server bhejta hai. Purani apps me sirf trial server ka pata likha hai, isliye asli (live) server par koi purani app hai hi nahi. Live server bhi 4 ank ka code deta to koi bhi use maang kar andaza laga sakta tha, aur 6 ank ka fayda khatam ho jata.

## Issues (round 4)

| # | Priority | Type | File / screen | Kya dikkat aur vajah | User par asar | Status |
|---|---|---|---|---|---|---|
| 104 | Low | Functionality | `packages/mobile/src/api.ts` `saveSession` | Login se pehle chuni hui Hindi server tak nahi pahunchti thi: app use naye login se pehle bhej deti thi, server mana kar deta tha | App Hindi me, par khabrein English me | **Theek.** Browser + database: teeno app me login ke baad server par Hindi |
| 105 | Medium | Functionality | `packages/mobile/src/hooks.ts` | Bina internet wali patti tabhi aati thi jab koi button dabane par request fail ho. Live connection tootne par kuch nahi hota tha | "Menu" ya "More" par khade restaurant ko pata nahi chalta ki naye order nahi aa rahe | **Theek.** Browser: internet band aur server band, dono me teeno app par 0.1 second me patti. Pehle restaurant aur customer me 20 second tak nahi aayi. App peeche (background) ho to jaanch nahi hoti, isliye wapas aane par patti galti se nahi chamakti |
| 106 | Low | Logic | Restaurant: Home, "New Orders" (`routes/partner.ts`) | Sabse naye 3 order dikhte the. Sabse kam samay wala neeche chhoot jata tha | Zaroori order Home par nahi dikhta | **Theek.** Test (purane code par fail) + browser: sabse kam samay wala upar, jaise Orders me |
| 107 | Low | Backend, UI | Kai jagah | Naye restaurant ka code kisi purane se mil jaye to error; na milne wale support request par bhi "ok"; barabar kamai par "You earned 0% more"; rating ke sitaron ka naam screen reader me dono restaurants ke liye ek jaisa; Hindi me restaurant ke menu ka "Reorder" (kram badlein) "phir order karein" likha aata tha | Chhoti galtiyan | **Theek.** Test, database aur browser |

Aakhir me, isi code par: 82 me se 82 test pass; type check saaf; naye apps se poora order (galat code, double tap, rating, admin tak) pass; teeno app ke 81 page English (360 aur 390 px) aur 81 page Hindi (320 px), admin ke 14 page: kuch kata ya toota nahi.

**Trial ka update dobara aazmaya** (Render wali build aur start command, purane version ke data par, isi computer par): 401 orders waise hi rahe, teeno phone update bane aur APK 1.0.3 ke engine se mel khate hain, purani restaurant app `1234` se aur nayi `123456` se login hui. Asli trial server ko haath nahi lagaya.

---

# Round 5: phone me update nahi aaya, aur asli Android app ki jaanch (1 Jan 2027)

User ne likha: "3 no application me abhi bhi update nahi aya hai".

## Vajah

Kami app me nahi hai. Trial server naya hua hi nahi.

| Kya | Kab bana |
|---|---|
| Trial server par chal raha version (`de41c42`) aur uske paas pada update | 29 Dec 2026, raat 9:55 baje |
| Phone me padi APK 1.0.3 | 29 Dec 2026, raat 10:42 se 10:59 baje |
| Trial branch ka naya code (`7fb50dd`) | 1 Jan 2027, subah 6:44 baje |

Server ke paas jo update hai wo phone wali app se bhi purana hai, isliye app sahi hi kuch nahi dikhati. Server 1 Jan ko dopahar 12:19 baje tak nahi badla tha: "Manual Deploy" ya to dabaya nahi gaya, ya safal nahi hua. Trial server ko sirf dekha hai, badla kuch nahi.

## Saboot ki update ka raasta theek hai

Ye sab mere apne local server par hua, jise emulator "trial server" samajh raha tha:

1. Render jaisa build (wahi command, Node 22.18.0) bina error bana.
2. Update ki 52 me se 52 files teeno app ke liye sahi download hui.
3. `downloads/` wali asli APK 1.0.3, Android 7.0 emulator par: teeno app ne update khud dhoondha, "New version is ready" dikhaya, "Restart now" se naya version chala. "Later" dabane par agli baar kholte hi naya version chala. Login aur chalu order bane rahe.
4. Aage ke deploy bhi aazmaye (issue 118): wahi commit dobara deploy karna, download beech me tootna, purane code par wapas jaana, aur sirf docs badalna. Ab phone charon me sahi chalta hai.
5. Aakhri code par phir se: teeno app ka data mita kar APK 1.0.3 ko naya jaisa kiya. Teeno ne aakhri version liya aur us par chali.
6. Deploy se trial ka data nahi mitega: 29 Dec wale version ke banaye database par naya version chalaya. 26 users aur 402 orders bane rahe, purane login se 52 page khule, aur purane version par diya order naye version par deliver hua. Purani restaurant app (4 ank wala code) bhi login karti hai.

**Phone me kaise pehchanein:** app me Settings ki aakhri line "App version of ..." dekhein. 29 Dec dikhe to purana version hai, naye update ke baad nayi tareekh dikhegi. Ye line ho hi nahi to purani APK lagi hai: `downloads/` se 1.0.3 daalein.

## Asli Android app me kya chala kar dekha

| App | Kya kiya |
|---|---|
| Teeno | Phone ke keyboard se login aur OTP, logout, dobara login, app band karke kholna, update lena |
| Customer | Paanchon tab, restaurant, item, cart, delivery instructions, order lagana, apni wajah likh kar cancel karna, tracking map, pata likhna, copy aur share, profile photo, support chat, naya account banana aur delete karna (galat code bhi), phone ka Back button, Hindi |
| Restaurant | Paanchon tab, order ka page aur map, call button, "Reject" ka sawaal, pickup code, dish ki photo, nayi dish jodna, Analysis, bina internet wali patti, phone ka Back button |
| Rider | Document ki photo, naya order apne aap aana, lena, restaurant pahunchna, pickup, delivery code (galat aur sahi), poora karna, location ki ijazat dena aur mana karna |

Nahi ho paya: asli phone, Android 7.0 ke alawa koi version, asli GPS jagah (emulator me Google Play services nahi hai), map ki tasveer, asli SMS, Google aur WhatsApp login, online payment.

## Issues (round 5)

Ye kamiyan browser me dikhti hi nahi, isliye pehle nahi mili.

| # | Priority | Type | File / screen | Kya dikkat aur vajah | User par asar | Status |
|---|---|---|---|---|---|---|
| 108 | High | Functionality | `packages/mobile/src/api.ts` `upload` | Phone ki app se ek bhi photo server tak nahi jati thi. Phone ka `fetch` asli file maangta hai, app use sirf file ka pata de rahi thi | Logo, dish, profile aur rider ke documents phone se nahi ja sakte the. Naye rider ka approval atak jata | **Theek.** Android app: profile photo (camera, kaatna), dish ki photo (gallery) aur rider ka licence server tak pahunche |
| 109 | Medium | Functionality | `packages/mobile/src/api.ts` `api` | Bhejne me koi bhi galti ho, app "No internet connection" bolti thi | Asli vajah chhup jati, user internet dhoondhta rehta | **Theek.** Ab sirf network ki galti ko internet ki galti kaha jata hai |
| 110 | Medium | Functionality | `packages/mobile/src/updates.ts` | Update aate waqt koi aur sawaal khula ho to "New version is ready" dikhta hi nahi tha | Update aa kar bhi pata nahi chalta | **Theek.** Android app: "Log out?" khula tha, use band karte hi update wala sawaal aaya |
| 111 | High | Functionality | Neeche se khulne wale box: restaurant ka pickup code, "Delivery instructions" | Keyboard khud nahi khulta tha. Android 7 par khane ko chhoone se bhi nahi | Restaurant pickup code likh hi nahi pata, order wahin ruk jata | **Theek.** Android app: keyboard khud khulta hai, aur band karke dobara chhoone par bhi |
| 112 | Medium | UI | Restaurant ke form ("Add New Item"), rider ka delivery OTP, apni wajah likhne wala box | Chhoti screen par keyboard ke peeche Save button, OTP ke dabbe ya box ke button chhup jate the | Keyboard band kiye bina kaam poora nahi hota | **Theek.** Teeno jagah Android app me dekha |
| 113 | Medium | UI | Rider login, Documents, account delete, restaurant ka order page aur Analysis, customer ka restaurant page | Page ka aakhri hissa phone ke apne buttons ke peeche reh jata tha | Aakhri line, card ya button nahi dikhta | **Theek.** Android app |
| 114 | Medium | UI | Kai pages | Phone ki ghadi aur battery safed page par safed thi. Scroll karne par likhai ghadi ke peeche chali jati thi | Samay nahi dikhta, likhai gad-mad | **Theek.** Ghadi ke peeche page ke rang ki patti rehti hai |
| 115 | Medium | Functionality | `server/public/map.js` | Map ki file nayi likhai me thi. Jis phone ka WebView kabhi update nahi hua, wahan map poora khali aata tha | Rider ko raasta aur customer ko tracking nahi dikhti | **Theek.** Chromium 51 wale WebView me nishaan, raasta aur naam dikhe |
| 116 | Low | Functionality | Customer aur rider ka OTP page, restaurant ka pickup code | Keyboard ka ✓ dabane par kuch nahi hota tha | Ek fizool kadam | **Theek.** Android app, aur browser me Enter se |
| 117 | Low | UI | Rider ka kaam wala page, "Order Placed" | Agla kadam page ke beech se khulta tha, naam aur pata upar chhup jate the. 360 px par "Confirmed" do line me toot jata tha | Chhoti pareshani | **Theek.** Android app |
| 118 | Medium | Backend | `scripts/build-updates.mjs`, `routes/updates.ts` | Har build me app ki code file andar se thodi badal jati hai, par uska naam wahi rehta tha, aur server phone se kehta tha "ye file kabhi nahi badlegi". Phone apni purani copy utha kar naye update ko mana kar deta tha | Update chup-chaap fail: purane code par wapas jaane wala deploy phone tak nahi pahunchta, beech me toota download dobara deploy ke baad atak jata, aur app ka code na badla ho tab bhi phone har baar bekaar koshish karta | **Theek.** File ka naam ab uske content se banta hai, aur update ki pehchaan app ke code se. Android app: teeno jo isi wajah se atke the, nikal gaye. Toota download aur purane code par wapas jaana bhi chala. App ka code na badla ho to phone ko kuch nahi jata |
| 119 | Low | Functionality | `packages/mobile/src/api.ts`, `updates.ts` | Server neend se uthte ya dobara chalu hote waqt Render khud 502 deta hai. App is jawab par dobara koshish nahi karti | Page "This could not be loaded" dikhata hai aur "Try again" dabana padta hai. Naya update bhi app dobara kholne par hi dhoondha jata hai | **Khula.** Trial server par 1 Jan, dopahar 12:18 baje dekha: 3 baar 502, 25 second baad theek. App ka bartaav code padh kar likha hai, chala kar nahi. Sudhar: sirf padhne wali request (GET) ko 502, 503 aur 504 par, 75 second ki maujooda seema tak, thodi-thodi der me dobara bhejna |

Aakhir me, isi code par: 82 me se 82 test pass, type check saaf, charon web apps bane, browser me do restaurants ka poora order (galat code, double tap, rating, admin tak) pass. Purane aur naye web version ke 154 page ki tasveerein mila kar dekhi (78 English 390 px, 76 Hindi 360 px): look nahi badla.

## Look ki chhoti baatein (bina sample ke nahi chhui)

Sirf chhoti screen (360 px) par: rider ke Home par upar ke do card alag unchai ke hain; rider login me "Mobile number" ka halka likha hua kat jata hai; customer login me keyboard khulne par "Continue" aadha chhup jata hai (keyboard ka ✓ chalta hai).
