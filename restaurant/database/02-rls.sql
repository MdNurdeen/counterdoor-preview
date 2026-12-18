-- CounterDoor row-level security. Apply AFTER 01-schema.sql.
-- Rule: a signed-in member sees ONLY their restaurant's rows.
-- Owner > Manager > Staff for writes that need elevation.
-- Customers/anon get NO direct table access to orders/money: ordering and
-- tracking run through server functions (service role) that verify the
-- phone code / tracking token and return only that customer's order.
-- Anon may read the public shelf (live restaurant + in-stock menu).

-- ---------- membership helpers (security definer, no recursion) ----------
create or replace function public.member_role(rid uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.restaurant_members
  where restaurant_id = rid and user_id = auth.uid()
$$;

create or replace function public.is_member(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.member_role(rid) is not null
$$;

create or replace function public.is_manager_or_owner(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.member_role(rid) in ('manager','owner')
$$;

create or replace function public.is_owner(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.member_role(rid) = 'owner'
$$;

-- ---------- enable RLS everywhere ----------
alter table public.restaurants enable row level security;
alter table public.restaurant_config enable row level security;
alter table public.profiles enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.access_codes enable row level security;
alter table public.devices enable row level security;
alter table public.menu_groups enable row level security;
alter table public.menu_items enable row level security;
alter table public.item_options enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.messages enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.disputes enable row level security;
alter table public.payouts enable row level security;
alter table public.delivery_companies enable row level security;
alter table public.delivery_connections enable row level security;
alter table public.drivers enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.subscriptions enable row level security;
alter table public.support_access_grants enable row level security;
alter table public.audit_log enable row level security;
alter table public.sms_log enable row level security;

-- ---------- profiles: own row only ----------
create policy profiles_self on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

-- ---------- restaurant + config ----------
create policy restaurants_member_read on public.restaurants
  for select using (public.is_member(id) or status = 'live');
create policy restaurants_owner_write on public.restaurants
  for update using (public.is_owner(id)) with check (public.is_owner(id));

create policy config_member_read on public.restaurant_config
  for select using (public.is_member(restaurant_id));
create policy config_owner_write on public.restaurant_config
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));
-- staff may flip auto-send / pause only: enforced in server function,
-- not by granting staff table-wide update here.

-- ---------- memberships / codes / devices: owner manages ----------
create policy members_read_own_restaurant on public.restaurant_members
  for select using (public.is_member(restaurant_id));
create policy members_owner_write on public.restaurant_members
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));

-- code hashes are never readable by clients; verification is server-side.
-- Owner can insert/replace (hash computed server-side) and delete.
create policy codes_owner_insert on public.access_codes
  for insert with check (public.is_owner(restaurant_id));
create policy codes_owner_delete on public.access_codes
  for delete using (public.is_owner(restaurant_id));
create policy codes_owner_update on public.access_codes
  for update using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));

create policy devices_member_read on public.devices
  for select using (public.is_member(restaurant_id));
create policy devices_owner_write on public.devices
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));

-- ---------- menu: public shelf read, staff stock, owner edit ----------
create policy menu_groups_public_read on public.menu_groups
  for select using (true);
create policy menu_groups_owner_write on public.menu_groups
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));

create policy menu_items_public_read on public.menu_items
  for select using (archived_at is null);
create policy menu_items_owner_write on public.menu_items
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));
-- staff stock flip goes through a server function that updates in_stock
-- only; no broad staff update policy on menu_items.

create policy item_options_public_read on public.item_options
  for select using (true);
create policy item_options_owner_write on public.item_options
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));

-- ---------- customers: no client access (server functions only) ----------
-- (RLS enabled with no policies = deny all for anon/authenticated.)

-- ---------- orders + children: members only ----------
create policy orders_member_read on public.orders
  for select using (public.is_member(restaurant_id));
create policy orders_member_update on public.orders
  for update using (public.is_member(restaurant_id))
  with check (public.is_member(restaurant_id));
-- inserts come from server functions (payment-confirmed) via service role.

create policy order_items_member_read on public.order_items
  for select using (public.is_member(restaurant_id));
create policy order_events_member_read on public.order_events
  for select using (public.is_member(restaurant_id));
create policy order_events_member_insert on public.order_events
  for insert with check (public.is_member(restaurant_id));
create policy messages_member_read on public.messages
  for select using (public.is_member(restaurant_id));
create policy messages_member_insert on public.messages
  for insert with check (public.is_member(restaurant_id) and sender = 'restaurant');

-- ---------- money: manager daily summary is an aggregate view/API;
-- raw money tables are owner-read, writes are server-side only ----------
create policy payments_owner_read on public.payments
  for select using (public.is_owner(restaurant_id));
create policy refunds_manager_read on public.refunds
  for select using (public.is_manager_or_owner(restaurant_id));
create policy disputes_owner_read on public.disputes
  for select using (public.is_owner(restaurant_id));
create policy payouts_owner_read on public.payouts
  for select using (public.is_owner(restaurant_id));
-- refund INSERT is server-side after manager/owner PIN check, so the
-- refund always carries a verified name. No client insert policy.

-- ---------- delivery ----------
create policy delivery_companies_read on public.delivery_companies
  for select using (
    owner_restaurant_id is null or public.is_member(owner_restaurant_id));
create policy delivery_connections_member_read on public.delivery_connections
  for select using (public.is_member(restaurant_id));
create policy delivery_connections_owner_write on public.delivery_connections
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));
-- drivers are visible to a restaurant only through its assignments;
-- driver app access is via delivery-company server functions.
create policy assignments_member_read on public.delivery_assignments
  for select using (public.is_member(restaurant_id));

-- ---------- subscription / support / audit / sms ----------
create policy subscriptions_owner_read on public.subscriptions
  for select using (public.is_owner(restaurant_id));
create policy support_grants_owner on public.support_access_grants
  for all using (public.is_owner(restaurant_id))
  with check (public.is_owner(restaurant_id));
create policy audit_owner_read on public.audit_log
  for select using (public.is_owner(restaurant_id));
create policy sms_owner_read on public.sms_log
  for select using (public.is_owner(restaurant_id));
