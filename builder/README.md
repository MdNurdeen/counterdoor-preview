# CounterDoor owner setup + customer shelf (preview)

New direction (Noor, Dec 17 2026): the customer page is an empty shelf.
Everything on it comes from the owner setup.

- `index.html` — owner setup/builder: 1) menu builder, 2) drag-and-drop
  shelf designer with live phone preview, 3) business settings
  (name/colour/hours/tax/delivery formula/area/minimum/prep).
- `order.html` — customer ordering page rendered only from the config:
  blocks in owner-chosen order, header optional, delivery/pickup placement,
  per-category display style (big-photo cards / list / slide row), deals
  row with offer labels, cart as full page, checkout as small cards
  completed one by one, tax calculated at the end after address,
  auto-verify (test code 123456, labelled), available-only schedule slots,
  closed hours never lock out browsing/adding/scheduling.
- `config.js` — the data model. Shape mirrors a future Supabase row
  (`restaurants(id, name, config jsonb)`). Preview persistence is
  localStorage + BroadcastChannel, so setup and customer page sync live
  in the same browser only. No real backend/SMS/Stripe yet — test mode
  is labelled on both pages.

Sample data: Punjabi Kitchen, clearly a starting point the owner edits.
Live site v1.15.0 (counterdoor-menu) is untouched by this preview.

## Added Dec 17 ~05:56-05:58 AST (Noor)
- Colours first-class in Shelf design: 8 palette presets + custom picker, live preview, auto contrast (button text and coloured text adjust to stay readable in light/dark).
- Brand uploads: logo upload, font style presets (Modern / Rounded / Clean geometric / Classic serif headings) + font file upload; customer page takes them over automatically.
- Placement: cart top-left or top-right, hero photo on/off, header block optional/draggable, delivery-pickup top or bottom.
- Owner-defined groups (rename/add/delete), item order up/down within a group, item tags (vegetarian, non-vegetarian, curry...).
- Owner-built filter tabs: name them anything, each shows everything / deals / a tag / a group.
