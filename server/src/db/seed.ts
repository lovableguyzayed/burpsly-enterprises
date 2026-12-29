// Creates the first admin and SAMPLE DATA. Every person, phone number, restaurant, order and review below is invented.
// "npm run db:seed -- --admin-only" creates only the admin.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config.ts';
import { digits, hashPassword, roadKm, token } from '../lib.ts';
import { calculateBill, eta, restaurantEarning, riderFee } from '../services/pricing.ts';
import { many, one, pool } from './pool.ts';

export async function seedAdmin(email: string, password: string) {
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must have at least 12 characters');
  await pool.query(`insert into admins (name, email, username, password_hash, role) values ('Admin User',$1,'admin',$2,'super_admin') on conflict do nothing`, [email.toLowerCase(), await hashPassword(password)]);
}

const pic = (name: string) => `/uploads/sample-${name}.jpg`;
type Item = [name: string, description: string, price: number, veg: boolean, photo: string | null, subtitle?: string, minutes?: number];
type Rest = { owner: [string, string]; name: string; code: string; phone: string; logo: string | null; cover: string | null; cuisines: string[]; address: string; city: string; state: string; pin: string; at: [number, number]; cost: number; prep: number; fee: number; free: number | null; veg?: boolean; nextNo: number; menu: Record<string, { about?: string; photo?: string; items: Item[] }> };

const burgerGroups = [
  { name: 'Choose Patty', required: true, multiple: false, options: [['Veg Patty', 0], ['Aloo Tikki Patty', 1000], ['Veggie Patty', 2000]] },
  { name: 'Add Cheese', required: false, multiple: true, options: [['Cheddar Cheese', 2000], ['Mozzarella Cheese', 3000]] },
  { name: 'Add Extras', required: false, multiple: true, options: [['Extra Lettuce', 1000], ['Jalapenos', 1000]] },
] as const;

const restaurants: Rest[] = [
  { owner: ['Vikram Rao', '9876500011'], name: 'Spice Hub Restaurant', code: 'REST100001', phone: '9876500021', logo: pic('spice-hub-logo'), cover: pic('spice-hub-cover'), cuisines: ['North Indian', 'Chinese', 'Biryani'], address: '80 Feet Road, Koramangala 6th Block', city: 'Bengaluru', state: 'Karnataka', pin: '560095', at: [12.9382, 77.6245], cost: 19900, prep: 20, fee: 4000, free: 19900, nextNo: 2001, menu: {
    Recommended: { items: [
      ['Veg Burger', 'Crispy veg patty with lettuce and mayo', 12000, true, pic('veg-burger'), '', 15],
      ['Cheese Burger', 'Veg patty with cheese, fresh lettuce, tomato, onions and our special sauce.', 15000, true, pic('cheese-burger-large'), 'Customizable', 15],
      ['Paneer Tikka Pizza', 'Paneer, onion, capsicum and special sauce', 19000, true, pic('paneer-tikka-pizza'), 'Regular | Classic Hand Tossed', 20],
      ['Chicken Burger', 'Grilled chicken patty with mayo', 17000, false, pic('chicken-burger'), '', 18],
      ['Double Decker Burger', 'Double patty with cheese and special sauce', 19000, false, pic('double-decker'), '', 20]] },
    Biryani: { items: [['Veg Dum Biryani', 'Basmati rice and vegetables cooked on slow heat', 18000, true, pic('biryani'), '', 25], ['Chicken Biryani', 'Basmati rice, chicken and whole spices', 22000, false, pic('biryani'), '', 25]] },
    Beverages: { items: [['Cold Coffee', 'Chilled coffee with milk', 9000, true, pic('cold-coffee'), '', 5]] } } },
  { owner: ['Neha Kapoor', '9876500012'], name: 'Pizza Palace', code: 'REST100002', phone: '9876500022', logo: pic('pizza-palace-logo'), cover: pic('pizza-palace-cover'), cuisines: ['Italian', 'Pizza', 'Burger'], address: '12th Main Road, HSR Layout Sector 6', city: 'Bengaluru', state: 'Karnataka', pin: '560102', at: [12.9262, 77.6342], cost: 14900, prep: 22, fee: 4000, free: 19900, nextNo: 3001, menu: {
    Pasta: { items: [['Pasta Alfredo', 'Pasta in creamy white sauce', 16000, true, pic('pasta-alfredo'), 'White Sauce Pasta', 18]] },
    Pizzas: { items: [['Paneer Tikka Pizza', 'Paneer, onion and capsicum', 21000, true, pic('paneer-tikka-pizza'), 'Regular | Thin Crust', 22]] },
    Sides: { items: [['Garlic Bread', 'Baked with garlic butter and herbs', 8000, true, pic('garlic-bread'), 'Classic | 4 Pieces', 10]] } } },
  { owner: ['Arjun Nair', '9876500013'], name: 'Burger Barn', code: 'REST100003', phone: '9876500023', logo: null, cover: pic('burger-barn-cover'), cuisines: ['Burger', 'Fast Food'], address: '5th Block, Koramangala', city: 'Bengaluru', state: 'Karnataka', pin: '560095', at: [12.9345, 77.6205], cost: 14900, prep: 12, fee: 3000, free: 29900, nextNo: 4001, menu: {
    Burgers: { items: [['Classic Veg Burger', 'Crispy patty, lettuce and mayo', 11000, true, pic('b8-veg'), '', 12], ['Barn Cheese Burger', 'Double cheese and house sauce', 16000, true, pic('b8-cheese'), '', 14], ['Grilled Chicken Burger', 'Grilled chicken and pepper mayo', 18000, false, pic('chicken-burger'), '', 15]] },
    Beverages: { items: [['Cold Coffee', 'Chilled coffee with milk', 8000, true, pic('cold-coffee'), '', 5]] } } },
  { owner: ['Li Mehta', '9876500014'], name: 'The Wok Station', code: 'REST100004', phone: '9876500024', logo: null, cover: null, cuisines: ['Chinese', 'Asian'], address: 'Sony World Signal, Koramangala', city: 'Bengaluru', state: 'Karnataka', pin: '560034', at: [12.9366, 77.6270], cost: 17900, prep: 18, fee: 3500, free: null, nextNo: 5001, menu: {
    Noodles: { items: [['Veg Hakka Noodles', 'Wok-tossed noodles with vegetables', 15000, true, null, '', 15], ['Chicken Fried Rice', 'Rice, egg and chicken', 18000, false, null, '', 15]] },
    Desserts: { items: [['Chocolate Brownie', 'Warm brownie with chocolate sauce', 11000, true, null, '', 8]] } } },
  { owner: ['Suresh Gupta', '9876500010'], name: 'Foodies Restaurant', code: 'REST123456', phone: '9876500020', logo: null, cover: pic('biryani-cover'), cuisines: ['Burger', 'Pizza', 'Pasta'], address: 'B-14, Sector 18', city: 'Noida', state: 'Uttar Pradesh', pin: '201301', at: [28.5700, 77.3260], cost: 16000, prep: 20, fee: 2500, free: null, veg: true, nextNo: 1001, menu: {
    Burgers: { about: 'Delicious burgers for every mood!', photo: '/uploads/sample-cat-burgers.png', items: [
      ['Veg Burger', 'Crispy veg patty with fresh lettuce, tomato & mayo', 12000, true, pic('b8-veg'), '', 15], ['Cheese Burger', 'Veg patty with cheese, lettuce, tomato & special sauce', 15000, true, pic('b8-cheese'), '', 15], ['Paneer Burger', 'Grilled paneer with lettuce, onion, capsicum & mayo', 16000, true, pic('b8-paneer'), '', 18],
      ['Aloo Tikki Burger', 'Spicy aloo tikki with onions, tomato & chutney', 10000, true, pic('b8-aloo'), '', 12], ['Double Decker Burger', 'Double veg patty, cheese, lettuce, tomato & special sauce', 18000, true, pic('b8-double'), '', 20]] },
    Pizzas: { about: 'Baked fresh for every order', photo: '/uploads/sample-cat-pizzas.png', items: [['Paneer Tikka Pizza', 'Paneer, onion and capsicum', 22000, true, pic('paneer-tikka-pizza'), 'Regular', 22]] },
    Pasta: { about: 'Creamy and saucy', photo: '/uploads/sample-cat-pasta.png', items: [['Pasta Alfredo', 'Pasta in creamy white sauce', 17000, true, pic('pasta-alfredo'), 'White Sauce Pasta', 18]] },
    Beverages: { about: 'Cool drinks', photo: '/uploads/sample-cat-beverages.png', items: [['Cold Coffee', 'Chilled coffee with milk', 8000, true, pic('cold-coffee'), '', 5]] },
    Sides: { about: 'Something extra', photo: '/uploads/sample-cat-sides.png', items: [['Garlic Bread', 'Baked with garlic butter and herbs', 8000, true, pic('garlic-bread'), '4 Pieces', 10]] } } },
  ...([['Sample Kitchen Delhi', 'New Delhi', 'Delhi', '110001', 28.6315, 77.2167, 6], ['Sample Kitchen Mumbai', 'Mumbai', 'Maharashtra', '400050', 19.0596, 72.8295, 7], ['Sample Kitchen Lucknow', 'Lucknow', 'Uttar Pradesh', '226001', 26.8467, 80.9462, 8]] as const).map(([name, city, state, pin, lat, lng, n]): Rest => ({
    owner: [`Sample Owner ${city}`, `987650001${n}`], name, code: `REST10000${n}`, phone: `987650002${n}`, logo: null, cover: null, cuisines: ['North Indian'], address: 'Main Market', city, state, pin, at: [lat, lng], cost: 20000, prep: 25, fee: 3000, free: 49900, nextNo: n * 1000 + 1,
    menu: { 'Main Course': { items: [['Paneer Butter Masala', 'Paneer in rich tomato gravy', 22000, true, null, '', 20], ['Butter Naan', 'Two pieces', 6000, true, null, '', 8]] } } })),
];

// Same "random" data on every run
let state = 20240526;
const rnd = () => ((state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const choose = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

export function copySamplePictures() {
  mkdirSync(config.uploadDir, { recursive: true });
  const from = path.join(import.meta.dirname, '../../seed-images');
  for (const f of readdirSync(from)) copyFileSync(path.join(from, f), path.join(config.uploadDir, `sample-${f}`));
}

export async function seedSample() {
  if (await one('select 1 from users')) throw new Error('The database already has data. Run "npm run db:reset" first (it deletes everything).');
  copySamplePictures();

  // ---------- restaurants and menus ----------
  const R: any[] = [];
  for (const r of restaurants) {
    const owner = await one(`insert into users (role, name, phone, email) values ('owner',$1,$2,$3) returning id`, [r.owner[0], r.owner[1], `owner${r.code.slice(-2)}@example.com`]);
    const row = await one(`insert into restaurants (owner_id, code, name, phone, description, logo, cover, cuisines, address, city, state, pincode, lat, lng, is_open, approved, pure_veg, cost_for_one, prep_minutes, delivery_fee, free_above, packaging_fee, next_part_no, legal_name)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,true,$15,$16,$17,$18,$19,1000,$20,$21) returning *`,
      [owner.id, r.code, r.name, r.phone, 'Sample restaurant', r.logo, r.cover, r.cuisines, r.address, r.city, r.state, r.pin, r.at[0], r.at[1], Boolean(r.veg), r.cost, r.prep, r.fee, r.free, r.nextNo, `${r.name} (sample)`]);
    await pool.query(`insert into opening_hours (restaurant_id, day, opens, closes) select $1, d, '00:00', '00:00' from generate_series(0,6) d`, [row.id]);
    const items: any[] = [];
    let n = 0;
    for (const [name, c] of Object.entries(r.menu)) {
      const cat = await one('insert into categories (restaurant_id, name, description, photo, position) values ($1,$2,$3,$4,$5) returning id', [row.id, name, c.about ?? '', c.photo ?? null, ++n]);
      for (const [k, i] of c.items.entries()) {
        const item = await one(`insert into items (restaurant_id, category_id, name, description, price, is_veg, photos, subtitle, prep_minutes, position, highlighted) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
          [row.id, cat.id, i[0], i[1], i[2], i[3], i[4] ? [i[4]] : [], i[5] ?? '', i[6] ?? 20, k + 1, name === 'Recommended']);
        items.push(item);
        if (item.name === 'Cheese Burger' && r.code === 'REST100001') {
          await pool.query('update items set photos = $2 where id = $1', [item.id, [pic('cheese-burger-large'), pic('cheese-burger'), pic('veg-burger'), pic('double-decker')]]);
          for (const [gi, g] of burgerGroups.entries()) {
            const { id } = await one('insert into option_groups (item_id, name, required, multiple, position) values ($1,$2,$3,$4,$5) returning id', [item.id, g.name, g.required, g.multiple, gi]);
            for (const [oi, [on, op]] of g.options.entries()) await pool.query('insert into options (group_id, name, price, position) values ($1,$2,$3,$4)', [id, on, op, oi]);
          }
        }
      }
    }
    await pool.query(`insert into restaurant_views (restaurant_id, day, views) select $1::bigint, current_date - d, (30 + (d * 7 + $1::int) % 25 + (13 - d) * 1.2)::int from generate_series(0,13) d`, [row.id]);
    R.push({ ...row, items });
  }
  for (const r of R) await pool.query(`insert into bank_accounts (user_id, type, holder, account_no, ifsc, upi_id, is_default) values ($1,'upi','','','','sample@upi',true)`, [r.owner_id]);
  const [spice, pizza, barn, , foodies] = R;

  // ---------- people ----------
  const customer = async (name: string, phone: string, photo: string | null, a: [string, string, string, string, string, number, number]) => {
    const u = await one(`insert into users (role, name, phone, email, photo, referral_code, created_at) values ('customer',$1,$2,$3,$4,$5, now() - interval '40 days') returning *`, [name, phone, `${name.toLowerCase().replace(/\W+/g, '.')}@example.com`, photo, 'BUR' + phone.slice(-5)]);
    const address = await one('insert into addresses (user_id, label, line, city, state, pincode, lat, lng, is_default) values ($1,$2,$3,$4,$5,$6,$7,$8,true) returning id, label, line, city, state, pincode, lat, lng', [u.id, ...a]);
    await pool.query(`insert into payment_methods (user_id, type, label, is_default) values ($1,'cod','Cash on Delivery',true)`, [u.id]);
    return { ...u, address };
  };
  const ananya = await customer('Ananya Sharma', '9876543210', pic('ananya'), ['Home', 'Koramangala 4th Block', 'Bengaluru', 'Karnataka', '560034', 12.9328, 77.6310]);
  await pool.query(`insert into payment_methods (user_id, type, label) values ($1,'upi','Google Pay')`, [ananya.id]);
  await pool.query(`insert into addresses (user_id, label, line, city, state, pincode, lat, lng) values ($1,'Work','Sector 1, HSR Layout','Bengaluru','Karnataka','560102',12.9180,77.6400)`, [ananya.id]);
  await pool.query(`insert into favorites (user_id, restaurant_id) values ($1,$2)`, [ananya.id, spice.id]);
  await pool.query(`insert into recent_searches (user_id, term) values ($1,'Pizza'), ($1,'Biryani')`, [ananya.id]);
  const noida = [] as any[];
  for (const [i, [name, sector, lat, lng]] of ([['Rahul Sharma', 'Sector 15', 28.5830, 77.3110], ['Priya Singh', 'Sector 16', 28.5780, 77.3170], ['Amit Verma', 'Sector 62', 28.5880, 77.3370], ['Sneha Iyer', 'Sector 27', 28.5760, 77.3300], ['Karan Malhotra', 'Sector 29', 28.5640, 77.3330]] as const).entries())
    noida.push(await customer(name, `987650010${i}`, null, ['Home', sector, 'Noida', 'Uttar Pradesh', '201301', lat, lng]));
  const others: any[] = [];
  for (const [i, r] of R.entries()) if (r.city !== 'Noida') others.push([r, await customer(`Sample Customer ${i + 1}`, `987650011${i}`, null, ['Home', 'Sample Street', r.city, r.state, r.pincode, r.lat + 0.012, r.lng + 0.009])]);

  const rider = async (name: string, phone: string, photo: string | null, plate: string, city: string, lat: number, lng: number, online: boolean) => {
    const u = await one(`insert into users (role, name, phone, photo) values ('rider',$1,$2,$3) returning *`, [name, phone, photo]);
    await pool.query('insert into riders (user_id, vehicle, plate, city, online, verified, lat, lng, located_at) values ($1,$2,$3,$4,$5,true,$6,$7,now())', [u.id, 'Bike', plate, city, online, lat, lng]);
    await pool.query(`insert into bank_accounts (user_id, type, upi_id, is_default) values ($1,'upi','sample@upi',true)`, [u.id]);
    return u;
  };
  const rahul = await rider('Rahul Kumar', '9876500001', pic('rahul'), 'KA01 AB 1234', 'Bengaluru', 12.9348, 77.6282, true);
  const amit = await rider('Amit Kumar', '9876500002', pic('amit'), 'UP32 AB 1234', 'Noida', 28.5735, 77.3225, false);
  const riderFor: Record<string, any> = { Bengaluru: rahul, Noida: amit };
  for (const [i, r] of R.entries()) if (!riderFor[r.city]) riderFor[r.city] = await rider(`Sample Rider ${i}`, `987650000${i}`, null, `DL01 AB 000${i}`, r.city, r.lat, r.lng, false);

  // ---------- offers ----------
  const coupon = (code: string, title: string, type: string, value: number, max: number | null, min: number, first: boolean, rid: number | null) =>
    one('insert into coupons (code, title, type, value, max_discount, min_order, first_order, restaurant_id, per_user_limit) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id', [code, title, type, value, max, min, first, rid, first ? 1 : 5]);
  await coupon('FIRSTBITE', '50% OFF', 'PERCENT', 50, 12000, 0, true, null);
  await coupon('FLAT60', '60% OFF', 'PERCENT', 60, 15000, 24900, false, null);
  await coupon('SAVE100', '₹100 OFF', 'FLAT', 10000, null, 39900, false, null);
  await coupon('FREEDEL', 'FREE DELIVERY', 'FREE_DELIVERY', 0, null, 19900, false, null);
  await coupon('SHC20', '20% OFF', 'PERCENT', 20, 8000, 0, false, spice.id);

  // ---------- orders ----------
  type Wanted = { user: any; parts: [any, [string, number][]][]; at: Date; status: string; partStatus?: string; no?: string; rate?: number; cod?: boolean; rider?: any; note?: string; done?: Date; reason?: string; readyIn?: number };
  const later = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
  async function order(w: Wanted) {
    const at = w.at, a = w.user.address, done = w.status === 'delivered', end = w.done ?? later(at, 32);
    const lines = w.parts.flatMap(([r, items]) => items.map(([name, qty]) => { const item = r.items.find((x: any) => x.name === name); return { r, item, qty, restaurantId: r.id, price: item.price, optionPrices: [] as number[] }; }));
    const bill = calculateBill(lines, w.parts.map(([r]) => r));
    const km = Math.max(...w.parts.map(([r]) => roadKm(r, a))), time = eta(20, km), who = w.rider ?? (done || ['on_the_way', 'out_for_delivery'].includes(w.status) ? riderFor[a.city] : null), fee = riderFee(km + 1.5, 1600, 500);
    const moving = ['on_the_way', 'out_for_delivery', 'delivered'].includes(w.status);
    const o = await one(`insert into orders (customer_no, user_id, rider_id, status, address, instructions, item_total, delivery_fee, delivery_saving, packaging_fee, total, payment_type, payment_label, delivery_code, distance_km, rider_fee, eta_min, eta_max, share_token,
        confirmed_at, preparing_at, on_the_way_at, out_at, delivered_at, cancelled_at, cancel_reason, cancelled_by, rider_assigned_at, rider_done, created_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'cod','Cash on Delivery',$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$18) returning *`,
      [w.no ?? 'SHC' + (2 + Math.floor(rnd() * 8)) + digits(8), w.user.id, who?.id ?? null, w.status, a, w.note ?? '', bill.itemTotal, bill.deliveryFee, bill.deliverySaving, bill.packagingFee, bill.total, digits(4), km, who ? fee : 0, time.min, time.max, token(16),
        at, w.status === 'confirmed' || w.status === 'cancelled' ? null : later(at, 3), moving ? later(at, 12) : null, ['out_for_delivery', 'delivered'].includes(w.status) ? later(at, 18) : null, done ? end : null, w.status === 'cancelled' ? later(at, 15) : null,
        w.status === 'cancelled' ? w.reason ?? 'Ordered by mistake' : null, w.status === 'cancelled' ? 'customer' : null, who ? later(at, 4) : null, done]);
    for (const [r, items] of w.parts) {
      const p = bill.parts.find((x) => x.restaurantId === r.id)!, { no } = await one('update restaurants set next_part_no = next_part_no + 1 where id = $1 returning next_part_no - 1 as no', [r.id]);
      const st = w.partStatus ?? (done ? 'delivered' : w.status === 'cancelled' ? 'cancelled' : w.status === 'out_for_delivery' ? 'picked_up' : 'preparing');
      const past = (...s: string[]) => s.includes(st);
      const part = await one(`insert into order_parts (order_id, restaurant_id, no, status, item_total, delivery_fee, delivery_saving, packaging_fee, distance_km, prep_minutes, pickup_code, expires_at, ready_by, accepted_at, preparing_at, ready_at, arrived_at, pickup_verified_at, picked_at, created_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,20,$10, now() + interval '1 day',$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
        [o.id, r.id, no, st, p.itemTotal, p.deliveryFee, p.deliverySaving, p.packagingFee, roadKm(r, a), digits(4), st === 'new' ? null : later(new Date(), w.readyIn ?? 15), st === 'new' ? null : later(at, 1), past('new', 'accepted') ? null : later(at, 3), past('ready', 'picked_up', 'delivered') ? later(at, 11) : null,
          past('picked_up', 'delivered') ? later(at, 12) : null, past('picked_up', 'delivered') ? later(at, 13) : null, past('picked_up', 'delivered') ? later(at, 14) : null, at]);
      for (const [name, qty] of items) { const i = r.items.find((x: any) => x.name === name); await pool.query('insert into order_items (part_id, item_id, name, subtitle, photo, is_veg, unit_price, qty) values ($1,$2,$3,$4,$5,$6,$7,$8)', [part.id, i.id, i.name, i.subtitle, i.photos[0] ?? null, i.is_veg, i.price, qty]); }
      if (done) {
        const e = restaurantEarning({ item_total: p.itemTotal, packaging_fee: p.packagingFee, delivery_fee: p.deliveryFee, discount: 0 }, 10, 100);
        for (const [kind, amount] of [['order_earning', e.order], ['delivery_fee', e.delivery], ['commission', -e.commission]] as const)
          if (amount) await pool.query('insert into ledger (restaurant_id, order_id, part_id, kind, amount, note, created_at) values ($1,$2,$3,$4,$5,$6,$7)', [r.id, o.id, part.id, kind, amount, `Order #${no}`, end]);
      }
    }
    await pool.query(`insert into payments (order_id, provider, amount, status, created_at, paid_at) values ($1,'cod',$2,$3,$4,$5)`, [o.id, bill.total, done ? 'cod_collected' : w.status === 'cancelled' ? 'void' : 'cod_due', at, done ? end : null]);
    if (done) {
      await pool.query(`insert into ledger (rider_id, order_id, kind, amount, note, created_at) values ($1,$2,'delivery_earning',$3,$4,$5), ($1,$2,'cash_collected',$6,$4,$5)`, [who.id, o.id, fee, `Order #${o.no}`, end, bill.total]);
      if (w.rate) {
        await pool.query('insert into ratings (order_id, user_id, rider_id, overall, rider, comment, created_at) values ($1,$2,$3,$4,$5,$6,$7)', [o.id, w.user.id, who.id, w.rate, 5 - (rnd() < 0.2 ? 1 : 0), rnd() < 0.5 ? choose(['Hot and fresh food.', 'Good packing and quick delivery.', 'बहुत बढ़िया खाना!', 'Tasty, will order again.']) : '', later(end, 30)]);
        for (const [r] of w.parts) await pool.query('insert into restaurant_ratings (order_id, restaurant_id, food, packaging) values ($1,$2,$3,$4)', [o.id, r.id, w.rate, 4 + Math.round(rnd())]);
      }
    }
    return o;
  }
  const now = new Date();
  const before = (days: number, hour: number, minute = 0) => { const d = new Date(now.getTime() - days * 86400_000); const s = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); return new Date(`${s}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`); };
  const HOURS = [10, 11, 12, 12, 13, 13, 13, 14, 17, 18, 19, 19, 20, 20, 21, 22];
  const list: Wanted[] = [];
  const pickItems = (r: any): [string, number][] => { const a = choose(r.items) as any, b = choose(r.items) as any; return a === b || rnd() < 0.4 ? [[a.name, 1 + Math.floor(rnd() * 2)]] : [[a.name, 1], [b.name, 1]]; };
  for (let d = 14; d >= 0; d--) {
    const day = (d * 3) % 5;
    for (let i = 0; i < 11 + day; i++) list.push({ user: choose(noida), parts: [[foodies, pickItems(foodies)]], at: before(d, choose(HOURS), Math.floor(rnd() * 60)), status: rnd() < 0.07 ? 'cancelled' : 'delivered', rate: rnd() < 0.55 ? (rnd() < 0.68 ? 5 : rnd() < 0.9 ? 4 : 3) : undefined });
    for (const [r, c] of others) for (let i = 0; i < 1 + (d + r.id) % 3; i++) list.push({ user: c, parts: [[r, pickItems(r)]], at: before(d, choose(HOURS), Math.floor(rnd() * 60)), status: rnd() < 0.06 ? 'cancelled' : 'delivered', rate: rnd() < 0.6 ? (rnd() < 0.6 ? 5 : 4) : undefined });
  }
  list.push(
    { user: ananya, no: 'SHC123455111', parts: [[spice, [['Cheese Burger', 1]]]], at: before(11, 20, 20), status: 'delivered', done: before(11, 21, 2), rate: 4 },
    { user: ananya, no: 'SHC123455789', parts: [[spice, [['Veg Burger', 1], ['Cold Coffee', 1]]]], at: before(9, 13, 10), status: 'cancelled' },
    { user: ananya, no: 'SHC123456123', parts: [[spice, [['Veg Burger', 1], ['Veg Dum Biryani', 1]]], [pizza, [['Paneer Tikka Pizza', 1]]]], at: before(6, 19, 30), status: 'delivered', done: before(6, 20, 5), rate: 5 },
    { user: ananya, no: 'SHC123456400', parts: [[spice, [['Veg Dum Biryani', 2]]]], at: before(4, 19, 45), status: 'delivered', done: before(4, 20, 20) },
    { user: ananya, no: 'SHC123456500', parts: [[pizza, [['Pasta Alfredo', 1], ['Garlic Bread', 1]]]], at: before(2, 9, 21), status: 'delivered', done: before(2, 9, 56) },
  );
  list.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const w of list) if (w.at.getTime() < now.getTime() - 100 * 60_000) await order(w);
  // Orders that are running right now. The new ones wait 24 hours for an answer, so there is time to try the app.
  const ago = (m: number) => later(now, -m);
  await order({ user: ananya, no: 'SHC123456789', parts: [[spice, [['Cheese Burger', 1], ['Paneer Tikka Pizza', 1]]], [pizza, [['Pasta Alfredo', 1], ['Garlic Bread', 1]]]], at: ago(22), status: 'out_for_delivery', rider: rahul });
  const queue: [string, number, [string, number][]][] = [['ready', 40, [['Cheese Burger', 2]]], ['ready', 38, [['Pasta Alfredo', 1]]], ['ready', 35, [['Paneer Burger', 1], ['Cold Coffee', 1]]],
    ['preparing', 30, [['Double Decker Burger', 1]]], ['preparing', 28, [['Veg Burger', 2]]], ['preparing', 25, [['Double Decker Burger', 1]]], ['preparing', 20, [['Cheese Burger', 2], ['Cold Coffee', 1]]], ['preparing', 15, [['Veg Burger', 1], ['Paneer Burger', 1]]],
    ['new', 12, [['Veg Burger', 1]]], ['new', 11, [['Garlic Bread', 2]]], ['new', 9, [['Paneer Tikka Pizza', 1]]], ['new', 8, [['Aloo Tikki Burger', 2]]], ['new', 6, [['Double Decker Burger', 1]]], ['new', 4, [['Cheese Burger', 2], ['Garlic Bread', 1]]], ['new', 1, [['Veg Burger', 1], ['Paneer Burger', 1]]]];
  for (const [i, [st, m, items]] of queue.entries()) await order({ user: noida[[3, 4, 0, 1, 2, 0, 1, 3, 4, 3, 4, 0, 2, 1, 0][i]], parts: [[foodies, items]], at: ago(m), status: st === 'new' ? 'confirmed' : 'preparing', partStatus: st, note: i === 14 ? 'Please send extra napkins.' : '', readyIn: Math.max(5, 20 - m / 3) });

  // ---------- points, payouts, cash, support ----------
  await pool.query(`insert into points_ledger (user_id, points, reason, created_at) values ($1,50,'Invite reward', now() - interval '12 days'), ($1,130,'Sample opening points', now() - interval '20 days'), ($1,60,'Rating your order', now() - interval '6 days')`, [ananya.id]);
  for (let d = 13; d >= 1; d--) for (const r of R) {
    const at = before(d, 20, 15);
    const { n } = await one('select coalesce(sum(amount),0)::int n from ledger where restaurant_id = $1 and created_at < $2', [r.id, at]);
    if (n <= 0) continue;
    const p = await one(`insert into payouts (restaurant_id, bank_account_id, amount, kind, status, reference, created_at, done_at) values ($1,(select id from bank_accounts where user_id = $2 limit 1),$3,'settlement','paid','SAMPLE',$4,$4) returning id`, [r.id, r.owner_id, n, at]);
    await pool.query(`insert into ledger (restaurant_id, payout_id, kind, amount, note, created_at) values ($1,$2,'payout',$3,'Daily settlement',$4)`, [r.id, p.id, -n, at]);
  }
  await pool.query(`insert into ledger (rider_id, kind, amount, note, created_at) select rider_id, 'cash_deposit', -sum(amount), 'Cash handed in', date_trunc('day', now()) from ledger where kind = 'cash_collected' and created_at < date_trunc('day', now()) group by rider_id`);
  await pool.query(`insert into settings (key, value) values ('last_settlement', to_jsonb(current_date::text)), ('sample_data', 'true') on conflict (key) do update set value = excluded.value`);
  const t = await one(`insert into tickets (user_id, phone, role, kind, subject) values ($1,'9876543210','customer','help','Question about my GreenPoints') returning id`, [ananya.id]);
  await pool.query(`insert into messages (ticket_id, sender, sender_name, body) values ($1,'customer','Ananya Sharma','How long are GreenPoints valid?')`, [t.id]);
  const t2 = await one(`insert into tickets (user_id, phone, role, kind, subject) values ($1,'9876500100','customer','complaint','One item was missing') returning id`, [noida[0].id]);
  await pool.query(`insert into messages (ticket_id, sender, sender_name, body) values ($1,'customer','Rahul Sharma','The cold coffee was not in the bag.')`, [t2.id]);
  await pool.query(`insert into notifications (user_id, title, body) values (null,'New support request','One item was missing'), ($1,'Welcome to Burpsly','This is a sample notification.')`, [ananya.id]);
  await pool.query(`insert into activity (kind, text, created_at) values ('restaurant','New restaurant "Sample Kitchen Mumbai" registered', now() - interval '3 hours'), ('rider','Rider Rahul Kumar went online', now() - interval '50 minutes')`);
  for (const o of await many(`select no, status, created_at, delivered_at from orders order by id desc limit 12`)) await pool.query('insert into activity (kind, text, created_at) values ($1,$2,$3)', ['order', o.status === 'delivered' ? `Order #ORD${o.no} delivered` : `New order #ORD${o.no} received`, o.delivered_at ?? o.created_at]);
}

if (process.argv[1] === import.meta.filename) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  try {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env first');
    if (!process.argv.includes('--admin-only')) {
      if (config.production && !config.demo) throw new Error('Sample data is not for production. Use: npm run db:admin');
      await seedSample();
      console.log('Sample data created. Login codes appear in the server window.\n  Customer app:   98765 43210\n  Restaurant app: 98765 00010 (Foodies Restaurant), 98765 00011 (Spice Hub Restaurant)\n  Rider app:      98765 00001 (Bengaluru), 98765 00002 (Noida)');
    }
    await seedAdmin(ADMIN_EMAIL, ADMIN_PASSWORD);
    console.log(`Admin panel: ${ADMIN_EMAIL} or username "admin", with the password from server/.env`);
  } catch (e: any) { console.error(e.message); process.exitCode = 1; }
  await pool.end();
}
