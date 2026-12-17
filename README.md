# Standalone preview app (for home-screen testing)

This folder is the preview design v7 as its OWN site: `index.html` is the
default page (no .html in the URL) and `manifest.webmanifest` has
`start_url`/`scope`/`id` = `./`, so Add to Home Screen opens THIS preview
full-screen — fixing the bug where preview.html inside counterdoor-menu
pointed at the live site's manifest and the home-screen icon opened live
v1.15.0. v6 (Dec 17): closed-hours scheduling — menu/cart work while closed, checkout preselects Schedule with earliest slot = next opening + prep, ASAP disabled with explanation, Lunch Special judged against the order time — plus clarity rebalance (larger photos/text, looser spacing, full-bleed deal photos, offer label below the photo, no descriptive text on homepage deal cards). Icons: PNG 192/512 + maskable + apple-touch-icon 180 (iOS ignores
SVG home-screen icons). Preview ribbon kept so Noor can tell it apart.
Engine logic preserved from v1.15.0 (cart/checkout/verify/security); design layer rebuilt from scratch in v4 after Noor's Dec 17 audit (full-page cart, flush bottom bar, no added popup, compact checkout).
Intended repo: MdNurdeen/counterdoor-preview ->
https://mdnurdeen.github.io/counterdoor-preview/
Test code 123456, test payments only — see below.

---
# CounterDoor customer site — Preview design v7 (engine 1.15.0 + audit fixes + closed-hours scheduling + clarity)

Modern DIGITAL menu redesign, Dec 17 2026 (Noor: not printed-menu inspired; Apple/Uber design as inspiration only, no branding; non-serif; rounded-rectangle buttons, never pill). **Preview only — not live.**
Live v1.15.0 (`../app/`, mdnurdeen.github.io/counterdoor-menu) is untouched.
Noor compares side by side and decides before anything replaces live.

## What changed / what did not
- v7 (Dec 17 2026): deal rail gutter regression fixed (scroll-padding-inline
  so scroll-snap keeps first card aligned with heading/search, last card
  keeps right gutter, peek preserved) + standalone "Ordering for later is
  open" banner removed per Noor (compact closed badge + checkout time
  selection communicate it; closed-hours browse/add/schedule unchanged) + available-slot scheduling
  (select of real slots only — opening+prep lead, open hours, horizon,
  lunch window; no free datetime picker) + Add button restored half
  overlapping the card image (dish + deal cards, stepper same box).
- v5 (Dec 17 2026): all 18 findings from audit #2 fixed (delivery-area
  enforcement, persistent code lockout, tamper-evident verified proof,
  scroll restore, browser Back/Forward per view, reorder explanations,
  below-minimum block, search dedupe/multi-word, working tracking buttons,
  honest cart total/no preselected tip, inline schedule/postal/phone
  validation, dynamic open hours, 320px density, 44px targets, smaller
  images, theme-message origin check, desktop sticky bar) plus fresh-audit
  fixes (focus retention, offline order block, second-order rating reset).
  Checks: audit-v5 60/60, fresh 27/27, fresh2 19/19 — see
  ../preview-v5-qc/fix-report-2026-12-17.md. Client-only seams remain:
  real SMS/backend must rate-limit codes and own verification server-side.
- `app.js` — engine from v1.15.0 with the audit fixes above. Cart, guided checkout steps,
  auto-verify (test code 123456, labelled), card format flags, XSS escaping,
  price-rebuild tamper defence, code lockout, remembered verified phone,
  draft persistence, scroll fixes, tap counts: all engine behaviour unchanged.
- `index.html` — same structure/ids; only preview ribbon, title, version
  label ("Preview design v7"), theme switch, theme.js tag.
- `styles.css` — written from scratch; fallback palette = live v1.15.0 colours
  exactly (Dec 17 2026, Noor: embedded ordering copies the restaurant
  site colours, standalone fallback matches v1.15), forest
  green = tap-this only, modern sans-serif everywhere (Noor, Dec 17 2026), one spacing rhythm, one type
  scale, grouped inset cards with subtle separators, radius system (buttons 14, chips 10, inputs 12, cards 16, sheets 20), no field headers (floating mini-labels),
  one warnings family, full-page cart + bottom-sheet dish popup.
- `theme.js` — new, theme only (see below). No ordering logic.

## Dark mode / host theme hook (for whoever embeds this in a restaurant site)
Priority: **host restaurant website theme > customer choice > phone setting.**
The ordering page must match what the restaurant site around it is showing —
never restaurant-dark then ordering-light.
- On load: link/iframe the ordering page with `?theme=dark` or `?theme=light`.
- Live switch: parent window sends
  `postMessage({ type: "counterdoor-theme", theme: "dark" | "light" | "auto" }, "*")`
  ("auto" = host stops declaring; customer choice, then phone, takes over).
  Invalid shapes/values are ignored.
- Standalone: footer Auto / Light / Dark choice, remembered on device;
  Auto follows `prefers-color-scheme` and switches live, no reload.
- Theme is stamped on `<html data-theme>` before first paint (no white
  flash); `theme-color` meta matches the active theme.
- Integration seam: the restaurant site must actually pass its theme via
  the hook above; nothing here can detect a host theme it is not told about.

## Still temporary (same as v1.15.0)
Test code 123456, test payments (no Stripe/SMS yet; card fields must become
Stripe-hosted, card details never stored), sample menu/photos, simulated
tracking, client-only verification memory, postal-prefix delivery check.
