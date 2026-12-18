-- CounterDoor seed: SAMPLE Punjabi Kitchen only (test data, labelled).
-- Run after 01 + 02. No auth users are seeded: owner membership + PIN
-- codes are created during real setup, never from seed files.

insert into public.restaurants (id, name, legal_name, slug, timezone, address, status)
values ('00000000-0000-4000-8000-000000000001',
        'Punjabi Kitchen (SAMPLE)', 'Sample Kitchen Inc.',
        'punjabi-kitchen-sample', 'America/Halifax',
        'Sample address, Halifax NS', 'demo')
on conflict (slug) do nothing;

insert into public.restaurant_config
  (restaurant_id, fee_base_cents, fee_base_km, fee_per_km_cents,
   minimum_order_cents, tax_rate_bp, prep_default_min, hours)
values ('00000000-0000-4000-8000-000000000001', 500, 3, 100, 1500, 1500, 25,
  '{"mon":{"open":"11:00","close":"22:00"},"tue":{"open":"11:00","close":"22:00"},
    "wed":{"open":"11:00","close":"22:00"},"thu":{"open":"11:00","close":"22:00"},
    "fri":{"open":"11:00","close":"23:00"},"sat":{"open":"11:00","close":"23:00"},
    "sun":{"open":"12:00","close":"21:00"}}'::jsonb)
on conflict (restaurant_id) do nothing;

insert into public.menu_groups (id, restaurant_id, name, sort_order, layout) values
  ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','Deals',1,'deal'),
  ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001','Curries',2,'signature'),
  ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000001','Breads',3,'classic'),
  ('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000001','Vegetarian',4,'signature'),
  ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000001','Drinks',5,'drink_tiles')
on conflict (id) do nothing;

insert into public.menu_items
  (restaurant_id, group_id, name, description, price_cents, is_offer, tags, in_stock, sort_order) values
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','Family Feast (serves 4)','2 curries, dal, 4 naan, rice',6499,true,'{}',true,1),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','Buy 1 Get 1 Biryani','Weekdays till 4 PM',1799,true,'{}',true,2),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000012','Butter Chicken','Tomato-butter, mild to hot',1899,false,'{halal-option}',true,1),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000012','Chicken Tikka Masala','Charred tikka, spiced tomato',1849,false,'{}',true,2),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000012','Lamb Curry','Slow-cooked, house garam masala',1999,false,'{}',false,3),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000012','Palak Paneer','Spinach, paneer, ginger',1699,false,'{vegetarian}',true,4),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013','Garlic Naan','Tandoor, garlic butter',449,false,'{}',true,1),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013','Plain Naan','Tandoor flatbread',399,false,'{}',true,2),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014','Veg Biryani','Seasonal vegetables, raita',1599,false,'{vegetarian}',false,1),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014','Dal Tadka','Yellow dal, ghee tadka',1499,false,'{vegetarian}',true,2),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000015','Mango Lassi','Yogurt, mango',599,false,'{}',true,1),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000015','Pop (355 ml)','Coke, Sprite, Canada Dry',249,false,'{}',true,2);

insert into public.subscriptions (restaurant_id, status)
values ('00000000-0000-4000-8000-000000000001','trial');
