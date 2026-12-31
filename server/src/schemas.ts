import { z } from 'zod';
import { realDay } from './lib.ts';

const text = (max: number, what: string, min = 1) => z.string({ error: `Please enter ${what}` }).trim().min(min, `Please enter ${what}`).max(max, `Please shorten ${what}`);
const opt = (max: number) => z.string().trim().max(max, 'This text is too long').default('');
export const id = z.coerce.number().int().positive();
export const phone = z.string({ error: 'Please enter your mobile number' }).trim().regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit mobile number');
export const email = z.string().trim().toLowerCase().max(120).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please enter a valid email');
const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Please enter a valid 6-digit PIN code');
const money = (what: string) => z.coerce.number({ error: `Please enter ${what}` }).int(`Please check ${what}`).min(0, `Please check ${what}`).max(100_000_00, `Please check ${what}`);
const lat = z.coerce.number().min(-90).max(90), lng = z.coerce.number().min(-180).max(180);
const file = z.string().regex(/^\/uploads\/[\w.-]+$/, 'Please upload the photo again');
const reason = text(200, 'a reason');
const password = z.string().min(12, 'The password must have at least 12 characters').max(200);

export const schemas = {
  /** digits: the app shows a code of 6 digits. Older restaurant apps do not send it and have only 4 boxes. */
  otp: z.object({ phone, role: z.enum(['customer', 'owner', 'rider']), channel: z.enum(['sms', 'whatsapp']).default('sms'), digits: z.literal(6).optional() }),
  verify: z.object({ phone, role: z.enum(['customer', 'owner', 'rider']), code: z.string().regex(/^\d{4}(\d{2})?$/, 'Please enter the full OTP'), google: z.object({ code: z.string().max(100), verifier: z.string().max(100) }).optional() }),
  profile: z.object({ name: text(60, 'your name'), email: z.union([email, z.literal('').transform(() => null), z.null()]).optional(), photo: file.nullish(), referral: z.string().trim().toUpperCase().max(12).optional() }),
  prefs: z.object({ language: z.enum(['en', 'hi']).optional(), notify: z.object({ orders: z.boolean(), offers: z.boolean() }).optional() }),
  address: z.object({ label: text(20, 'a name for this address'), line: text(160, 'the address'), city: text(60, 'the city'), state: opt(60), pincode, lat, lng, is_default: z.boolean().default(false) }),
  method: z.object({ type: z.enum(['upi', 'card', 'wallet', 'cod']), label: text(40, 'a name') }),
  cartItem: z.object({ itemId: id, optionIds: z.array(id).max(30).default([]), note: opt(150), qty: z.coerce.number().int().min(1).max(20) }),
  qty: z.object({ qty: z.coerce.number().int().min(0).max(20, 'You can add up to 20') }),
  place: z.object({ addressId: id, paymentMethodId: id, instructions: opt(200), expectedTotal: z.coerce.number().int() }),
  reason: z.object({ reason }),
  rating: z.object({
    overall: z.number({ error: 'Please rate your overall experience' }).int().min(1, 'Please rate your overall experience').max(5), rider: z.number().int().min(1).max(5).nullish(), comment: opt(500),
    restaurants: z.array(z.object({ restaurantId: id, food: z.number().int().min(1).max(5).nullish(), packaging: z.number().int().min(1).max(5).nullish() })).default([]),
  }),
  ticket: z.object({ subject: text(100, 'a subject'), body: text(1000, 'your message'), orderId: id.nullish(), kind: z.enum(['help', 'complaint', 'feedback']).default('help') }),
  publicTicket: z.object({ phone, body: text(1000, 'your message'), role: z.enum(['customer', 'owner', 'rider']), topic: z.enum(['Help with login', 'Join as a restaurant', 'Join as a rider', 'Question']).default('Help with login') }),
  message: z.object({ body: text(1000, 'a message') }),
  category: z.object({ name: text(40, 'a category name'), description: opt(100), photo: file.nullish() }),
  item: z.object({
    category_id: id, name: text(60, 'the item name'), description: opt(200), subtitle: opt(60), photos: z.array(file).max(4).default([]),
    price: z.coerce.number({ error: 'Please enter the price' }).int().min(100, 'The price must be at least ₹1').max(100_000_00, 'Please check the price'),
    prep_minutes: z.coerce.number({ error: 'Please enter the preparation time' }).int().min(1, 'Preparation time must be 1 to 180 minutes').max(180, 'Preparation time must be 1 to 180 minutes'),
    is_veg: z.boolean({ error: 'Please choose Veg or Non-Veg' }), active: z.boolean().default(true), highlighted: z.boolean().default(false),
    groups: z.array(z.object({ name: text(40, 'the option group name'), required: z.boolean().default(false), multiple: z.boolean().default(false),
      options: z.array(z.object({ name: text(40, 'the option name'), price: money('the option price') })).min(1, 'Add at least one option').max(20) })).max(10).default([]),
  }),
  order: z.object({ ids: z.array(id).max(500) }),
  outletProfile: z.object({ name: text(60, 'the restaurant name'), phone, description: opt(200), cuisines: z.array(z.string().trim().min(1).max(30)).min(1, 'Add at least one cuisine').max(8), logo: file.nullish(), cover: file.nullish(), cost_for_one: money('the cost for one'), pure_veg: z.boolean().default(false) }),
  hours: z.object({ hours: z.array(z.object({ day: z.number().int().min(0).max(6), opens: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30'), closes: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 22:30'), closed: z.boolean() })).length(7) }),
  delivery: z.object({ radius_km: z.coerce.number().min(1, 'The radius must be 1 to 30 km').max(30, 'The radius must be 1 to 30 km'), delivery_fee: money('the delivery fee'), free_above: money('the free delivery amount').nullable(), packaging_fee: money('the packaging fee') }),
  outletAddress: z.object({ address: text(160, 'the address'), city: text(60, 'the city'), state: opt(60), pincode, lat, lng }),
  tax: z.object({
    legal_name: text(100, 'the legal name'),
    gstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, 'Please enter a valid 15-character GSTIN'),
    pan: z.string().trim().toUpperCase().regex(/^([A-Z]{5}\d{4}[A-Z])?$/, 'Please enter a valid PAN'),
    fssai: z.string().trim().regex(/^(\d{14})?$/, 'Please enter a valid 14-digit FSSAI number'),
  }),
  bank: z.discriminatedUnion('type', [
    z.object({ type: z.literal('bank'), holder: text(80, 'the account holder name'), account_no: z.string().trim().regex(/^\d{9,18}$/, 'Please enter a valid account number'), ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Please enter a valid IFSC'), is_default: z.boolean().default(false) }),
    z.object({ type: z.literal('upi'), upi_id: z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Please enter a valid UPI ID'), is_default: z.boolean().default(false) }),
  ]),
  withdraw: z.object({ amount: z.coerce.number({ error: 'Please enter an amount' }).int().positive('Please enter an amount').max(2_000_000_000, 'You can withdraw at most ₹2 crore at a time'), bank_account_id: id }),
  coupon: z.object({
    code: z.string({ error: 'Please enter a code' }).trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'The code must have 3 to 20 letters or numbers'), title: text(60, 'a title'),
    type: z.enum(['FLAT', 'PERCENT', 'FREE_DELIVERY']), value: money('the value').default(0), max_discount: money('the highest discount').nullish(), min_order: money('the lowest order').default(0),
    first_order: z.boolean().default(false), usage_limit: z.coerce.number().int().positive().nullish(), per_user_limit: z.coerce.number().int().min(1).max(100).default(1),
    ends_at: z.string().refine((s) => realDay(s.slice(0, 10)), 'Use a date like 2026-12-31').nullish(), active: z.boolean().default(true), restaurant_id: id.nullish(),
  }).refine((c) => c.type !== 'PERCENT' || (c.value >= 1 && c.value <= 100), 'The percentage must be 1 to 100').refine((c) => c.type !== 'FLAT' || c.value > 0, 'Please enter the discount'),
  location: z.object({ lat, lng }),
  online: z.object({ online: z.boolean() }),
  code4: z.object({ code: z.string().regex(/^\d{4}$/, 'Please enter the 4-digit OTP') }),
  code6: z.object({ code: z.string({ error: 'Please enter the full OTP' }).regex(/^\d{6}$/, 'Please enter the full OTP') }),
  vehicle: z.object({ vehicle: z.enum(['Bike', 'Scooter', 'Bicycle']), plate: z.string().trim().toUpperCase().max(15).default(''), city: opt(60) }).refine((v) => v.vehicle === 'Bicycle' || v.plate.length >= 6, 'Please enter the vehicle number'),
  adminLogin: z.object({ login: text(120, 'your email or username'), password: z.string({ error: 'Please enter your password' }).min(1, 'Please enter your password').max(200), remember: z.boolean().default(false) }),
  reset: z.object({ token: z.string().min(20), password }),
  admin: z.object({ name: text(60, 'a name'), email, username: z.string().trim().regex(/^[\w.-]{3,30}$/, 'The username must have 3 to 30 letters or numbers'), role: z.enum(['super_admin', 'ops', 'finance', 'support']), active: z.boolean().default(true), password: password.or(z.literal('')).optional() }),
  rider: z.object({ name: text(60, 'a name'), phone, email: z.union([email, z.literal('').transform(() => null), z.null()]).optional(), vehicle: z.enum(['Bike', 'Scooter', 'Bicycle']), plate: z.string().trim().toUpperCase().max(15).default(''), city: opt(60), verified: z.boolean().default(false), blocked: z.boolean().default(false) }),
  restaurant: z.object({ owner_name: text(60, 'the owner name'), owner_phone: phone, name: text(60, 'the restaurant name'), phone, address: text(160, 'the address'), city: text(60, 'the city'), state: opt(60), pincode, lat, lng, cuisines: z.array(z.string().trim().min(1)).min(1, 'Add at least one cuisine'), approved: z.boolean().default(false), commission_pct: z.coerce.number().min(0).max(50).nullish() }),
  campaign: z.object({ audience: z.enum(['customer', 'owner', 'rider']), title: text(80, 'a title'), body: text(300, 'a message') }),
};
