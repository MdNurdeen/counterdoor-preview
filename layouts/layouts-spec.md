# CounterDoor shelf layout library — spec

Dec 17, 2026. Noor: "First we should design some layouts, for different
kind of menu items. Basically designing the shelf."

The customer page is an empty shelf. Each menu section the owner builds
gets one display layout, chosen in setup with their own dishes previewed.
Gallery: `index.html` in this folder (sample Punjabi Kitchen data only).

## Layouts

| # | Owner-facing name | Best for | Shape |
|---|---|---|---|
| 1 | Signature card | Chef specials, signature mains (1–3 dishes) | Full-width photo 16:10, name + price under, Add half-overlapping photo |
| 2 | Classic list | Everyday mains, curries, most sections | Text left, 112px photo right at 390px width, Add half-overlapping photo |
| 3 | Two-column grid | Appetizers, desserts, long visual sections | 2 columns, 4:3 photos, name/tag/price under |
| 4 | Slide row | Recommended, popular, seasonal | Left-right swipe, 238px cards, next card peeks, first card aligned to heading gutter |
| 5 | Compact rows | Breads, sides, extras, sauces | 56px thumb or none, price + Add right, fast multi-add |
| 6 | Deal & bundle card | Offers, family bundles | Slide row, 272px cards, offer label under photo (never on food), contents in tapped "What's inside" detail |
| 7 | No-photo list | Restaurants without good photos yet | Type-led rows, price + Add right, still designed |
| 8 | Drink tiles | Cans, bottles, lassis, shakes | Tall 132×168 tiles in a slide row, flavour choice noted |

Plus a combined shelf example (deals slide + mains classic + breads
compact + drinks slide) at the end of the gallery.

## Recommended defaults by item kind

The setup suggests a layout from the section kind; the owner can always
override per section. Defaults exist so a non-technical owner gets a good
shelf without deciding anything.

| Item kind | Default layout | Owner override |
|---|---|---|
| Deals / bundles | Deal & bundle card | Slide row (offer label kept) |
| Recommended / popular | Slide row | Grid, Classic list |
| Signature / chef specials | Signature card | Classic list |
| Mains / curries / entrées | Classic list | Grid, Signature (max ~3 items advised) |
| Appetizers / starters | Two-column grid | Classic list, Slide row |
| Desserts | Two-column grid | Slide row |
| Breads / sides / extras / sauces | Compact rows | Classic list |
| Drinks (cans/bottles) | Drink tiles | Compact rows |
| Drinks (house-made) | Drink tiles | Slide row, Grid |
| Any section, no photos | No-photo list (auto when items lack photos) | Compact rows once photos exist |
| Long section (15+ items) | Classic list or Grid | Slide row discouraged — hidden items don't sell |

## Guardrails (owner freedom inside a frame)

- Layout choice is per section, never per item — one section, one rhythm.
- Signature card: warn past 3 items (page gets very long); suggest
  Classic list for the rest.
- Slide rows: first card's left edge aligns with the section heading
  gutter (20px at 390px), next card always peeks so swipe is obvious.
  `scroll-padding-left` must match the gutter or scroll-snap pulls the
  first card flush to the screen edge (measured regression, fixed).
- Add button half-overlaps the photo on every photo layout
  (22px of its 38px height in the gallery); stepper replaces it in the
  same spot, nothing jumps.
- No text written over food photos, ever. Offer labels sit under the
  photo. Deal contents live in the tapped detail, not on the card.
- Photos: big and clear — Classic list photo 112px at 390px width
  (104px at 320px), grid/slide/deal photos larger. Never squeezed to
  fit more in; spacing is v3-clean, tightened only slightly.
- Names and prices ≥14px (gallery uses 15–18px). Helper text smaller
  and quiet. Veg/non-veg tag and options line ("Choose spice level",
  "Choose flavour") shown where relevant, once, not duplicated.
- Sold out is honest: photo greyed, "Sold out" button disabled in the
  Add spot — never a dead-looking Add.
- Colours, logo, font come from setup; layouts only arrange. Buttons
  are rectangles with softened corners, never full pills. Non-serif,
  cool-white background, charcoal + forest green as the sample theme.
- Phone is the product; desktop only needs to not be broken (gallery
  caps at 560px column).

## Core vs optional (recommendation)

- Core (build into setup first): Classic list, Slide row, Compact rows,
  Deal & bundle card, No-photo list. These five cover almost every
  restaurant section.
- Optional (add when setup matures): Signature card, Two-column grid,
  Drink tiles. Valuable, but a restaurant can launch well without them.

## Honest limits of this gallery

- Sample data/photos only; Add/stepper and cart count are gallery-only
  (no real cart, checkout, or backend).
- Drink tiles reuse sample photos; real can/bottle shots come from the
  owner. Sweet lassi / masala chai tiles reuse other drink photos.
- Layouts are shown at one theme (charcoal + forest green); owner
  colour/font takeover is the builder's job, not proven here.
