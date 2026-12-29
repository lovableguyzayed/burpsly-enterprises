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
13. Hindi and English can be switched in Settings of each app. Names and menu text appear as entered.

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
