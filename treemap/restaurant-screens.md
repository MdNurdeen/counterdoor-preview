# CounterDoor — Restaurant app, screen by screen

Planning only — this does not build the restaurant app. Sequence: fix customer preview → build restaurant app → connect & sync both → later delivery company.
Customer page is the empty shelf: menu, deals, tax, delivery zone, hours, colours and layout all come from restaurant setup/database. Nothing is hard-coded in the customer page.

## 1 · Sign-in & owner access [Decided] — Staff + Manager + Owner

**Purpose:** Get the right person to the right level without passwords. The counter tablet works all day as Staff; money and prices stay locked until the owner unlocks them.

**On screen, top to bottom:**
- Restaurant name and logo
- Current mode badge: Staff / Manager / Owner
- Owner access button
- Connection status (online/offline, printer)

**Buttons & actions:**
- **Owner access** — Sends a text code to the owner phone; entering it unlocks menu editing, prices, Money, business settings, bank and subscription.
- **Lock now** — Owner mode returns to Staff immediately. It also auto-locks after a few idle minutes.
- **Change owner phone** — To plan: old number must confirm, with a safe recovery path if the phone is lost.

**Workflow:**
1. Tablet is signed in once as Staff and stays signed in.
2. Staff work orders, stock switches, pause and printer all day.
3. Owner taps Owner access, enters the text code, does owner work.
4. Owner mode auto-locks back to Staff.

**Empty state:** First ever open: guided setup starts (screen 12), not a blank login wall.

**Failure state:** No signal for the text code: owner areas stay locked, staff work continues, clear message says why. Never slide into account recovery without the owner.

**Syncs:** Access level and unlock/lock events are recorded in the database. Nothing here changes the customer page directly.

## 2 · Home = Orders [Decided] — Staff (Manager + Owner too)

**Purpose:** The home screen is today's work, not a dashboard. The app opens here so the kitchen sees live orders first.

**On screen, top to bottom:**
- Top bar: restaurant name, Open/Paused state, current prep time, Pause Orders
- Tabs with counts: Live · Ready · In Delivery · All
- Order cards, plain status words: Being Prepared, Ready for Pickup, Ready for Delivery, Picked Up, Being Delivered, Delivered
- Scheduled/upcoming orders with their times
- Message badge on any order card with an unread customer message

**Buttons & actions:**
- **Live / Ready / In Delivery / All tabs** — Filter the one list. Live is the opening view, sorted by urgency; delivered orders sink greyed-out to the bottom of All.
- **Pause Orders** — Stop new orders 15 / 30 / 60 minutes, then auto-resume. Softer option: raise prep time instead.
- **Prep time** — Set the current kitchen promise customers see (e.g. 25 min, raised when busy).
- **Mark Ready** — On Being Prepared cards, no tap into the order needed. Moves the order to Ready and notifies the driver/customer.
- **Handed to Customer** — On Ready pickup cards; completes the order. Ready delivery cards have no staff button — driver pickup moves them.
- **Forward to Delivery Company** — Lives in Orders where staff work (built with Part 3, designed now). Auto-send switch is in Settings.
- **Tap any card** — Opens the full order screen (screen 4).

**Workflow:**
1. New order arrives → alert (screen 3) → accepted order lands in Live as Being Prepared with full items on the card.
2. Kitchen cooks from the card; Mark Ready moves it to Ready (waiting minutes shown, orange after 10+).
3. Pickup handed over, or driver picks up → In Delivery → Delivered, greyed in All.
4. Scheduled orders sit in Upcoming; the loud alert fires at start-cooking time (scheduled time minus prep), not when placed.

**Empty state:** No live orders: calm empty state — 'No live orders. New orders will appear here with a loud alert.' Open/paused state and prep time still visible.

**Failure state:** Internet down: banner, ordering stops on the customer page, accepted orders stay visible, auto-reconnect with a back-online note. Late delivery shows extra time on the card, no sound alarm.

**Syncs:** Every status change syncs to the customer's tracking page and text updates. Pause state and prep-time promise sync to the customer page immediately.

## 3 · New-order alert + pre-accept [Decided] — Staff

**Purpose:** No paid order is ever missed or accepted blind. Staff see the whole order and choose the prep time before the kitchen commits.

**On screen, top to bottom:**
- Full-screen new-order takeover over whatever was open
- Order number, customer name, pickup or delivery, scheduled time if any
- Full items, options, spice, kitchen notes
- Money total and payment state (paid online, always)
- Prep-time selector, defaulting to the current prep time

**Buttons & actions:**
- **Accept order** — Accepts with the chosen prep time, joins Live as Being Prepared, and only now auto-prints the kitchen receipt.
- **Reject order** — Pick a specific reason; customer is refunded automatically and sent a polite message.
- **Item out of stock** — Mark the item out and send the order back for customer review/substitution before accepting.
- **Prep-time + / −** — Adjust this order's promise up or down before accepting.

**Workflow:**
1. Order placed and paid on the customer page.
2. Loud repeating alert takes over the tablet (and owner's phone if tablet is dead/closed).
3. Staff read the order, set prep time, Accept / Reject / out-of-stock review.
4. On Accept: receipt prints, customer gets accepted + time promise, order appears in Live.

**Empty state:** Not applicable — this screen only exists when an order arrives. If nobody accepts, the alert keeps repeating; it never silently expires.

**Failure state:** Printer offline never blocks Accept: clear 'Printer not connected' warning, reprint later from the order screen. Rejected/changed orders never print a wrong ticket because printing waits for Accept.

**Syncs:** Accept/reject and the prep promise sync to customer tracking and texts. Rejection triggers the refund record in the database and Money.

## 4 · Full order screen [Decided] — Staff (refunds: staff same-day, owner beyond)

**Purpose:** One screen holds the whole story of one order, so any question or complaint is answered from evidence, not memory.

**On screen, top to bottom:**
- Order number, status, pickup/delivery, placed/accepted/ready times
- Items with options, spice and kitchen notes
- Customer name, verified phone, delivery address, unit/buzzer, delivery notes
- Money split: food, tax, delivery fee, tip, card fee, refund if any
- Driver name, live location, GPS route and proof-of-delivery photo when delivered
- Message thread with the customer (and customer–driver chat, visible)
- Substitution, complaint and star rating when they exist

**Buttons & actions:**
- **Message customer / quick replies** — Reply inside the order; customer gets it by text and on tracking. New message = badge on the card + soft repeating sound until opened. No separate inbox.
- **Call customer** — Calls the verified phone number.
- **Print / Reprint** — Inside this screen only, never on the card — lost ticket, driver copy, bag copy.
- **Refund** — Staff: same-day, up to the order amount. Larger or older: owner access. Every refund shows on the owner's Money screen.
- **Substitution** — Text the customer an approve/decline link; no approval → call them, then finalize swap, partial refund or cancellation here, recorded on the order.
- **Forward to Delivery Company** — Send this delivery order to the connected delivery company (Part 3; auto-send setting in Settings).

**Workflow:**
1. Tap any card in Orders or History.
2. Read top to bottom: what, who, where, money, driver, timeline.
3. Act from here: message, print, refund, substitute, forward.
4. Back returns to the same list and tab.

**Empty state:** Driver section before assignment: 'No driver yet' with the expected next step, never a blank hole.

**Failure state:** Missing proof photo or GPS: shown as missing, plainly. Refund failure shows the reason and leaves the order unchanged — no silent failures.

**Syncs:** Messages, refunds, substitution decisions and status all write to the order record; customer sees messages and status on tracking in real time.

## 5 · Menu [Decided] — Staff: stock only · Owner: edit

**Purpose:** What the owner puts here is exactly what customers see. Saved changes go live on the customer page immediately — no publish step.

**On screen, top to bottom:**
- Search box
- Groups/categories in owner-chosen order (Curries, Breads, Vegetarian…)
- Item rows: photo, name, price, In Stock / Out of Stock switch
- Morning reminder card when items were left out of stock overnight

**Buttons & actions:**
- **In Stock / Out of Stock switch** — Staff can flip this and nothing else. Out-of-stock items disappear/disable on the customer page at once.
- **Tap item (owner)** — Edit photo with crop/zoom/fit and live preview, name, description, price, options/extras/spice, tags (vegetarian, halal, spicy). Warns if a photo is too small or blurry; never stretched.
- **Add Item** — New item into a group, same editor.
- **Add / reorder group** — Owner-defined groups in owner-chosen order; drag items inside a group.
- **Import menu** — Paste a menu link or upload photo/PDF/scan; system builds the menu; owner confirms every price once before it goes live. Never auto-publish an import.
- **Morning reminder: Back today? Yes/No** — One tap per item left out of stock last night.

**Workflow:**
1. Owner builds groups and items once (or imports and confirms prices).
2. Day to day, staff only flip stock switches.
3. Owner edits prices/photos anytime behind owner access; customer page updates on save.

**Empty state:** No items yet: guided first step — import a menu or add the first item, with a sample shown as sample.

**Failure state:** Import misreads a price: nothing goes live until the owner confirms each price. Photo upload failure keeps the old photo and says so.

**Syncs:** Groups, items, photos, prices, options, tags and stock sync to the customer shelf and database. The customer page holds no menu of its own.

## 6 · Offers [Decided] — Owner (staff can pause an offer)

**Purpose:** Deals and recommended items that pull orders in. Recommendation: its own screen reached from Menu (Offers tab inside Menu), not a separate bottom tab — offers are menu content, and staff should not need another place to check.

**On screen, top to bottom:**
- Active offers list with on/off state and schedule
- Offer type: % off, buy-one-get-one, bundle/family deal, lunch deal
- Serves and price-per-person on bundles
- Recommended items picker
- Where the offer shows: Deals row / filter tab on the customer page

**Buttons & actions:**
- **Create offer** — Pick items or a bundle, set the deal (20% off, BOGO, family bundle), price, serves, and schedule (e.g. lunch hours, weekdays). The deal is written on the customer card, contents on tap.
- **Pause / resume offer** — Staff-safe switch for when the kitchen is slammed or an ingredient runs out.
- **Recommended items** — Owner-picked items for the Recommended row/tab.
- **End offer** — Removes it from the customer page immediately; past orders keep their prices.

**Workflow:**
1. Owner creates the offer and its schedule.
2. It appears on the customer Deals row only inside its schedule.
3. Orders with the offer show the deal and savings in the money split.
4. Owner pauses or ends it anytime; no stuck discounts.

**Empty state:** No offers: 'No offers running' plus one clear Create offer button and a plain example.

**Failure state:** Offer items go out of stock: offer hides or shows unavailable honestly — never sells what the kitchen cannot make. Promo cost is the owner's decision and money; no competitor comparison anywhere in the product.

**Syncs:** Offers, schedules and recommended items sync to the customer shelf (deal cards, filter tabs) and database. Discount amounts land in each order's money split.

## 7 · Your Page — shelf designer [Decided] — Owner

**Purpose:** How the empty customer shelf looks is in the owner's hands, with guardrails so it always stays readable, fast and professional on a phone.

**On screen, top to bottom:**
- Live phone preview of the customer page, updating as they edit
- Logo, colour theme, font
- Drag-and-drop blocks: header/hero (optional), delivery–pickup placement, deals, menu groups, cart left or right
- Per-section layout choice: signature, classic list, grid, slide row, compact rows, deal card, no-photo, drink tiles
- Filter tabs the owner builds and names (Recommended, Deals, Vegetarian…)

**Buttons & actions:**
- **Drag block** — Move a section up/down or in/out; preview updates instantly. Header can be removed entirely for embedding in the restaurant's own website.
- **Layout per section** — Owner's own items shown in each display style; pick one per section and it becomes part of the shelf. Drinks as a slide row is the classic case.
- **Colours / logo / font** — Customer page takes them over automatically; embedded ordering matches the restaurant website's colours and theme.
- **Save** — Goes live on save — no separate publish step. Guardrails block unreadable text, tiny tap targets and squeezed photos.

**Workflow:**
1. Owner arranges blocks and layouts against the live preview.
2. Saves; customers see the new shelf immediately.
3. Revisit anytime — the design is config in the database, not code.

**Empty state:** New restaurant: a clean default shelf from their menu, ready to adjust — never a blank page.

**Failure state:** A colour choice that makes text unreadable is blocked with a plain explanation and a safe alternative.

**Syncs:** Layout blocks, layouts per section, filter tabs, logo, colours and font are database config that fills the customer shelf. Nothing is hard-coded in the customer page.

## 8 · Money tab [Decided] — Owner only (Manager: daily summary)

**Purpose:** The owner's money picture in plain numbers: what sold, what is owed, what was paid out. No comparison against DoorDash or any other company, anywhere.

**On screen, top to bottom:**
- Today: sales, order count, average order (manager sees this daily summary)
- Day-by-day sales bar graph
- Pickup vs delivery split
- Delivery-side amounts per order and in total
- Balance waiting and payouts sent to bank
- Refunds list: order, amount, who did it
- Card-processing fees per payout
- Item sales: best sellers and items that do not sell
- Customer funnel counts: opened menu → added to cart → checkout → verified phone → payment → completed

**Buttons & actions:**
- **Date range** — Today / week / month views of the same numbers.
- **Tap a refund** — Opens that order's full screen with the refund record.
- **Tap an item** — Jumps to that item in Menu to fix price, photo or drop it.
- **Payout details** — Shows the batched bank payout and what it contains. Daily automatic payout standard; weekly only if the owner asks.

**Workflow:**
1. Orders complete; money splits per order: food + tax to the restaurant, delivery fee + tip to the delivery side (own driver: fee + tip stay with the restaurant).
2. Card fee is absorbed by the restaurant and shown per payout.
3. Payout batches to the bank; CounterDoor's monthly invoice is separate — never a cut of orders, restaurant money never sits in CounterDoor's account.

**Empty state:** No sales yet: zeros with plain labels and what will appear after the first order — demo mode says demo.

**Failure state:** Payout problem (bank details wrong): clear warning here and in Settings, orders keep working, money waits visibly — never disappears.

**Syncs:** Reads from orders/refunds/payout records in the database. Nothing on this screen changes the customer page.

## 9 · Order history tab [Decided] — Staff (archive download: Owner)

**Purpose:** Every past order, findable in seconds, with the full evidence attached.

**On screen, top to bottom:**
- Past orders grouped by day, newest first, loaded in pages
- Search: customer phone, address, driver name, order number
- Filters: All · Pickup · Delivery · Refunded · Complaints · Low rating

**Buttons & actions:**
- **Search / filter** — Narrows the list; counts show what matched.
- **Tap an order** — Opens the same full order screen: items, money split, timeline, GPS route, proof photo, messages, rating, refund record.
- **Reprint / message / refund** — From the full order screen; refund follows the same-day staff rule, older needs owner access.
- **Download archive (owner)** — Orders older than the in-app year, downloadable.

**Workflow:**
1. Complaint comes in days later.
2. Search the phone number or address.
3. Open the order: timeline, proof photo, messages and money tell the whole story.
4. Reply or refund from evidence, not memory.

**Empty state:** No matches: says what was searched and offers to clear filters — never a silent blank list.

**Failure state:** Very old order: archived state shown plainly with the owner download path. List stays fast with paging and compressed photos.

**Syncs:** Reads the order records; actions (message, refund) write back to the same order and show in Money.

## 10 · Settings — staff everyday [Decided] — Staff

**Purpose:** The small daily fixes staff must do without calling the owner.

**On screen, top to bottom:**
- Internet and printer status, always visible
- Printer: reconnect, test print
- Alert volume and test sound
- Current prep time
- Pause orders
- Today's open/close change
- Text size and language
- Help / support

**Buttons & actions:**
- **Reconnect printer / Test print** — Fixes the common printer drop; test ticket confirms it.
- **Alert volume / Test sound** — New-order loudness staff can actually hear in a kitchen.
- **Prep time / Pause** — Same controls as the Orders top bar, for when staff are already in Settings.
- **Today's hours** — Close early or open late today only — permanent hours stay owner-only.

**Workflow:**
1. Something small breaks mid-shift.
2. Staff open Settings, see status first, fix it with one labelled button.
3. Back to Orders; nothing here can change prices or money.

**Empty state:** All healthy: green status lines, no warnings to dismiss.

**Failure state:** Printer offline: warning with the reconnect step; accepting orders is never blocked. Internet down: banner here and on Orders.

**Syncs:** Prep time, pause and today's hours sync to the customer page immediately. Printer/alert settings are local to the device.

## 11 · Settings — owner business [Decided] — Owner

**Purpose:** The business rules behind owner access: hours, delivery area, tax, bank. This is where the customer page gets its facts — from setup/database, never hard-coded.

**On screen, top to bottom:**
- Permanent opening hours, closed days, holiday overrides
- Delivery zone, delivery fee formula (base radius + per-km, e.g. $5 up to 3 km, +$1/km), minimum order
- Tax percentage
- Restaurant name, logo, colours
- Bank and payout details
- Subscription (monthly software invoice)
- Owner phone number
- Delivery connection on/off and Auto-send switch

**Buttons & actions:**
- **Edit hours / holidays** — Customer page open/closed and schedule slots follow the restaurant timezone and these hours. Closed still allows browsing and scheduling for opening.
- **Delivery zone + fee formula** — Zone lives here in setup/database. Customer checkout enforces it before payment; exact fee shows in the total.
- **Minimum order** — Owner's decision; clear in cart/checkout when it blocks an order, not cluttering the menu top.
- **Bank / payout** — Required before real paid orders; demo go-live works without it and says so plainly.
- **Auto-send switch** — On: every delivery order forwards to the delivery company automatically. Off: staff press Forward per order in Orders. The switch lives here, not on order screens.

**Workflow:**
1. Owner unlocks with phone code.
2. Changes a rule, saves.
3. Customer page, checkout enforcement and money split follow the new rule immediately.

**Empty state:** Not set up yet: each missing piece is labelled with what it blocks (e.g. 'Add bank details to take real paid orders').

**Failure state:** Invalid bank details or a zone that excludes the restaurant itself: blocked with a plain reason before saving.

**Syncs:** All of this is database config syncing to the customer shelf, checkout and money split. This screen is the source of truth the shelf reads.

## 12 · Setup / onboarding [Decided] — Owner (done-for-you help offered)

**Purpose:** A non-technical, possibly older owner gets live without help — or we set it up remotely and hand over the login. We never keep the owner's credentials.

**On screen, top to bottom:**
- One question per screen, big buttons, plain words
- Progress saved at every step — stop and resume anytime

**Buttons & actions:**
- **Phone code** — Owner sign-in created, no password.
- **Name, address, hours** — The basics customers see.
- **Menu: link, photo/PDF upload, or manual** — System builds the menu; owner confirms every price once before live.
- **Delivery area and minimum** — Zone and fee formula with a plain example total.
- **Bank and printer** — Skippable for demo; required for real paid orders, said plainly.
- **Customer preview** — See exactly what customers will see.
- **Go Live** — Ordering link ready for their website or Google profile.

**Workflow:**
1. Owner answers one question at a time.
2. Menu import is confirmed price by price.
3. Preview, Go Live, first test order together.

**Empty state:** Half-finished setup resumes at the exact step, with what is already done ticked.

**Failure state:** Import fails or reads badly: manual entry path offered, nothing half-published. Demo go-live without bank shows the full flow; real orders wait for payout setup.

**Syncs:** Everything entered lands in the database config and menu that fill the customer shelf.

## 13 · Failure states [Decided] — Staff + Owner

**Purpose:** No silent failures anywhere. Every problem shows what happened and the next step, in plain words, where the person already is.

**On screen, top to bottom:**
- Printer not connected warning (Orders + Settings)
- Internet down banner (tablet) and polite pause message (customer page)
- Back-online note after reconnect
- Owner-phone alert when the tablet is dead or the app is closed

**Buttons & actions:**
- **Reprint from order screen** — Once the printer reconnects, the ticket prints from the full order screen.
- **Keep working offline** — Accepted orders stay visible; new ordering pauses rather than taking paid orders nobody sees.
- **Owner phone alert** — New orders also alert on the owner's phone so a dead tablet never loses an order.

**Workflow:**
1. Failure happens mid-shift.
2. Screen says what broke, what still works, and the one next step.
3. Fix it, see the back-online/reconnected confirmation, carry on.

**Empty state:** All healthy is the empty state: status lines green, nothing to dismiss.

**Failure state:** This screen is the failure state. The rule: never block accepting an order for a printer, never take a paid order nobody can see, never fail silently.

**Syncs:** Connection and pause states sync to the customer page so customers see an honest message instead of a broken checkout.

## One order, end to end across screens

1. Customer orders and pays online on the shelf (delivery/pickup, address, phone code, tip in summary, payment).
2. New-order alert takes over the restaurant tablet; staff check the pre-accept screen and Accept with a prep time — receipt auto-prints now.
3. Order sits in Live with full items; customer tracking shows Being Prepared with the time promise.
4. Staff Mark Ready. Pickup: Handed to Customer. Delivery: Forward to Delivery Company (or auto-send), driver picks up → In Delivery.
5. Customer messages land as a badge on the order card; staff reply inside the full order screen.
6. Delivered with proof photo; customer leaves one star rating. Money splits per order and batches to the bank; the order moves to History with full evidence.

## Open decisions

- **Offers placement** [To plan] — Recommendation: Offers as a tab inside Menu, not a fifth bottom tab. Noor to confirm.
- **Owner phone change / recovery** [To plan] — Old-number confirmation and lost-phone recovery path still to plan.
- **Name and domains** [To plan] — CounterDoor doubted; decide before cards/signing restaurants. Domains not bought.
- **Final pricing** [To plan] — $149/month first location is working price; ~$70–80 extra branch; rural own-driver ordering-only price undecided. $199 setup waived on 12-month commitment — decided.
- **Payout timing** [To plan] — Stripe Canada timing (~3 business days, first ~7) to verify before quoting owners.
- **SMS + Stripe accounts** [To plan] — Real accounts in Noor's name at connect time; test code 123456 and test payments until then.
- **Database & sync build** [To plan] — Tables, row-level security, server geocoding for delivery zone — designed in tree, built at connect step.
- **Delivery company (Part 3)** [To plan] — Parked until Parts 1–2 built and owners want the connection.
