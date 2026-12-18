-- CounterDoor database schema (Supabase / Postgres)
-- Design only — NOT applied. Parent applies with Noor on the CounterDoor
-- Supabase project (dollardesi9 account, Canada Central). Apply order:
-- 01-schema.sql -> 02-rls.sql -> 03-seed.sql (see README.md).
--
-- Security model:
--   * Every restaurant row carries restaurant_id; RLS (02) limits members
--     to their own restaurant only.
--   * Customers never query orders directly: ordering/tracking goes
--     through server functions (service role) that verify phone code /
--     signed tracking token and return only that customer's order.
--   * Card data NEVER touches these tables: Stripe holds cards; we store
--     only Stripe ids, amounts and statuses.
--   * Money amounts are integer cents. Totals are computed server-side;
--     client-sent prices/totals are never trusted.

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- restaurants + config (the empty shelf's facts) ----------
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  hst_number text,
  slug text unique not null,
  timezone text not null default 'America/Halifax',
  address text,
  phone text,
  owner_phone text,                       -- recovery text-code destination
  status text not null default 'setup'
    check (status in ('setup','demo','live','paused','locked_out','exited')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger restaurants_touch before update on public.restaurants
  for each row execute function public.touch_updated_at();

create table public.restaurant_config (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  -- shelf design (Your Page): blocks, layouts, colours, logo, font, tabs
  shelf jsonb not null default '{}'::jsonb,
  logo_url text,
  colour_theme jsonb not null default '{}'::jsonb,
  font text,
  -- hours: {mon:{open,close,last_delivery,last_pickup},...} + holidays
  hours jsonb not null default '{}'::jsonb,
  holiday_overrides jsonb not null default '[]'::jsonb,
  delivery_enabled boolean not null default true,
  pickup_enabled boolean not null default true,
  delivery_zone jsonb,                    -- polygon / radius set in setup
  -- fee is SET BY the delivery company; owner enters the formula here
  fee_base_cents int not null default 500,
  fee_base_km numeric not null default 3,
  fee_per_km_cents int not null default 100,
  minimum_order_cents int not null default 1500,
  tax_rate_bp int not null default 1500,  -- basis points; two-rate design
  tax_rate_2_bp int,
  prep_default_min int not null default 25,
  scheduled_cutoff_hours numeric not null default 2,
  pickup_tip_enabled boolean not null default false,
  auto_send boolean not null default true,      -- staff-flippable
  delivery_connection_on boolean not null default false, -- owner-only
  paused_until timestamptz,
  capacity_per_slot int,
  updated_at timestamptz not null default now()
);
create trigger restaurant_config_touch before update on public.restaurant_config
  for each row execute function public.touch_updated_at();

-- ---------- people: profiles, memberships, devices, codes ----------
create table public.profiles (
  id uuid primary key,                    -- = auth.users.id
  display_name text,
  phone text,
  created_at timestamptz not null default now()
);

create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('staff','manager','owner')),
  manager_name text,                      -- refunds carry this name
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);

-- Shared-tablet PIN access. Codes stored ONLY as salted hashes, verified
-- server-side; changing a code bumps code_version, killing old sessions.
create table public.access_codes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  role text not null check (role in ('staff','manager','owner')),
  manager_name text,                      -- set for manager codes
  code_hash text not null,
  code_version int not null default 1,
  failed_tries int not null default 0,
  cooldown_until timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index access_codes_one_staff_owner
  on public.access_codes (restaurant_id, role) where role in ('staff','owner');

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  label text not null,                    -- "Front counter tablet"
  device_token_hash text not null,
  enrolled_by uuid references public.profiles(id),
  last_seen_at timestamptz,
  revoked_at timestamptz,                 -- owner revokes lost tablets
  created_at timestamptz not null default now()
);

-- ---------- menu: groups, items, options, offers-as-items ----------
create table public.menu_groups (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  layout text not null default 'signature'
    check (layout in ('signature','classic','grid','slide','compact','deal','no_photo','drink_tiles')),
  created_at timestamptz not null default now()
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  group_id uuid references public.menu_groups(id) on delete set null,
  name text not null,
  description text,
  price_cents int not null check (price_cents >= 0),
  photo_url text,
  is_offer boolean not null default false,  -- deals live here as items
  offer jsonb,                              -- {type,serves,schedule,...}
  tags text[] not null default '{}',        -- vegetarian, halal, spicy
  allergen_tags text[] not null default '{}',
  allergen_confirmed boolean not null default false,
  in_stock boolean not null default true,   -- deal out => removed customer-side
  archived_at timestamptz,                   -- archive, never delete
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger menu_items_touch before update on public.menu_items
  for each row execute function public.touch_updated_at();
create index menu_items_restaurant on public.menu_items (restaurant_id, group_id, sort_order);

create table public.item_options (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.menu_items(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,                     -- "Spice level", "Extra cheese"
  required boolean not null default false,
  min_picks int not null default 0,
  max_picks int not null default 1,
  choices jsonb not null default '[]'::jsonb, -- [{name,price_cents,in_stock}]
  sort_order int not null default 0
);

-- ---------- customers + orders ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,             -- verified by text code
  name text,
  saved_address jsonb,
  blocked boolean not null default false,
  marketing_consent boolean not null default false, -- CASL
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id),
  order_number text not null,             -- QFC239; driver says last 3
  customer_id uuid references public.customers(id),
  source text not null default 'web' check (source in ('web','phone','test')),
  fulfilment text not null check (fulfilment in ('delivery','pickup')),
  status text not null default 'new' check (status in
    ('awaiting_payment','new','preparing','ready','picked_up','delivering',
     'delivered','handed_over','rejected','cancelled','no_show','expired')),
  customer_name text not null,
  customer_phone text not null,
  delivery_address jsonb,                 -- street, unit, buzzer, notes, lat/lng
  allergy_note text,
  scheduled_for timestamptz,
  prep_minutes int,
  promised_ready_at timestamptz,
  -- money, integer cents, computed server-side (patch-hunt arithmetic):
  -- minimum on discounted food; tip % on discounted food excl tax/fee;
  -- tax on discounted food + delivery fee, never on tips.
  food_cents int not null check (food_cents >= 0),
  discount_cents int not null default 0,
  delivery_fee_cents int not null default 0,
  tip_cents int not null default 0,
  tax_cents int not null default 0,
  total_cents int not null check (total_cents >= 0),
  delivery_pin_hash text,                 -- optional customer delivery PIN
  tracking_token_hash text,               -- signed link, expires 24h post-delivery
  tracking_expires_at timestamptz,
  proof_photo_url text,                   -- retained 90 days
  rating int check (rating between 1 and 5),
  rating_comment text,
  complaint text,
  idempotency_key text unique,            -- payment-without-order protection
  placed_at timestamptz not null default now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, order_number)
);
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();
create index orders_restaurant_status on public.orders (restaurant_id, status, placed_at desc);
create index orders_customer_phone on public.orders (customer_phone);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id),
  item_id uuid references public.menu_items(id),
  name_snapshot text not null,            -- price/name at order time honoured
  price_cents int not null,
  qty int not null check (qty > 0),
  options jsonb not null default '[]'::jsonb,
  note text
);

-- one shared status syncs to customer, restaurant, delivery co, driver
create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id),
  event text not null,                    -- placed/accepted/ready/picked_up/...
  actor text not null,                    -- staff/manager/owner/driver/system/customer
  actor_name text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index order_events_order on public.order_events (order_id, created_at);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id),
  sender text not null check (sender in ('customer','restaurant','driver')),
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- money: payments, refunds, disputes, payouts ----------
-- Stripe ids + amounts only. No card numbers, ever.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  restaurant_id uuid not null references public.restaurants(id),
  stripe_payment_intent_id text unique,
  stripe_charge_id text,
  amount_cents int not null,
  card_fee_cents int,                     -- split proportionally rest./delivery
  status text not null check (status in ('pending','succeeded','failed','refunded','partially_refunded','disputed')),
  created_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  restaurant_id uuid not null references public.restaurants(id),
  amount_cents int not null check (amount_cents > 0),
  reason text not null,
  kind text not null check (kind in ('manager','system')), -- system = reject/cancel/expiry
  issued_by_name text,                    -- manager name or 'Owner'
  stripe_refund_id text,
  deduct_from_next_payout boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  restaurant_id uuid not null references public.restaurants(id),
  stripe_dispute_id text unique,
  amount_cents int not null,
  reason text,
  evidence_deadline timestamptz,
  status text not null default 'open'
    check (status in ('open','evidence_submitted','won','lost')),
  created_at timestamptz not null default now()
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id),
  stripe_payout_id text unique,
  gross_cents int not null,
  card_fees_cents int not null default 0,
  refunds_cents int not null default 0,
  delivery_side_cents int not null default 0,
  net_cents int not null,
  expected_at date,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now()
);

-- ---------- delivery companies / drivers ----------
-- Restaurant connects ONLY to a delivery company, never a driver.
-- Own driver = restaurant owns the delivery-company account, commission 0.
-- Commission / driver-pay split is internal to the delivery company.
create table public.delivery_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_restaurant_id uuid references public.restaurants(id), -- own-driver case
  commission_bp int not null default 0,   -- set in delivery app, not by restaurant
  created_at timestamptz not null default now()
);

create table public.delivery_connections (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  delivery_company_id uuid not null references public.delivery_companies(id),
  connected boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, delivery_company_id)
);

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  delivery_company_id uuid not null references public.delivery_companies(id),
  name text not null,
  phone text,
  status text not null default 'offline' check (status in ('offline','available','busy')),
  last_lat numeric, last_lng numeric, last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.delivery_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  restaurant_id uuid not null references public.restaurants(id),
  delivery_company_id uuid not null references public.delivery_companies(id),
  driver_id uuid references public.drivers(id),
  status text not null default 'forwarded' check (status in
    ('forwarded','assigned','arrived_restaurant','picked_up','delivered','failed')),
  fee_charged_cents int not null,         -- reported on forward
  tip_charged_cents int not null,
  driver_pay_cents int,                   -- delivery-company internal
  distance_km numeric,
  forwarded_at timestamptz not null default now(),
  picked_up_at timestamptz,
  delivered_at timestamptz
);
create index assignments_order on public.delivery_assignments (order_id);

-- ---------- subscription (CounterDoor software invoice) ----------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  plan_cents int not null default 14900,  -- working price, Noor decides final
  setup_fee_cents int not null default 19900,
  setup_waived boolean not null default false, -- 12-month commitment
  autopay boolean not null default true,  -- card on file, separate from payout bank
  status text not null default 'active'
    check (status in ('trial','active','grace','locked_out','cancelled','exited')),
  current_period_end date,
  grace_until date,                       -- 7-day grace, pause at next opening
  free_months int not null default 0,     -- shifts due date
  created_at timestamptz not null default now()
);

-- ---------- admin support access + audit ----------
-- Noor's admin sees subscription/billing + restaurant name by default.
-- More access only owner-granted, time-boxed, owner-visible in audit_log.
create table public.support_access_grants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  granted_by uuid references public.profiles(id),
  scope text not null,                    -- e.g. 'orders_read'
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id),
  actor text not null,                    -- user id / 'admin' / 'system'
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_restaurant on public.audit_log (restaurant_id, created_at desc);

-- essential texts only; included in monthly plan, fair-use tracked here
create table public.sms_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id),
  order_id uuid references public.orders(id),
  kind text not null check (kind in ('verify_code','placed_tracking','ready_or_nearby','delivered_proof','payment_link','substitution','owner_alert')),
  to_phone text not null,
  provider_id text,
  created_at timestamptz not null default now()
);
