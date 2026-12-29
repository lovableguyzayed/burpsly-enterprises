# Assumptions

Decisions made where the screenshots or document do not give an answer. Items marked **Confirm** affect money or legal matters; all of those values are settings, not fixed code.

## Product
1. Screenshots win over the analysis document. All conflicts are listed in `docs/SCREEN_INVENTORY.md`.
2. The brand is "Burpsly" everywhere; "GreenBite" is an old name. "GreenPoints" stays as the points name.
3. Screens that visible buttons lead to are built in the same style, with only what the label promises.
4. Partner and rider accounts are created by an admin, because no registration screen exists. An unknown number is told to contact support.
5. One owner can have several outlets (outlet picker in B4). Staff accounts are not included, because no screen shows them.
6. One order has these numbers: #SHC + 9 digits for the customer, #12345 for the rider, the same number as #ORD12345 for admin, and a short running number (#1091) per restaurant part. All can be searched by admin.
7. The pickup code appears on the rider's Confirm Pickup screen. "Order Picked" works after the restaurant verifies it. This is one small addition to C6.
8. The customer sees the delivery OTP on Track Order and Order Details, and gets it by SMS. This is a small addition to A11 and A13.
9. "On the way" means the rider is collecting; "Out for delivery" means all food is collected.
10. The customer can cancel until the first pickup.
11. A restaurant has 6 minutes to accept, then its part is rejected automatically.
12. "Share live location" shares a tracking link that stops working after delivery.
13. Hindi and English can be switched in Settings of each app. Names and menu text appear as entered. The admin panel is in English only.

## Money
14. **Confirm:** cancelling before pickup gives a full refund.
15. **Confirm:** commission is 10% of the item total. B11 shows ₹30 on a ₹320 order, which fits no exact simple rule.
16. **Confirm:** the delivery fee paid by the customer is credited to the restaurant, as B11 shows, and the platform pays the rider.
17. **Confirm:** rider earning is ₹16 + ₹5 per km, which gives the ₹45 for 5.8 km shown in C3 and C4.
18. **Confirm:** 100 GreenPoints become a ₹25 coupon; a referral gives 50 points to both people after the first delivered order.
19. The platform pays for platform coupons; the restaurant pays for its own.
20. Withdrawals and settlements are recorded and marked paid by Finance with a reference number. No bank transfer happens automatically.
21. Card and UPI details are entered on Razorpay's own screen and never stored by Burpsly.

## Design and legal
22. Food, restaurant and people pictures are cut from the screenshots and used only as sample data.
23. The iPhone status bar and home indicator in the screenshots are part of the phone and are not drawn by the app.
24. **Confirm:** PCI DSS, RuPay, UPI and Google Pay marks belong to other parties. Permission to show them must be checked before launch.
25. Terms and Privacy pages contain a draft that needs a lawyer's review.
26. The apps are drawn for a 430 px wide phone, and text is 10-15% larger than a strict scale of the screenshots, so that it stays readable. Phones narrower than 380 px get slightly smaller text. Wide screens centre the content at 680 px.
27. The font is Inter, the closest free font. Hindi uses Noto Sans Devanagari or the Hindi font of the phone.
28. The green outlined splash logo exists only inside the screenshots, so it was cut from there. The other logos are your files with the white corners made transparent. Better files needed: SVG or transparent PNG.
29. C7 says "Call Restaumer"; the app says "Call Customer". Other misspellings are listed in `docs/SCREEN_INVENTORY.md`.
30. The rider's customer and OTP screens show "Collect ₹x in cash" for cash orders, because the rider needs the amount.
31. The restaurant's More page has two extra rows, Offers and Ratings, because "Create Offer" and the ratings need a permanent place.
32. Arrows on the admin dashboard are coloured by meaning: fewer cancelled orders is green. The colours in the screenshot contradict each other.
33. The "Today" lists on the dashboard charts offer Today, Last 7 days and Last 30 days.
34. Footers show the current year, not 2024.
35. The public website has no screenshot. It uses the colours, logo and pictures of the apps, and describes only functions that exist. Its contact form creates a request in Support & Disputes.
- Launcher icons show only the "b" symbol with its speed lines, cut out of the supplied logo files. The words are too small to read at icon size. Chosen by the owner.

## Known limits
- Notifications arrive only while an app is open. Push to a closed app needs a Firebase account and is not built.
- The rider's position is sent only while the rider app is open.
- The server must run as one process: request limits and short-lived links are kept in memory.
- SMS, Razorpay, Google, WhatsApp and reset mails were never tested with real accounts.
- No iPhone build was made.
- App updates over the air are protected by HTTPS, not by an extra signature. Whoever controls the server controls the app code.
