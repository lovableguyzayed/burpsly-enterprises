-- Burpsly database schema. All money columns are whole paise (1 rupee = 100 paise).
create extension if not exists pgcrypto;

create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- accounts ----------
create table users (
  id bigserial primary key,
  role text not null check (role in ('customer','owner','rider')),
  name text not null default '',
  phone text,
  email text,
  google_id text,
  photo text,
  referral_code text unique,
  referred_by bigint references users(id) on delete set null,
  language text not null default 'en' check (language in ('en','hi')),
  notify jsonb not null default '{"orders":true,"offers":true}',
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (role, phone),
  check (phone is null or phone ~ '^[6-9][0-9]{9}$')
);
create unique index users_role_email on users (role, lower(email)) where email is not null;

create table admins (
  id bigserial primary key,
  name text not null,
  email text not null,
  username text not null,
  password_hash text not null,
  role text not null check (role in ('super_admin','ops','finance','support')),
  active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index admins_email on admins (lower(email));
create unique index admins_username on admins (lower(username));

create table otps (
  id bigserial primary key,
  phone text not null,
  role text not null,
  code_hash text not null,
  attempts int not null default 0,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index otps_phone on otps (phone, role, created_at desc);

create table sessions (
  token_hash text primary key,
  user_id bigint references users(id) on delete cascade,
  admin_id bigint references admins(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (admin_id is null))
);

create table login_codes ( -- one-time codes: Google sign-in and password reset
  code_hash text primary key,
  kind text not null check (kind in ('google','reset')),
  challenge text,
  user_id bigint references users(id) on delete cascade,
  admin_id bigint references admins(id) on delete cascade,
  expires_at timestamptz not null
);

-- ---------- customer ----------
create table addresses (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  label text not null,
  line text not null,
  city text not null,
  state text not null default '',
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  lat double precision not null,
  lng double precision not null,
  is_default boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create table payment_methods (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  type text not null check (type in ('upi','card','wallet','cod')),
  label text not null,
  is_default boolean not null default false,
  unique (user_id, type, label)
);

create table recent_searches (
  user_id bigint not null references users(id) on delete cascade,
  term text not null,
  searched_at timestamptz not null default now(),
  primary key (user_id, term)
);

create table points_ledger (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  points int not null,
  reason text not null,
  order_id bigint,
  created_at timestamptz not null default now()
);

-- ---------- restaurants and menu ----------
create table restaurants (
  id bigserial primary key,
  owner_id bigint not null references users(id),
  code text not null unique,
  name text not null,
  phone text not null default '',
  description text not null default '',
  logo text, cover text,
  cuisines text[] not null default '{}',
  address text not null, city text not null, state text not null default '', pincode text not null,
  lat double precision not null, lng double precision not null,
  is_open boolean not null default false,
  approved boolean not null default false,
  pure_veg boolean not null default false,
  cost_for_one int not null default 0,
  prep_minutes int not null default 20,
  radius_km numeric(5,2) not null default 8,
  delivery_fee int not null default 4000 check (delivery_fee >= 0),
  free_above int check (free_above >= 0),
  packaging_fee int not null default 1000 check (packaging_fee >= 0),
  commission_pct numeric(5,2), -- null uses the platform setting
  legal_name text not null default '', gstin text, pan text, fssai text,
  next_part_no int not null default 1001,
  created_at timestamptz not null default now()
);

create table opening_hours (
  restaurant_id bigint not null references restaurants(id) on delete cascade,
  day int not null check (day between 0 and 6), -- 0 = Sunday
  opens time not null default '09:00', closes time not null default '23:00',
  closed boolean not null default false,
  primary key (restaurant_id, day)
);

-- True when the owner has switched the restaurant on, it is approved, and it is inside its opening hours.
create function restaurant_open(r restaurants) returns boolean language sql stable as $$
  select r.is_open and r.approved and exists (
    select 1 from opening_hours h where h.restaurant_id = r.id and not h.closed and (
      (h.day = extract(dow from now())::int and (
        (h.closes > h.opens and localtime >= h.opens and localtime < h.closes) or (h.closes <= h.opens and localtime >= h.opens)))
      or (h.day = extract(dow from now() - interval '1 day')::int and h.closes <= h.opens and localtime < h.closes)))
$$;

create table restaurant_views (
  restaurant_id bigint not null references restaurants(id) on delete cascade,
  day date not null,
  views int not null default 0,
  primary key (restaurant_id, day)
);

create table categories (
  id bigserial primary key,
  restaurant_id bigint not null references restaurants(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  description text not null default '',
  photo text,
  position int not null default 0
);
create unique index categories_name on categories (restaurant_id, lower(name));

create table items (
  id bigserial primary key,
  restaurant_id bigint not null references restaurants(id) on delete cascade,
  category_id bigint not null references categories(id),
  name text not null check (length(name) between 1 and 60),
  description text not null default '' check (length(description) <= 200),
  subtitle text not null default '',
  photos text[] not null default '{}',
  price int not null check (price > 0),
  prep_minutes int not null check (prep_minutes between 1 and 180),
  is_veg boolean not null,
  active boolean not null default true,
  highlighted boolean not null default false,
  deleted boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index items_restaurant on items (restaurant_id) where not deleted;

create table option_groups (
  id bigserial primary key,
  item_id bigint not null references items(id) on delete cascade,
  name text not null,
  required boolean not null default false,
  multiple boolean not null default false,
  position int not null default 0
);
create table options (
  id bigserial primary key,
  group_id bigint not null references option_groups(id) on delete cascade,
  name text not null,
  price int not null default 0 check (price >= 0),
  position int not null default 0
);

create table favorites (
  user_id bigint not null references users(id) on delete cascade,
  restaurant_id bigint references restaurants(id) on delete cascade,
  item_id bigint references items(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((restaurant_id is null) <> (item_id is null))
);
create unique index fav_rest on favorites (user_id, restaurant_id) where restaurant_id is not null;
create unique index fav_item on favorites (user_id, item_id) where item_id is not null;

-- ---------- offers ----------
create table coupons (
  id bigserial primary key,
  code text not null,
  title text not null,
  type text not null check (type in ('FLAT','PERCENT','FREE_DELIVERY')),
  value int not null default 0 check (value >= 0), -- paise for FLAT, percent for PERCENT
  max_discount int check (max_discount > 0),
  min_order int not null default 0 check (min_order >= 0),
  first_order boolean not null default false,
  restaurant_id bigint references restaurants(id) on delete cascade, -- null = platform offer
  user_id bigint references users(id) on delete cascade,             -- personal reward coupon
  usage_limit int, per_user_limit int not null default 1,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (type <> 'PERCENT' or value between 1 and 100)
);
create unique index coupons_code on coupons (upper(code));

-- ---------- cart ----------
create table carts (
  user_id bigint primary key references users(id) on delete cascade,
  coupon_id bigint references coupons(id) on delete set null
);
create table cart_items (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  item_id bigint not null references items(id) on delete cascade,
  option_ids bigint[] not null default '{}',
  note text not null default '' check (length(note) <= 150),
  qty int not null check (qty between 1 and 20)
);

-- ---------- riders ----------
create table riders (
  user_id bigint primary key references users(id) on delete cascade,
  vehicle text not null default 'Bike', plate text not null default '',
  city text not null default '',
  online boolean not null default false,
  verified boolean not null default false,
  lat double precision, lng double precision, located_at timestamptz
);
create table rider_documents (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  type text not null check (type in ('licence','rc','aadhaar','insurance')),
  file text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, type)
);

-- ---------- orders ----------
create sequence order_no_seq start 12345;
create table orders (
  id bigserial primary key,
  no bigint not null unique default nextval('order_no_seq'),
  customer_no text not null unique,
  user_id bigint not null references users(id),
  rider_id bigint references users(id),
  status text not null check (status in ('payment_pending','confirmed','preparing','on_the_way','out_for_delivery','delivered','cancelled')),
  address jsonb not null,
  instructions text not null default '',
  item_total int not null, delivery_fee int not null, delivery_saving int not null default 0,
  packaging_fee int not null, discount int not null default 0, total int not null check (total >= 0),
  coupon_id bigint references coupons(id), coupon_code text,
  payment_type text not null check (payment_type in ('upi','card','wallet','cod')),
  payment_label text not null,
  delivery_code text not null,
  distance_km numeric(6,2) not null default 0,
  rider_fee int not null default 0,
  eta_min int not null default 0, eta_max int not null default 0,
  share_token text not null unique,
  confirmed_at timestamptz, preparing_at timestamptz, on_the_way_at timestamptz, out_at timestamptz,
  reached_at timestamptz, delivered_at timestamptz, cancelled_at timestamptz,
  cancel_reason text, cancelled_by text,
  rider_assigned_at timestamptz, rider_done boolean not null default false,
  created_at timestamptz not null default now()
);
create index orders_user on orders (user_id, created_at desc);
create index orders_rider on orders (rider_id, created_at desc);
create index orders_created on orders (created_at);

create table order_parts (
  id bigserial primary key,
  order_id bigint not null references orders(id) on delete cascade,
  restaurant_id bigint not null references restaurants(id),
  no int not null,
  status text not null default 'new' check (status in ('new','accepted','preparing','ready','picked_up','delivered','rejected','cancelled')),
  item_total int not null, delivery_fee int not null, delivery_saving int not null default 0, packaging_fee int not null, discount int not null default 0,
  distance_km numeric(6,2) not null default 0,
  prep_minutes int not null default 30,
  expires_at timestamptz, ready_by timestamptz,
  pickup_code text not null, pickup_verified_at timestamptz,
  accepted_at timestamptz, preparing_at timestamptz, ready_at timestamptz, arrived_at timestamptz, picked_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now(),
  unique (order_id, restaurant_id), unique (restaurant_id, no)
);
create index parts_restaurant on order_parts (restaurant_id, status);

create table order_items (
  id bigserial primary key,
  part_id bigint not null references order_parts(id) on delete cascade,
  item_id bigint references items(id) on delete set null,
  name text not null, subtitle text not null default '', photo text, is_veg boolean not null,
  unit_price int not null, qty int not null check (qty > 0),
  option_ids bigint[] not null default '{}', options text[] not null default '{}', note text not null default ''
);

create table coupon_uses (
  coupon_id bigint not null references coupons(id) on delete cascade,
  user_id bigint not null references users(id) on delete cascade,
  order_id bigint not null unique references orders(id) on delete cascade
);

create table rider_offers (
  id bigserial primary key,
  order_id bigint not null references orders(id) on delete cascade,
  rider_id bigint not null references users(id) on delete cascade,
  status text not null default 'offered' check (status in ('offered','accepted','rejected','expired')),
  pickup_km numeric(6,2) not null default 0, drop_km numeric(6,2) not null default 0, fee int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index one_open_offer_per_order on rider_offers (order_id) where status = 'offered';
create unique index one_open_offer_per_rider on rider_offers (rider_id) where status = 'offered';

-- ---------- money ----------
create table payments (
  id bigserial primary key,
  order_id bigint not null unique references orders(id) on delete cascade,
  provider text not null check (provider in ('razorpay','cod')),
  amount int not null,
  status text not null check (status in ('created','paid','failed','cod_due','cod_collected','void')),
  provider_order_id text unique, provider_payment_id text unique,
  created_at timestamptz not null default now(), paid_at timestamptz
);
create table refunds (
  id bigserial primary key,
  order_id bigint not null references orders(id) on delete cascade,
  amount int not null check (amount > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','done','failed')),
  provider_refund_id text, error text,
  created_at timestamptz not null default now(), done_at timestamptz
);
create table bank_accounts (
  id bigserial primary key,
  user_id bigint not null references users(id) on delete cascade,
  type text not null check (type in ('bank','upi')),
  holder text not null default '', account_no text not null default '', ifsc text not null default '', upi_id text not null default '',
  is_default boolean not null default false,
  deleted boolean not null default false
);
create table payouts (
  id bigserial primary key,
  restaurant_id bigint references restaurants(id), rider_id bigint references users(id),
  bank_account_id bigint not null references bank_accounts(id),
  amount int not null check (amount > 0),
  kind text not null check (kind in ('withdrawal','settlement')),
  status text not null default 'pending' check (status in ('pending','paid','rejected')),
  reference text,
  created_at timestamptz not null default now(), done_at timestamptz,
  check ((restaurant_id is null) <> (rider_id is null))
);
create table ledger (
  id bigserial primary key,
  restaurant_id bigint references restaurants(id), rider_id bigint references users(id),
  order_id bigint references orders(id), part_id bigint references order_parts(id), payout_id bigint references payouts(id),
  kind text not null check (kind in ('order_earning','delivery_fee','bonus','commission','delivery_earning','payout','payout_reversal','cash_collected','cash_deposit')),
  amount int not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  check ((restaurant_id is null) <> (rider_id is null))
);
create index ledger_rest on ledger (restaurant_id, created_at desc);
create index ledger_rider on ledger (rider_id, created_at desc);
create unique index ledger_once on ledger (part_id, kind) where part_id is not null;

-- ---------- ratings, contact ----------
create table ratings (
  order_id bigint primary key references orders(id) on delete cascade,
  user_id bigint not null references users(id),
  rider_id bigint references users(id),
  overall int not null check (overall between 1 and 5),
  rider int check (rider between 1 and 5),
  comment text not null default '' check (length(comment) <= 500),
  created_at timestamptz not null default now()
);
create table restaurant_ratings (
  order_id bigint not null references ratings(order_id) on delete cascade,
  restaurant_id bigint not null references restaurants(id) on delete cascade,
  food int not null check (food between 1 and 5),
  packaging int check (packaging between 1 and 5),
  primary key (order_id, restaurant_id)
);
create index rr_rest on restaurant_ratings (restaurant_id);

create table tickets (
  id bigserial primary key,
  user_id bigint references users(id) on delete cascade,
  phone text, -- for people who cannot sign in yet
  role text not null,
  order_id bigint references orders(id) on delete set null,
  kind text not null default 'help' check (kind in ('help','complaint','feedback')),
  subject text not null,
  status text not null default 'open' check (status in ('open','answered','resolved')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table messages (
  id bigserial primary key,
  ticket_id bigint references tickets(id) on delete cascade,
  part_id bigint references order_parts(id) on delete cascade, -- restaurant and rider chat
  sender text not null check (sender in ('customer','owner','rider','admin')),
  sender_name text not null default '',
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  check ((ticket_id is null) <> (part_id is null))
);
create table notifications (
  id bigserial primary key,
  user_id bigint references users(id) on delete cascade, -- null = admin inbox
  title text not null, body text not null default '',
  link jsonb,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notif_user on notifications (user_id, created_at desc);

create table campaigns (
  id bigserial primary key,
  audience text not null check (audience in ('customer','owner','rider')),
  title text not null, body text not null, sent_to int not null,
  admin_id bigint references admins(id), created_at timestamptz not null default now()
);
create table activity (
  id bigserial primary key,
  kind text not null, -- order, rider, restaurant, payout, user, admin
  text text not null,
  admin_id bigint references admins(id),
  created_at timestamptz not null default now()
);
