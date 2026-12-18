-- CounterDoor cross-device order RPCs. Apply AFTER 01, 02, 03.
-- Dec 17, 2026 night. Parent applies; this file was tested locally on
-- PGlite (WASM Postgres) with 01+02+03, NOT yet on live Supabase.
--
-- Security model:
--   * Anon customers get NO direct table writes and NO direct order reads.
--     They may only call the customer RPCs below (security definer).
--   * place_order recomputes ALL money server-side from menu_items /
--     item_options prices. Client-sent prices/totals are ignored entirely.
--   * Tracking token: random, returned once, only its SHA-256 hash stored.
--   * Restaurant writes go through member RPCs that check
--     restaurant_members role (staff / manager / owner). The broad direct
--     UPDATE/INSERT policies from 02 are dropped here so a member cannot
--     rewrite money columns directly.
--   * Money arithmetic (Noor patch decision 5): minimum on discounted
--     food before tax/fee/tip; tip is cents chosen by customer, capped,
--     pickup tip only if owner enabled it; tax on discounted food +
--     delivery fee, never on tip. Discounts: rejected until the offers
--     engine exists (deals are priced items today, discount must be 0).
--   * Payment seam: no Stripe yet, so no payments row is created and
--     orders are test-mode. Stripe webhook will create payments and gate
--     status 'new' on payment success before real money.

-- ---------- schema additions ----------
alter table public.menu_items add column if not exists client_key text;
create unique index if not exists menu_items_client_key
  on public.menu_items (restaurant_id, client_key) where client_key is not null;
create index if not exists orders_tracking_hash on public.orders (tracking_token_hash);
create index if not exists orders_phone_placed on public.orders (customer_phone, placed_at desc);
create index if not exists refunds_order on public.refunds (order_id);
create index if not exists messages_order_created on public.messages (order_id, created_at);
create sequence if not exists public.order_number_seq start with 241;

-- ---------- tighten direct-table access from 02 ----------
-- Members must not update orders / insert events / insert messages
-- directly (money columns!): RPCs below are the only write path.
drop policy if exists orders_member_update on public.orders;
drop policy if exists order_events_member_insert on public.order_events;
drop policy if exists messages_member_insert on public.messages;
-- Public menu read only for live/demo restaurants, not setup/locked ones.
drop policy if exists menu_groups_public_read on public.menu_groups;
create policy menu_groups_public_read on public.menu_groups for select using (
  exists (select 1 from public.restaurants r
          where r.id = restaurant_id and r.status in ('live','demo'))
  or public.is_member(restaurant_id));
drop policy if exists menu_items_public_read on public.menu_items;
create policy menu_items_public_read on public.menu_items for select using (
  archived_at is null and (
    exists (select 1 from public.restaurants r
            where r.id = restaurant_id and r.status in ('live','demo'))
    or public.is_member(restaurant_id)));
drop policy if exists item_options_public_read on public.item_options;
create policy item_options_public_read on public.item_options for select using (
  exists (select 1 from public.restaurants r
          where r.id = restaurant_id and r.status in ('live','demo'))
  or public.is_member(restaurant_id));

-- ---------- helpers ----------
create or replace function public.cd_hash_token(t text)
returns text language sql immutable as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

create or replace function public.cd_clean(t text, maxlen int)
returns text language sql immutable as $$
  select left(regexp_replace(coalesce(t,''), '[\x00-\x1f\x7f]', ' ', 'g'), maxlen) $$;

-- Is the restaurant open at instant ts? hours jsonb {mon:{open,close},...}
-- in the restaurant timezone. Overnight close<=open is approximated.
create or replace function public.cd_is_open_at(p_hours jsonb, p_tz text, p_ts timestamptz)
returns boolean language plpgsql stable as $$
declare
  local_ts timestamp := p_ts at time zone p_tz;
  day_key text := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from local_ts)::int + 1];
  spec jsonb := p_hours -> day_key;
  open_t time; close_t time; now_t time := local_ts::time;
begin
  if spec is null or spec->>'open' is null or spec->>'close' is null then
    return false;
  end if;
  open_t := (spec->>'open')::time;
  close_t := (spec->>'close')::time;
  if close_t > open_t then
    return now_t >= open_t and now_t < close_t;
  else
    return now_t >= open_t or now_t < close_t;  -- overnight, approximated
  end if;
end $$;

-- Full order as JSON for the engine adapter (items/messages/events/refunds).
create or replace function public.cd_order_json(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.order_number,
    'uuid', o.id,
    'restaurant_id', o.restaurant_id,
    'restaurant_slug', r.slug,
    'source', o.source,
    'fulfilment', o.fulfilment,
    'status', o.status,
    'customer', o.customer_name,
    'phone', o.customer_phone,
    'address', coalesce(o.delivery_address->>'text',''),
    'notes', coalesce(o.delivery_address->>'notes',''),
    'allergy', coalesce(o.allergy_note,''),
    'scheduled_for', o.scheduled_for,
    'prep_minutes', o.prep_minutes,
    'food_cents', o.food_cents,
    'discount_cents', o.discount_cents,
    'fee_cents', o.delivery_fee_cents,
    'tip_cents', o.tip_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'rating', o.rating,
    'rating_comment', o.rating_comment,
    'placed_at', o.placed_at,
    'updated_at', o.updated_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'item_id', oi.item_id, 'client_key', mi.client_key,
        'name', oi.name_snapshot, 'qty', oi.qty,
        'price_cents', oi.price_cents,
        'opt', coalesce(oi.options->>'detail','')) order by oi.id)
      from public.order_items oi
      left join public.menu_items mi on mi.id = oi.item_id
      where oi.order_id = o.id), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object(
        'from', m.sender, 'text', m.body, 'at', m.created_at) order by m.created_at)
      from public.messages m where m.order_id = o.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
        'status', e.event, 'note', coalesce(e.detail->>'note',''),
        'at', e.created_at, 'by', e.actor) order by e.created_at)
      from public.order_events e where e.order_id = o.id), '[]'::jsonb),
    'refund_cents', coalesce((select sum(amount_cents) from public.refunds
      where order_id = o.id), 0)
  )
  from public.orders o join public.restaurants r on r.id = o.restaurant_id
  where o.id = p_order_id
$$;

create or replace function public.cd_order_by_token(p_token text)
returns public.orders language plpgsql stable security definer set search_path = public as $$
declare o public.orders;
begin
  if p_token is null or length(p_token) < 32 then
    raise exception 'invalid tracking token';
  end if;
  select * into o from public.orders
   where tracking_token_hash = public.cd_hash_token(p_token);
  if not found then raise exception 'order not found'; end if;
  if o.tracking_expires_at is not null and o.tracking_expires_at < now() then
    raise exception 'tracking link expired';
  end if;
  return o;
end $$;

-- ---------- public shelf: menu + config for live/demo ----------
create or replace function public.get_public_shelf(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.restaurants; c public.restaurant_config;
begin
  select * into r from public.restaurants where slug = p_slug;
  if not found or r.status not in ('live','demo') then
    raise exception 'restaurant not available';
  end if;
  select * into c from public.restaurant_config where restaurant_id = r.id;
  return jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name,
      'status', r.status, 'timezone', r.timezone, 'address', r.address, 'phone', r.phone),
    'config', jsonb_build_object(
      'hours', c.hours, 'delivery_enabled', c.delivery_enabled,
      'pickup_enabled', c.pickup_enabled, 'delivery_zone', c.delivery_zone,
      'fee_base_cents', c.fee_base_cents, 'fee_base_km', c.fee_base_km,
      'fee_per_km_cents', c.fee_per_km_cents,
      'minimum_order_cents', c.minimum_order_cents,
      'tax_rate_bp', c.tax_rate_bp, 'prep_default_min', c.prep_default_min,
      'scheduled_cutoff_hours', c.scheduled_cutoff_hours,
      'pickup_tip_enabled', c.pickup_tip_enabled, 'auto_send', c.auto_send,
      'paused_until', c.paused_until, 'shelf', c.shelf,
      'logo_url', c.logo_url, 'colour_theme', c.colour_theme, 'font', c.font),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'sort_order', g.sort_order, 'layout', g.layout)
        order by g.sort_order)
      from public.menu_groups g where g.restaurant_id = r.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'client_key', i.client_key, 'group_id', i.group_id,
        'name', i.name, 'description', i.description,
        'price_cents', i.price_cents, 'photo_url', i.photo_url,
        'is_offer', i.is_offer, 'offer', i.offer, 'tags', i.tags,
        'allergen_tags', i.allergen_tags, 'in_stock', i.in_stock,
        'sort_order', i.sort_order) order by i.sort_order)
      from public.menu_items i
      where i.restaurant_id = r.id and i.archived_at is null), '[]'::jsonb),
    'options', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'item_id', x.item_id, 'name', x.name,
        'required', x.required, 'min_picks', x.min_picks,
        'max_picks', x.max_picks, 'choices', x.choices) order by x.sort_order)
      from public.item_options x where x.restaurant_id = r.id), '[]'::jsonb)
  );
end $$;

-- ---------- place order (anon customer / member phone order) ----------
-- Input jsonb: {slug, fulfilment, customer, phone, address, notes, allergy,
--   scheduled_for, distance_km, tip_cents, discount_cents(0), source,
--   status(awaiting_payment member-only), idempotency_key,
--   items:[{client_key, qty, opt}]}  -- prices/totals in input are IGNORED
create or replace function public.place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.restaurants; c public.restaurant_config;
  v_source text := coalesce(p->>'source','web');
  v_status text := coalesce(p->>'status','new');
  v_fulfilment text := p->>'fulfilment';
  v_name text := public.cd_clean(p->>'customer', 80);
  v_phone text := regexp_replace(coalesce(p->>'phone',''), '[^0-9+]', '', 'g');
  v_address text := public.cd_clean(p->>'address', 200);
  v_notes text := public.cd_clean(p->>'notes', 300);
  v_allergy text := public.cd_clean(p->>'allergy', 200);
  v_idem text := p->>'idempotency_key';
  v_scheduled timestamptz := nullif(p->>'scheduled_for','')::timestamptz;
  v_tip int := coalesce((p->>'tip_cents')::int, 0);
  v_distance numeric := nullif(p->>'distance_km','')::numeric;
  v_food int := 0; v_fee int := 0; v_tax int := 0; v_total int := 0;
  v_max_km numeric; line jsonb; item public.menu_items;
  v_qty int; v_unit int; v_opt text; labels text[]; lbl text;
  opt_group record; choice jsonb; matched int; v_customer_id uuid;
  v_token text; v_order public.orders; v_number text; tries int := 0;
  existing public.orders;
begin
  select * into r from public.restaurants where slug = p->>'slug';
  if not found then raise exception 'restaurant not found'; end if;
  if r.status not in ('live','demo') then
    raise exception 'restaurant is not taking orders';
  end if;
  select * into c from public.restaurant_config where restaurant_id = r.id;
  if not found then raise exception 'restaurant not set up'; end if;

  -- source/status gate: phone + awaiting_payment are member-only
  if v_source not in ('web','phone','test') then raise exception 'bad source'; end if;
  if v_source = 'test' and r.status <> 'demo' then raise exception 'test orders are demo-only'; end if;
  if v_source = 'phone' or v_status = 'awaiting_payment' then
    if not public.is_member(r.id) then raise exception 'phone orders need restaurant sign-in'; end if;
  end if;
  if v_status not in ('new','awaiting_payment') then raise exception 'bad status'; end if;

  -- idempotency: same key + same phone returns the existing order
  if v_idem is null or v_idem !~ '^[A-Za-z0-9_-]{8,80}$' then
    raise exception 'idempotency_key required';
  end if;
  select * into existing from public.orders where idempotency_key = v_idem;
  if found then
    if existing.restaurant_id <> r.id or existing.customer_phone <> v_phone then
      raise exception 'idempotency key conflict';
    end if;
    return jsonb_build_object('duplicate', true,
      'order', public.cd_order_json(existing.id));
  end if;

  -- validation
  if v_fulfilment not in ('delivery','pickup') then raise exception 'bad fulfilment'; end if;
  if v_fulfilment = 'delivery' and not c.delivery_enabled then raise exception 'delivery is off'; end if;
  if v_fulfilment = 'pickup' and not c.pickup_enabled then raise exception 'pickup is off'; end if;
  if length(v_name) < 1 then raise exception 'name required'; end if;
  if length(regexp_replace(v_phone,'[^0-9]','','g')) not between 10 and 15 then
    raise exception 'valid phone required';
  end if;
  if v_fulfilment = 'delivery' and length(v_address) < 5 then
    raise exception 'delivery address required';
  end if;
  if coalesce((p->>'discount_cents')::int,0) <> 0 then
    raise exception 'discounts are not available yet';
  end if;
  if exists (select 1 from public.customers where phone = v_phone and blocked) then
    raise exception 'this phone cannot order online — please call the restaurant';
  end if;
  -- rate limit: 10 orders / phone / hour
  if (select count(*) from public.orders
      where customer_phone = v_phone and placed_at > now() - interval '1 hour') >= 10 then
    raise exception 'too many orders — please call the restaurant';
  end if;

  -- hours / pause
  if v_scheduled is not null then
    if v_scheduled <= now() then raise exception 'scheduled time is in the past'; end if;
    if v_scheduled > now() + interval '7 days' then raise exception 'scheduled too far ahead'; end if;
    if not public.cd_is_open_at(c.hours, r.timezone, v_scheduled) then
      raise exception 'restaurant is closed at that time';
    end if;
    if c.capacity_per_slot is not null and
       (select count(*) from public.orders
        where restaurant_id = r.id and status not in ('cancelled','rejected','expired')
          and scheduled_for >= date_trunc('hour', v_scheduled)
                              + (floor(extract(minute from v_scheduled)/30) * interval '30 minutes')
          and scheduled_for <  date_trunc('hour', v_scheduled)
                              + (floor(extract(minute from v_scheduled)/30) * interval '30 minutes')
                              + interval '30 minutes') >= c.capacity_per_slot then
      raise exception 'that time slot is full';
    end if;
  else
    if c.paused_until is not null and c.paused_until > now() then
      raise exception 'restaurant is temporarily not taking ASAP orders';
    end if;
    if not public.cd_is_open_at(c.hours, r.timezone, now()) then
      raise exception 'restaurant is closed now — schedule for later';
    end if;
  end if;

  -- items: recompute from menu prices + option choice prices
  if jsonb_typeof(p->'items') <> 'array'
     or jsonb_array_length(p->'items') not between 1 and 30 then
    raise exception 'items required';
  end if;
  for line in select * from jsonb_array_elements(p->'items') loop
    v_qty := coalesce((line->>'qty')::int, 0);
    if v_qty not between 1 and 20 then raise exception 'bad quantity'; end if;
    select * into item from public.menu_items
     where restaurant_id = r.id and client_key = line->>'client_key'
       and archived_at is null;
    if not found then raise exception 'item not on the menu: %', line->>'client_key'; end if;
    if not item.in_stock then raise exception 'sold out: %', item.name; end if;
    v_unit := item.price_cents;
    v_opt := public.cd_clean(line->>'opt', 160);
    labels := case when v_opt = '' then '{}'::text[]
                   else string_to_array(v_opt, ', ') end;
    -- every label must be a real choice on this item; required groups met
    for opt_group in select * from public.item_options where item_id = item.id loop
      matched := 0;
      for choice in select * from jsonb_array_elements(opt_group.choices) loop
        if choice->>'name' = any(labels) then
          matched := matched + 1;
          v_unit := v_unit + coalesce((choice->>'price_cents')::int, 0);
          labels := array_remove(labels, choice->>'name');
        end if;
      end loop;
      if matched < opt_group.min_picks or matched > opt_group.max_picks then
        raise exception 'choose % for %', opt_group.name, item.name;
      end if;
    end loop;
    if coalesce(array_length(labels,1),0) > 0 then
      raise exception 'unknown option for %: %', item.name, labels[1];
    end if;
    v_food := v_food + v_unit * v_qty;
  end loop;

  -- money: minimum / fee / tip / tax (decision 5)
  if v_fulfilment = 'delivery' then
    if v_food < c.minimum_order_cents then
      raise exception 'minimum order for delivery is % cents', c.minimum_order_cents;
    end if;
    v_max_km := coalesce((c.delivery_zone->>'max_km')::numeric, 20);
    if v_distance is null or v_distance < 0 or v_distance > v_max_km then
      raise exception 'address is outside the delivery area';
    end if;
    v_fee := c.fee_base_cents
      + greatest(0, ceil(v_distance - c.fee_base_km))::int * c.fee_per_km_cents;
  end if;
  if v_tip < 0 or v_tip > v_food then raise exception 'tip out of range'; end if;
  if v_fulfilment = 'pickup' and v_tip > 0 and not c.pickup_tip_enabled then
    raise exception 'pickup tip is not enabled';
  end if;
  v_tax := round((v_food + v_fee) * c.tax_rate_bp / 10000.0)::int;
  v_total := v_food + v_fee + v_tip + v_tax;

  -- customer record (phone is identity; SMS verification is a later seam)
  insert into public.customers (phone, name)
  values (v_phone, v_name)
  on conflict (phone) do update set name = excluded.name
  returning id into v_customer_id;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  loop
    tries := tries + 1;
    v_number := 'QFC' || nextval('public.order_number_seq')::text;
    begin
      insert into public.orders (
        restaurant_id, order_number, customer_id, source, fulfilment, status,
        customer_name, customer_phone, delivery_address, allergy_note,
        scheduled_for, food_cents, discount_cents, delivery_fee_cents,
        tip_cents, tax_cents, total_cents, tracking_token_hash,
        idempotency_key)
      values (
        r.id, v_number, v_customer_id, v_source, v_fulfilment, v_status,
        v_name, v_phone,
        jsonb_build_object('text', v_address, 'notes', v_notes,
                           'distance_km', v_distance),
        nullif(v_allergy,''), v_scheduled, v_food, 0, v_fee, v_tip, v_tax,
        v_total, public.cd_hash_token(v_token), v_idem)
      returning * into v_order;
      exit;
    exception when unique_violation then
      if tries >= 5 then raise; end if;
    end;
  end loop;

  -- order lines with server prices (recompute unit incl. options again)
  for line in select * from jsonb_array_elements(p->'items') loop
    select * into item from public.menu_items
     where restaurant_id = r.id and client_key = line->>'client_key';
    v_unit := item.price_cents;
    v_opt := public.cd_clean(line->>'opt', 160);
    labels := case when v_opt = '' then '{}'::text[]
                   else string_to_array(v_opt, ', ') end;
    for opt_group in select * from public.item_options where item_id = item.id loop
      for choice in select * from jsonb_array_elements(opt_group.choices) loop
        if choice->>'name' = any(labels) then
          v_unit := v_unit + coalesce((choice->>'price_cents')::int, 0);
        end if;
      end loop;
    end loop;
    insert into public.order_items
      (order_id, restaurant_id, item_id, name_snapshot, price_cents, qty, options)
    values (v_order.id, r.id, item.id, item.name, v_unit,
            (line->>'qty')::int, jsonb_build_object('detail', v_opt));
  end loop;

  insert into public.order_events (order_id, restaurant_id, event, actor, detail)
  values (v_order.id, r.id, v_status,
          case when v_source = 'phone' then 'staff' else 'customer' end,
          jsonb_build_object('note',
            case when v_source = 'phone' then 'Phone order placed'
                 else 'Order placed' end));

  return jsonb_build_object('duplicate', false,
    'tracking_token', v_token, 'order', public.cd_order_json(v_order.id));
end $$;

-- ---------- customer tracking actions (token only) ----------
create or replace function public.get_order_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.orders := public.cd_order_by_token(p_token);
begin return public.cd_order_json(o.id); end $$;

create or replace function public.cancel_order_by_token(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders := public.cd_order_by_token(p_token);
  c public.restaurant_config;
begin
  select * into c from public.restaurant_config where restaurant_id = o.restaurant_id;
  if o.status not in ('new','awaiting_payment') then
    raise exception 'order can no longer be cancelled online — message the restaurant';
  end if;
  if o.scheduled_for is not null
     and o.scheduled_for - now() <= make_interval(secs => coalesce(c.scheduled_cutoff_hours,2) * 3600) then
    raise exception 'inside the cancellation cutoff — message the restaurant';
  end if;
  update public.orders set status = 'cancelled' where id = o.id;
  if o.status = 'new' then  -- paid (test) order: full system refund
    insert into public.refunds (order_id, restaurant_id, amount_cents, reason, kind, issued_by_name)
    values (o.id, o.restaurant_id, o.total_cents,
            'Customer cancelled before acceptance — full refund', 'system', 'system');
  end if;
  insert into public.order_events (order_id, restaurant_id, event, actor, detail)
  values (o.id, o.restaurant_id, 'cancelled', 'customer',
          jsonb_build_object('note','Customer cancelled before acceptance'));
  return public.cd_order_json(o.id);
end $$;

create or replace function public.message_order_by_token(p_token text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders := public.cd_order_by_token(p_token);
  v_body text := public.cd_clean(p_body, 500);
begin
  if length(trim(v_body)) = 0 then raise exception 'message is empty'; end if;
  if (select count(*) from public.messages
      where order_id = o.id and sender = 'customer'
        and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many messages — please call the restaurant';
  end if;
  insert into public.messages (order_id, restaurant_id, sender, body)
  values (o.id, o.restaurant_id, 'customer', v_body);
  return public.cd_order_json(o.id);
end $$;

create or replace function public.rate_order_by_token(p_token text, p_stars int, p_comment text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders := public.cd_order_by_token(p_token);
begin
  if p_stars not between 1 and 5 then raise exception 'stars must be 1-5'; end if;
  if o.status not in ('delivered','handed_over') then
    raise exception 'rating opens after delivery/pickup';
  end if;
  if o.rating is not null then raise exception 'already rated'; end if;
  update public.orders
     set rating = p_stars, rating_comment = public.cd_clean(p_comment, 300)
   where id = o.id;
  return public.cd_order_json(o.id);
end $$;

-- ---------- restaurant member actions ----------
-- App status words mapped to DB: delivery->picked_up, noshow->no_show.
create or replace function public.member_transition(
  p_order_id uuid, p_status text, p_note text default '',
  p_prep_minutes int default null, p_patch jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders; v_role text; v_status text;
  allowed text[];
begin
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'order not found'; end if;
  v_role := public.member_role(o.restaurant_id);
  if v_role is null then raise exception 'not a member of this restaurant'; end if;
  v_status := case p_status
    when 'delivery' then 'picked_up'
    when 'noshow' then 'no_show'
    when 'scheduled' then 'new'
    else p_status end;
  allowed := case o.status
    when 'awaiting_payment' then array['new','cancelled','expired']
    when 'new' then array['preparing','rejected','cancelled']
    when 'preparing' then array['ready','cancelled']
    when 'ready' then array['preparing','picked_up','handed_over','delivered','no_show']
    when 'picked_up' then array['delivering','delivered']
    when 'delivering' then array['delivered']
    else array[]::text[] end;
  if not (v_status = any(allowed)) then
    raise exception 'cannot move order from % to %', o.status, v_status;
  end if;
  update public.orders set
    status = v_status,
    prep_minutes = coalesce(p_prep_minutes, prep_minutes),
    accepted_at = case when v_status = 'preparing' and accepted_at is null
                       then now() else accepted_at end,
    promised_ready_at = case when v_status = 'preparing'
      then now() + make_interval(mins => coalesce(p_prep_minutes, prep_minutes, 25))
      else promised_ready_at end,
    ready_at = case when v_status = 'ready' then now() else ready_at end,
    delivered_at = case when v_status in ('delivered','handed_over')
                        then now() else delivered_at end,
    tracking_expires_at = case when v_status in ('delivered','handed_over')
                               then now() + interval '24 hours'
                               else tracking_expires_at end
  where id = o.id;
  -- reject / member-cancel of a paid order: full system refund, once
  if v_status in ('rejected','cancelled') and o.status in ('new','preparing','ready')
     and not exists (select 1 from public.refunds where order_id = o.id) then
    insert into public.refunds (order_id, restaurant_id, amount_cents, reason, kind, issued_by_name)
    values (o.id, o.restaurant_id, o.total_cents,
            coalesce(nullif(public.cd_clean(p_note,200),''), 'Order ' || v_status || ' — full refund'),
            'system', 'system');
  end if;
  insert into public.order_events (order_id, restaurant_id, event, actor, detail)
  values (o.id, o.restaurant_id, v_status, v_role,
          jsonb_build_object('note', public.cd_clean(p_note, 300),
                             'patch', coalesce(p_patch,'{}'::jsonb)));
  insert into public.audit_log (restaurant_id, actor, action, detail)
  values (o.restaurant_id, coalesce(auth.uid()::text,'member'),
          'order_transition', jsonb_build_object('order', o.order_number,
            'from', o.status, 'to', v_status, 'role', v_role));
  return public.cd_order_json(o.id);
end $$;

create or replace function public.member_refund(
  p_order_id uuid, p_amount_cents int, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders; v_role text; already int; cap int; v_name text;
begin
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'order not found'; end if;
  v_role := public.member_role(o.restaurant_id);
  if v_role not in ('manager','owner') then
    raise exception 'refunds need manager or owner access';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'refund amount must be positive';
  end if;
  if length(trim(coalesce(p_reason,''))) = 0 then
    raise exception 'a reason is required for every refund';
  end if;
  select coalesce(sum(amount_cents),0) into already
    from public.refunds where order_id = o.id;
  -- after delivery: food only, fee + driver tip stay (decision 4)
  cap := case when o.status in ('delivered','handed_over')
              then o.food_cents - o.discount_cents
              else o.total_cents end;
  if already + p_amount_cents > cap then
    raise exception 'refund exceeds the cap (% cents left)', greatest(0, cap - already);
  end if;
  select coalesce(manager_name, case when v_role='owner' then 'Owner' else 'Manager' end)
    into v_name from public.restaurant_members
   where restaurant_id = o.restaurant_id and user_id = auth.uid();
  insert into public.refunds (order_id, restaurant_id, amount_cents, reason,
    kind, issued_by_name, deduct_from_next_payout)
  values (o.id, o.restaurant_id, p_amount_cents,
          public.cd_clean(p_reason, 200), 'manager', v_name,
          exists (select 1 from public.payouts
                  where restaurant_id = o.restaurant_id
                    and created_at > o.placed_at));
  insert into public.order_events (order_id, restaurant_id, event, actor, actor_name, detail)
  values (o.id, o.restaurant_id, o.status, v_role, v_name,
          jsonb_build_object('note','Refund issued'));
  insert into public.audit_log (restaurant_id, actor, action, detail)
  values (o.restaurant_id, coalesce(auth.uid()::text,'member'), 'refund',
          jsonb_build_object('order', o.order_number,
            'amount_cents', p_amount_cents, 'by', v_name));
  return public.cd_order_json(o.id);
end $$;

create or replace function public.member_message(p_order_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders; v_body text := public.cd_clean(p_body, 500);
begin
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'order not found'; end if;
  if not public.is_member(o.restaurant_id) then
    raise exception 'not a member of this restaurant';
  end if;
  if length(trim(v_body)) = 0 then raise exception 'message is empty'; end if;
  insert into public.messages (order_id, restaurant_id, sender, body)
  values (o.id, o.restaurant_id, 'restaurant', v_body);
  return public.cd_order_json(o.id);
end $$;

create or replace function public.member_set_stock(
  p_restaurant_id uuid, p_client_key text, p_in_stock boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare item public.menu_items;
begin
  if not public.is_member(p_restaurant_id) then
    raise exception 'not a member of this restaurant';
  end if;
  update public.menu_items set in_stock = p_in_stock
   where restaurant_id = p_restaurant_id and client_key = p_client_key
     and archived_at is null
  returning * into item;
  if not found then raise exception 'item not found: %', p_client_key; end if;
  insert into public.audit_log (restaurant_id, actor, action, detail)
  values (p_restaurant_id, coalesce(auth.uid()::text,'member'), 'stock',
          jsonb_build_object('client_key', p_client_key, 'in_stock', p_in_stock));
  return jsonb_build_object('client_key', item.client_key, 'in_stock', item.in_stock);
end $$;

-- Staff-flippable: paused_until, auto_send, prep_default_min (decision 3).
-- Owner-only: pickup_tip_enabled, delivery/pickup enabled, minimum, fees, tax.
create or replace function public.member_set_config(p_restaurant_id uuid, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_role text := public.member_role(p_restaurant_id);
begin
  if v_role is null then raise exception 'not a member of this restaurant'; end if;
  if p_patch ?| array['pickup_tip_enabled','delivery_enabled','pickup_enabled',
                       'minimum_order_cents','fee_base_cents','fee_base_km',
                       'fee_per_km_cents','tax_rate_bp']
     and v_role <> 'owner' then
    raise exception 'those settings need owner access';
  end if;
  update public.restaurant_config set
    paused_until = case when p_patch ? 'paused_until'
      then nullif(p_patch->>'paused_until','')::timestamptz else paused_until end,
    auto_send = coalesce((p_patch->>'auto_send')::boolean, auto_send),
    prep_default_min = coalesce(
      least(180, greatest(1, (p_patch->>'prep_default_min')::int)), prep_default_min),
    pickup_tip_enabled = coalesce((p_patch->>'pickup_tip_enabled')::boolean, pickup_tip_enabled),
    delivery_enabled = coalesce((p_patch->>'delivery_enabled')::boolean, delivery_enabled),
    pickup_enabled = coalesce((p_patch->>'pickup_enabled')::boolean, pickup_enabled),
    minimum_order_cents = coalesce(
      least(100000, greatest(0, (p_patch->>'minimum_order_cents')::int)), minimum_order_cents),
    fee_base_cents = coalesce(
      least(10000, greatest(0, (p_patch->>'fee_base_cents')::int)), fee_base_cents),
    fee_base_km = coalesce(
      least(50, greatest(0, (p_patch->>'fee_base_km')::numeric)), fee_base_km),
    fee_per_km_cents = coalesce(
      least(10000, greatest(0, (p_patch->>'fee_per_km_cents')::int)), fee_per_km_cents),
    tax_rate_bp = coalesce(
      least(3000, greatest(0, (p_patch->>'tax_rate_bp')::int)), tax_rate_bp)
  where restaurant_id = p_restaurant_id;
  if not found then raise exception 'restaurant not set up'; end if;
  insert into public.audit_log (restaurant_id, actor, action, detail)
  values (p_restaurant_id, coalesce(auth.uid()::text,'member'), 'config',
          jsonb_build_object('patch', p_patch, 'role', v_role));
  return (select jsonb_build_object(
      'paused_until', paused_until, 'auto_send', auto_send,
      'prep_default_min', prep_default_min,
      'pickup_tip_enabled', pickup_tip_enabled,
      'delivery_enabled', delivery_enabled, 'pickup_enabled', pickup_enabled,
      'minimum_order_cents', minimum_order_cents,
      'fee_base_cents', fee_base_cents, 'fee_base_km', fee_base_km,
      'fee_per_km_cents', fee_per_km_cents, 'tax_rate_bp', tax_rate_bp)
    from public.restaurant_config where restaurant_id = p_restaurant_id);
end $$;

-- ---------- grants: RPCs only, no anon table writes ----------
revoke all on function public.cd_order_json(uuid) from public;
revoke all on function public.cd_order_by_token(text) from public;
revoke all on function public.get_public_shelf(text) from public;
revoke all on function public.place_order(jsonb) from public;
revoke all on function public.get_order_by_token(text) from public;
revoke all on function public.cancel_order_by_token(text) from public;
revoke all on function public.message_order_by_token(text, text) from public;
revoke all on function public.rate_order_by_token(text, int, text) from public;
revoke all on function public.member_transition(uuid, text, text, int, jsonb) from public;
revoke all on function public.member_refund(uuid, int, text) from public;
revoke all on function public.member_message(uuid, text) from public;
revoke all on function public.member_set_stock(uuid, text, boolean) from public;
revoke all on function public.member_set_config(uuid, jsonb) from public;
grant execute on function public.get_public_shelf(text) to anon, authenticated;
grant execute on function public.place_order(jsonb) to anon, authenticated;
grant execute on function public.get_order_by_token(text) to anon, authenticated;
grant execute on function public.cancel_order_by_token(text) to anon, authenticated;
grant execute on function public.message_order_by_token(text, text) to anon, authenticated;
grant execute on function public.rate_order_by_token(text, int, text) to anon, authenticated;
grant execute on function public.member_transition(uuid, text, text, int, jsonb) to authenticated;
grant execute on function public.member_refund(uuid, int, text) to authenticated;
grant execute on function public.member_message(uuid, text) to authenticated;
grant execute on function public.member_set_stock(uuid, text, boolean) to authenticated;
grant execute on function public.member_set_config(uuid, jsonb) to authenticated;

-- ---------- DEMO sample alignment (punjabi-kitchen-sample only) ----------
-- The customer preview menu and the 03 seed menu had drifted (names/prices).
-- Server recompute must match what the customer saw, so align the DEMO
-- restaurant's menu to the preview menu and give every item a client_key.
-- Guarded to the demo slug; real restaurants are untouched. in_stock is
-- preserved on re-run (stock toggles survive).
do $$
declare
  rid uuid;
  g_deals uuid; g_rec uuid; g_mains uuid; g_breads uuid; g_drinks uuid;
  spice jsonb := '[{"name":"Mild","price_cents":0},{"name":"Medium","price_cents":0},
                   {"name":"Hot","price_cents":0},{"name":"Extra hot","price_cents":0}]'::jsonb;
  extras jsonb := '[{"name":"Extra sauce","price_cents":150},
                    {"name":"Extra chicken","price_cents":500}]'::jsonb;
  it record;
begin
  select id into rid from public.restaurants
   where slug = 'punjabi-kitchen-sample' and status = 'demo';
  if rid is null then return; end if;

  -- backfill client_key on seed rows by name
  update public.menu_items set client_key = 'family'         where restaurant_id=rid and name='Family Feast (serves 4)';
  update public.menu_items set client_key = 'butter-chicken' where restaurant_id=rid and name='Butter Chicken';
  update public.menu_items set client_key = 'tikka'          where restaurant_id=rid and name='Chicken Tikka Masala';
  update public.menu_items set client_key = 'lamb'           where restaurant_id=rid and name='Lamb Curry';
  update public.menu_items set client_key = 'palak'          where restaurant_id=rid and name='Palak Paneer';
  update public.menu_items set client_key = 'garlic-naan'    where restaurant_id=rid and name='Garlic Naan';
  update public.menu_items set client_key = 'plain-naan'     where restaurant_id=rid and name='Plain Naan';
  update public.menu_items set client_key = 'mango-lassi'    where restaurant_id=rid and name='Mango Lassi';
  update public.menu_items set client_key = 'pop'            where restaurant_id=rid and name='Pop (355 ml)';

  insert into public.menu_groups (restaurant_id, name, sort_order, layout)
  select rid, 'Recommended', 2, 'signature'
  where not exists (select 1 from public.menu_groups where restaurant_id=rid and name='Recommended');
  insert into public.menu_groups (restaurant_id, name, sort_order, layout)
  select rid, 'Mains', 3, 'signature'
  where not exists (select 1 from public.menu_groups where restaurant_id=rid and name='Mains');
  insert into public.menu_groups (restaurant_id, name, sort_order, layout)
  select rid, 'Breads and Rice', 4, 'classic'
  where not exists (select 1 from public.menu_groups where restaurant_id=rid and name='Breads and Rice');
  insert into public.menu_groups (restaurant_id, name, sort_order, layout)
  select rid, 'Drinks and Extras', 5, 'drink_tiles'
  where not exists (select 1 from public.menu_groups where restaurant_id=rid and name='Drinks and Extras');
  select id into g_deals  from public.menu_groups where restaurant_id=rid and name='Deals';
  select id into g_rec    from public.menu_groups where restaurant_id=rid and name='Recommended';
  select id into g_mains  from public.menu_groups where restaurant_id=rid and name='Mains';
  select id into g_breads from public.menu_groups where restaurant_id=rid and name='Breads and Rice';
  select id into g_drinks from public.menu_groups where restaurant_id=rid and name='Drinks and Extras';

  for it in select * from (values
    ('family','Family Dinner for Four',5499,true,g_deals,1,true),
    ('lunch','Lunch Special',1299,true,g_deals,2,true),
    ('butter-chicken','Butter Chicken',1899,false,g_rec,1,true),
    ('garlic-naan','Garlic Naan',449,false,g_rec,2,true),
    ('biryani','Chicken Biryani',1749,false,g_rec,3,true),
    ('tikka','Chicken Tikka Masala',1849,false,g_mains,1,true),
    ('palak','Palak Paneer',1649,false,g_mains,2,true),
    ('chana','Chana Masala',1549,false,g_mains,3,true),
    ('lamb','Lamb Rogan Josh',2149,false,g_mains,4,false),
    ('plain-naan','Plain Naan',349,false,g_breads,1,true),
    ('rice','Basmati Rice',449,false,g_breads,2,true),
    ('raita','Raita',299,false,g_breads,3,true),
    ('mango-lassi','Mango Lassi',549,false,g_drinks,1,true),
    ('pop','Canned Pop',199,false,g_drinks,2,true),
    ('papad','Papadum (2)',349,false,g_drinks,3,true)
  ) as v(client_key,name,price_cents,is_offer,group_id,sort_order,in_stock) loop
    insert into public.menu_items
      (restaurant_id, group_id, client_key, name, price_cents, is_offer, in_stock, sort_order)
    values (rid, it.group_id, it.client_key, it.name, it.price_cents,
            it.is_offer, it.in_stock, it.sort_order)
    on conflict (restaurant_id, client_key) where client_key is not null
    do update set name = excluded.name, price_cents = excluded.price_cents,
                  is_offer = excluded.is_offer, group_id = excluded.group_id,
                  sort_order = excluded.sort_order;
  end loop;

  -- options matching the preview (spice + extras; pop choice)
  delete from public.item_options where restaurant_id = rid;
  insert into public.item_options
    (item_id, restaurant_id, name, required, min_picks, max_picks, choices, sort_order)
  select i.id, rid, 'Spice level', true, 1, 1, spice, 1
    from public.menu_items i
   where i.restaurant_id = rid
     and i.client_key in ('family','lunch','butter-chicken','biryani','tikka','palak','chana','lamb');
  insert into public.item_options
    (item_id, restaurant_id, name, required, min_picks, max_picks, choices, sort_order)
  select i.id, rid, 'Extras', false, 0, 2, extras, 2
    from public.menu_items i
   where i.restaurant_id = rid
     and i.client_key in ('family','lunch','butter-chicken','biryani','tikka','palak','chana','lamb');
  insert into public.item_options
    (item_id, restaurant_id, name, required, min_picks, max_picks, choices, sort_order)
  select i.id, rid, 'Choose one', true, 1, 1,
         '[{"name":"Coke","price_cents":0},{"name":"Diet Coke","price_cents":0},
           {"name":"Sprite","price_cents":0},{"name":"Ginger ale","price_cents":0}]'::jsonb, 1
    from public.menu_items i
   where i.restaurant_id = rid and i.client_key = 'pop';

  -- demo config matches customer page: $20 delivery minimum, 20 km zone
  update public.restaurant_config
     set minimum_order_cents = 2000,
         delivery_zone = coalesce(delivery_zone, '{"max_km":20}'::jsonb)
   where restaurant_id = rid;
end $$;
