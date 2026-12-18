"use strict";
/* CounterDoor customer ordering.
   Data layer: MENU below is the local seed. TODO seam: replace loadMenu()
   with a Supabase fetch once schema.sql is applied and the anon key exists.
   Supabase project ref: rdvoqnplljmwikmqquuw
   (https://rdvoqnplljmwikmqquuw.supabase.co). No keys are invented here.
   Payments: Stripe seam in checkout — Apple Pay + card element mount once
   Stripe keys exist. Card details never touch our servers.
   Phone codes: SMS provider seam — sendCode()/verifyCode() are stubs that
   say plainly they are not connected yet. No silent failures. */

/* TODO: remove TEST_CODE when real SMS verification is connected.
   Temporary so the full flow can be reviewed before SMS setup. */
const TEST_CODE = "123456";

const RESTAURANT = {
  id: "punjabi-kitchen",
  name: "Punjabi Kitchen",
  cuisine: "North Indian",
  city: "Halifax",
  open: true,
  pickupMinutes: 20,
  deliveryMinutes: [35, 45],
  /* Delivery fee (owner-set in restaurant app, behind owner access):
     base fee covers up to includedKm, then perKmCents per extra km
     (started km). Sample values only. */
  deliveryBaseFeeCents: 500,
  deliveryIncludedKm: 3,
  deliveryPerKmCents: 100,
  /* Delivery zone is owner setup/database data, never page logic
     (Noor, Dec 17). Sample zone below: postal-prefix -> approx km.
     Production reads the zone + fee formula from the restaurant
     setup; enforcement here only applies whatever config says. */
  deliveryZone: {
    label: "Halifax peninsula and nearby",
    maxKm: 20,
    postalKm: { B2W:7, B2Y:6, B3A:8, B3B:9, B3H:2, B3J:1, B3K:3, B3L:4, B3M:6, B3N:8, B3P:5, B3S:10, B3T:12, B3V:14, B3W:9, B3X:11, B3Y:13, B3Z:15, B4A:9, B4B:11, B4C:13, B4E:16, B4G:18, B4H:17 },
  },
  timezone: "America/Halifax",
  hours: { openHour: 11, closeHour: 22, opensAt: "11 a.m.", closesAt: "10 p.m.", today: "11 a.m. \u2013 10 p.m." },
  lunch: { days: [1,2,3,4,5], untilHour: 15 },
  lat: 44.6425, lon: -63.5780, /* sample restaurant location */
  minimumDeliveryCents: 2000,
  taxRate: 0.15, // Nova Scotia HST
  scheduleMaxDays: 3,
  /* Sample seed details — replaced by each restaurant's real details. */
  address: "1234 Spring Garden Road, Halifax, NS",
  phoneDisplay: "(902) 555-0142",
  phoneHref: "tel:+19025550142",
  /* hours/zone labels derive from config above */
};

const MENU = [
  { id: "deals", title: "Deals", note: "Save when you order direct.", items: [
    { id: "family", tags:["Spicy option"], image: "images/family.jpg", name: "Family Dinner for Four", desc: "Butter chicken, chana masala, four naan, basmati rice, and four drinks.", priceCents: 5499, badge: "Deal", dealLabel: "Family bundle · Serves 4", meta: "$13.75 per person", options: spiceOptions() },
    { id: "lunch", tags:["Spicy option"], image: "images/lunch.jpg", name: "Lunch Special", desc: "Any curry, rice, and naan. Weekdays until 3 p.m.", priceCents: 1299, badge: "Deal", dealLabel: "Lunch bundle · Until 3 p.m.", meta: "Curry + rice + naan in one price", options: spiceOptions() },
  ]},
  { id: "rec", title: "Recommended", note: "Most ordered at Punjabi Kitchen.", items: [
    { id: "butter-chicken", tags:["Spicy option"], image: "images/butter-chicken.jpg", name: "Butter Chicken", desc: "Tandoor-roasted chicken simmered in tomato and butter sauce.", priceCents: 1899, badge: "Most ordered", options: spiceOptions() },
    { id: "garlic-naan", tags:["Vegetarian"], image: "images/garlic-naan.jpg", name: "Garlic Naan", desc: "Fresh from the tandoor, brushed with garlic butter.", priceCents: 449, options: [] },
    { id: "biryani", tags:["Spicy option"], image: "images/biryani.jpg", name: "Chicken Biryani", desc: "Layered basmati rice, saffron, crispy onions, raita on the side.", priceCents: 1749, options: spiceOptions() },
  ]},
  { id: "mains", title: "Mains", note: "Curries made to order — pick your spice level.", items: [
    { id: "tikka", tags:["Spicy option"], image: "images/tikka.jpg", name: "Chicken Tikka Masala", desc: "Charred chicken in a spiced tomato-cream sauce.", priceCents: 1849, options: spiceOptions() },
    { id: "palak", tags:["Vegetarian","Spicy option"], image: "images/palak.jpg", name: "Palak Paneer", desc: "Spinach curry with house-made paneer. Vegetarian.", priceCents: 1649, options: spiceOptions() },
    { id: "chana", tags:["Vegan","Spicy option"], image: "images/chana.jpg", name: "Chana Masala", desc: "Chickpeas in a tangy tomato and onion masala. Vegan.", priceCents: 1549, options: spiceOptions() },
    { id: "lamb", tags:["Spicy"], image: "images/lamb.jpg", name: "Lamb Rogan Josh", desc: "Slow-cooked lamb in a rich Kashmiri chilli sauce.", priceCents: 2149, soldOut: true, options: spiceOptions() },
  ]},
  { id: "breads", title: "Breads and Rice", note: "Fresh from the tandoor, ready to soak up the sauce.", items: [
    { id: "plain-naan", tags:["Vegan"], image: "images/plain-naan.jpg", name: "Plain Naan", desc: "Soft tandoor flatbread.", priceCents: 349, options: [] },
    { id: "rice", tags:["Vegan"], image: "images/rice.jpg", name: "Basmati Rice", desc: "Steamed long-grain basmati.", priceCents: 449, options: [] },
    { id: "raita", tags:["Vegetarian"], image: "images/raita.jpg", name: "Raita", desc: "Cooling yogurt with cucumber and mint.", priceCents: 299, options: [] },
  ]},
  { id: "drinks", title: "Drinks and Extras", note: "The finishing touches.", items: [
    { id: "mango-lassi", tags:["Vegetarian"], image: "images/mango-lassi.jpg", name: "Mango Lassi", desc: "Mango and yogurt, lightly sweetened.", priceCents: 549, upsell: true, options: [] },
    { id: "pop", image: "images/pop.jpg", name: "Canned Pop", desc: "Coke, Diet Coke, Sprite, or ginger ale.", priceCents: 199, upsell: true, options: [
      { id: "pop-choice", label: "Choose one", type: "single", required: true, choices: [
        { id: "coke", label: "Coke", priceCents: 0 }, { id: "diet", label: "Diet Coke", priceCents: 0 },
        { id: "sprite", label: "Sprite", priceCents: 0 }, { id: "ginger", label: "Ginger ale", priceCents: 0 },
      ]},
    ]},
    { id: "papad", tags:["Vegan"], image: "images/papad.jpg", name: "Papadum (2)", desc: "Crisp lentil wafers with tamarind chutney.", priceCents: 349, upsell: true, options: [] },
  ]},
];

function spiceOptions() {
  return [{ id: "spice", label: "Spice level", type: "single", required: true, defaultChoiceId: "medium", choices: [
    { id: "mild", label: "Mild", priceCents: 0 },
    { id: "medium", label: "Medium", priceCents: 0 },
    { id: "hot", label: "Hot", priceCents: 0 },
    { id: "extra-hot", label: "Extra hot", priceCents: 0 },
  ]}, { id: "extras", label: "Extras", type: "multi", required: false, choices: [
    { id: "extra-sauce", label: "Extra sauce", priceCents: 150 },
    { id: "extra-chicken", label: "Extra chicken", priceCents: 500 },
  ]}];
}

/* ---------- state ---------- */
let scheduleTouched = false;
const state = {
  fulfilment: "delivery",
  cart: [], // {key, itemId, name, unitCents, qty, detail}
  tipPercent: 15, tipChosen: false, /* preselected 15% in the summary; one tap to change/no tip (Noor Dec 17) */
  view: "menu",
  phoneVerified: false,
  verifiedPhoneDigits: "",
  when: "asap",
  justAddedUpsell: null,
  search: "",
  diet: "all",
  deliveryDistanceKm: null, // set from address suggestion / location
  deliveryDistanceEstimated: false,
  deliveryOutsideArea: false, /* postal prefix we do not serve (audit 1) */
  orderPlaced: false,
};
const $ = (id) => document.getElementById(id);
const money = (cents) => "$" + (cents / 100).toFixed(2);
/* Escape ALL text rendered via innerHTML — kitchen notes, names, API labels.
   A note like <img onerror=...> must show as text, never run. */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const allItems = () => MENU.flatMap((s) => s.items.map((i) => ({ ...i, section: s.id })));
const findItem = (id) => allItems().find((i) => i.id === id);
/* Shared platform engine (counterdoor-engine.js): orders/stock/pause sync
   with restaurant app. Preview seam: same browser; Supabase swap later. */
const CD = window.CounterDoorEngine || null;
let currentOrderId = (() => { try { return localStorage.getItem("counterdoor-current-order"); } catch (e) { return null; } })();
function applyEngineStock() {
  if (!CD) return;
  const stock = CD.getStock();
  MENU.forEach((s) => s.items.forEach((i) => {
    if (i.baseSoldOut === undefined) i.baseSoldOut = !!i.soldOut;
    i.soldOut = i.id in stock ? !stock[i.id] : i.baseSoldOut;
  }));
}
applyEngineStock();
const MAX_QTY = 20; // per line; larger orders should call the restaurant
/* Sample hours 11 a.m.–10 p.m. daily, checked against the real clock
   (audit 13: no static "Open now" at 2 a.m.). Owner hours come from
   the restaurant app in production. */
const OPEN_HOUR = RESTAURANT.hours.openHour, CLOSE_HOUR = RESTAURANT.hours.closeHour;
/* Restaurant wall-clock time, whatever timezone the customer's phone
   is set to (audit3 #1). Returns a Date whose local fields read as
   restaurant time; all hours/slot logic below uses it consistently. */
function restaurantNow(d) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: RESTAURANT.timezone,
    year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit",
    minute:"2-digit", second:"2-digit", hourCycle:"h23" }).formatToParts(d || new Date());
  const v = {}; parts.forEach((x) => { v[x.type] = Number(x.value); });
  return new Date(v.year, v.month - 1, v.day, v.hour % 24, v.minute, v.second);
}
function isOpenNow(d) { const h = (d || restaurantNow()).getHours(); return h >= OPEN_HOUR && h < CLOSE_HOUR; }
function lunchAvailable(d) {
  const now = d || restaurantNow(), day = now.getDay();
  return RESTAURANT.lunch.days.includes(day) && now.getHours() >= OPEN_HOUR && now.getHours() < RESTAURANT.lunch.untilHour;
}
/* Last ASAP order (audit3 #2): an ASAP order must still arrive before
   close. Delivery promise is 35-45 min, pickup 20 min, so ASAP stops
   that long before close; scheduling for tomorrow stays open. */
function lunchCountdownLabel() {
  const now = restaurantNow();
  const end = new Date(now); end.setHours(RESTAURANT.lunch.untilHour, 0, 0, 0);
  const mins = Math.max(0, Math.round((end - now) / 60000));
  return `Lunch bundle \u00b7 ends in ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}
function asapProblem(now) {
  now = now || restaurantNow();
  if (CD && CD.isPaused()) return "We are temporarily not taking ASAP orders — schedule for later, or check back soon.";
  if (!isOpenNow(now)) return closedStatusText(now);
  const promise = state.fulfilment === "pickup" ? RESTAURANT.pickupMinutes : RESTAURANT.deliveryMinutes[1];
  const close = new Date(now); close.setHours(CLOSE_HOUR, 0, 0, 0);
  if (now.getTime() + promise * 60000 > close.getTime())
    return `Too late for as-soon-as-possible tonight \u2014 we close at ${RESTAURANT.hours.closesAt} and ${state.fulfilment} takes about ${promise} minutes. Schedule for tomorrow instead.`;
  return "";
}
/* Closed-hours flow (Noor, Dec 17 ~4 a.m.): closed must never dead-end
   the customer. Menu stays browsable and dishes stay addable while
   closed; checkout forces Schedule-for-later with the earliest real
   slot (next opening + prep). Time-window items (Lunch Special) are
   judged against the ORDER time (ASAP = now, scheduled = chosen slot),
   not against the moment of adding — so lunch can be added at night
   for a weekday-lunch schedule, and is only blocked, with a plain
   explanation, if the chosen order time is outside its window. */
function prepMinutes() { return state.fulfilment === "pickup" ? RESTAURANT.pickupMinutes : RESTAURANT.deliveryMinutes[0]; }
function nextOpening(from) {
  const now = from || restaurantNow();
  const open = new Date(now); open.setHours(OPEN_HOUR, 0, 0, 0);
  if (now < open) return open;
  open.setDate(open.getDate() + 1); return open;
}
function dayLabel(date, now) {
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((start(date) - start(now || restaurantNow())) / 864e5);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return date.toLocaleDateString("en-CA", { weekday: "long" });
}
function timeLabel(date) {
  return date.toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })
    .replace(/\s?a\.m\./i, " a.m.").replace(/\s?p\.m\./i, " p.m.");
}
function closedStatusText(now) {
  const opens = nextOpening(now);
  return `Closed now \u00b7 Opens ${dayLabel(opens, now)} ${timeLabel(opens)}`;
}
function earliestValidSchedule(now) {
  now = now || restaurantNow();
  if (!isOpenNow(now)) return new Date(nextOpening(now).getTime() + prepMinutes() * 60000);
  const soon = new Date(now.getTime() + 30 * 60000);
  return isOpenNow(soon) ? soon : new Date(nextOpening(soon).getTime() + prepMinutes() * 60000);
}
function defaultScheduleSlot(now) {
  now = now || restaurantNow();
  if (!isOpenNow(now)) return earliestValidSchedule(now);
  const slot = new Date(now.getTime() + 45 * 60000);
  slot.setMinutes(Math.ceil(slot.getMinutes() / 15) * 15, 0, 0);
  return isOpenNow(slot) ? slot : earliestValidSchedule(now);
}
/* Available slots ONLY (Noor, Dec 17): scheduling is a choice among
   real available times, never a free datetime picker. A slot is offered
   only if it is >= opening + prep/lead time, while open (last slot
   before close), within the schedule horizon, and — when the cart has a
   time-window item — inside that item's window. E.g. opens 11 a.m. +
   35 min delivery prep: first slot 11:45 a.m.; 9 a.m. is never offered. */
function availableScheduleSlots(now) {
  now = now || restaurantNow();
  const bound = earliestValidSchedule(now);
  const slot = new Date(bound);
  slot.setSeconds(0, 0);
  slot.setMinutes(Math.ceil(slot.getMinutes() / 15) * 15);
  const max = new Date(now.getTime() + RESTAURANT.scheduleMaxDays * 864e5);
  const lunchInCart = state.cart.some((l) => l.itemId === "lunch");
  const slots = [];
  while (slot <= max) {
    if (isOpenNow(slot) && (!lunchInCart || lunchAvailable(slot)))
      slots.push(new Date(slot));
    slot.setMinutes(slot.getMinutes() + 15);
  }
  return slots;
}
let scheduleOptionsSig = "";
function buildScheduleOptions() {
  const input = $("scheduleInput"); if (!input) return;
  const now = restaurantNow();
  const slots = availableScheduleSlots(now);
  const sig = [state.fulfilment, state.cart.some((l) => l.itemId === "lunch"),
    slots.length, slots[0] && fmtLocalInput(slots[0])].join("|");
  if (sig === scheduleOptionsSig && input.options.length) return;
  scheduleOptionsSig = sig;
  const previous = input.value;
  const groups = new Map();
  for (const slot of slots) {
    const label = `${dayLabel(slot, now)} ${slot.toLocaleDateString("en-CA", { month: "short", day: "numeric" })}`;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(slot);
  }
  input.innerHTML = [...groups.entries()].map(([label, daySlots]) =>
    `<optgroup label="${esc(label[0].toUpperCase() + label.slice(1))}">` +
    daySlots.map((slot) =>
      `<option value="${fmtLocalInput(slot)}">${esc(dayLabel(slot, now))} ${esc(timeLabel(slot))}</option>`).join("") +
    `</optgroup>`).join("");
  const values = slots.map(fmtLocalInput);
  if (scheduleTouched && values.includes(previous)) input.value = previous;
  else {
    const wanted = fmtLocalInput(defaultScheduleSlot(now));
    input.value = values.find((v) => v >= wanted) || values[0] || "";
  }
}
function scheduleDate() {
  const v = $("scheduleInput") && $("scheduleInput").value;
  const d = v ? new Date(v) : null;
  return d && !isNaN(d) ? d : null;
}
function effectiveOrderTime() {
  return state.when === "scheduled" ? (scheduleDate() || defaultScheduleSlot()) : restaurantNow();
}
function lunchProblem() {
  if (!state.cart.some((l) => l.itemId === "lunch")) return "";
  if (lunchAvailable(effectiveOrderTime())) return "";
  return state.when === "scheduled"
    ? "Lunch Special is weekdays until 3 p.m. — pick a weekday lunch time, or remove it from your cart."
    : "Lunch Special is weekdays until 3 p.m. — schedule it for a weekday lunch, or remove it from your cart.";
}
function updateLunchWarning() {
  const el = $("lunchWarning"); if (!el) return;
  const msg = lunchProblem();
  el.hidden = !msg; el.textContent = msg;
}
function lastOrderLabel() {
  const promise = state.fulfilment === "pickup" ? RESTAURANT.pickupMinutes : RESTAURANT.deliveryMinutes[1];
  const d = restaurantNow(); d.setHours(CLOSE_HOUR, 0, 0, 0);
  return timeLabel(new Date(d.getTime() - promise * 60000));
}
function updateWhenUI() {
  const open = isOpenNow();
  const problem = asapProblem();
  const asap = document.querySelector('[data-when="asap"]');
  if (asap) {
    asap.disabled = !!problem;
    asap.setAttribute("aria-disabled", String(!!problem));
    asap.title = problem;
  }
  const note = $("whenNote");
  if (note) note.textContent = problem
    ? (open ? `${problem} Scheduled orders are paid now.`
      : `${closedStatusText()} — as soon as possible is unavailable while we are closed — schedule for later instead. Scheduled orders are paid now.`)
    : (state.when === "scheduled" ? "Scheduled orders are paid now."
      : `Order by ${lastOrderLabel()} for ${state.fulfilment} tonight.`);
  buildScheduleOptions();
  const hint = $("scheduleHint");
  const firstSlot = availableScheduleSlots()[0];
  if (hint && firstSlot) hint.textContent =
    `Only available times shown \u00b7 earliest ${dayLabel(firstSlot)} ${timeLabel(firstSlot)} \u00b7 up to ${RESTAURANT.scheduleMaxDays} days ahead \u00b7 paid now`;
  updateLunchWarning();
}
function refreshOpenState() {
  const strip = $("timePromise");
  if (strip) strip.textContent = isOpenNow()
    ? (asapProblem() ? "Kitchen is winding down tonight \u2014 schedule for tomorrow."
      : `Kitchen is cooking now \u00b7 ready in about ${RESTAURANT.pickupMinutes} min for pickup, ${RESTAURANT.deliveryMinutes[0]}\u2013${RESTAURANT.deliveryMinutes[1]} min delivered.`)
    : `Kitchen opens ${RESTAURANT.hours.opensAt} \u00b7 browse now, schedule ahead.`;
  const open = isOpenNow();
  const status = open ? `Open now \u00b7 until ${RESTAURANT.hours.closesAt}` : closedStatusText();
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set("statusText", status);
  const dot = $("statusDot"); if (dot) dot.classList.toggle("closed", !open);
  const badge = $("openBadge"); if (badge) badge.classList.toggle("is-closed", !open);
  const cartNote = $("cartClosedNote");
  if (cartNote) {
    cartNote.hidden = open;
    if (!open) cartNote.textContent =
      `${closedStatusText()}. Your cart is saved — checkout will schedule this order for when we open.`;
  }
  document.querySelectorAll("[data-fulfilment-time]").forEach((el) => {
    el.textContent = open
      ? (el.dataset.fulfilmentTime === "pickup" ? `${RESTAURANT.pickupMinutes} min` : `${RESTAURANT.deliveryMinutes[0]}\u2013${RESTAURANT.deliveryMinutes[1]} min`)
      : "for later";
  });
  if (asapProblem() && state.when !== "scheduled") setWhen("scheduled");
  else updateWhenUI();
}
function itemUnavailable(item) {
  /* Only sold-out blocks adding. Closed / lunch-window are order-time
     rules enforced at checkout (see lunchProblem + setWhen). */
  return item.soldOut ? "soldout" : "";
}

/* ---------- menu rendering ---------- */
function renderCategories() {
  const short = { breads: "Breads", drinks: "Drinks", rec: "Recommended" };
  $("categoryNav").innerHTML = MENU.map((s, i) =>
    `<a class="category-link${i === 0 ? " is-active" : ""}" href="#section-${esc(s.id)}" data-section="${esc(s.id)}"${i === 0 ? ' aria-current="true"' : ""}>${esc(short[s.id] || s.title)}</a>`).join("");
}
let sectionObserver = null;
function setActiveSection(id) {
  const nav = $("categoryNav");
  document.querySelectorAll(".category-link").forEach((link) => {
    const active = link.dataset.section === id;
    link.classList.toggle("is-active", active);
    if (active) {
      link.setAttribute("aria-current", "true");
      /* Scroll ONLY the tab bar horizontally. scrollIntoView here could drag
         the whole page vertically and made the bar feel unsteady (Noor). */
      const left = link.offsetLeft, right = left + link.offsetWidth;
      if (left < nav.scrollLeft + 12) nav.scrollTo({ left: Math.max(0, left - 12), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      else if (right > nav.scrollLeft + nav.clientWidth - 12)
        nav.scrollTo({ left: right - nav.clientWidth + 12, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } else link.removeAttribute("aria-current");
  });
}
function observeSections() {
  if (sectionObserver) sectionObserver.disconnect();
  if (!("IntersectionObserver" in window)) return;
  sectionObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) setActiveSection(entry.target.id.replace("section-", "")); });
  }, { rootMargin: "-118px 0px -62% 0px", threshold: 0 });
  document.querySelectorAll(".menu-section").forEach((s) => sectionObserver.observe(s));
}
function announce(message) { const el = $("liveStatus"); if (el) el.textContent = message; }
/* No added-to-cart popup (Noor, Dec 17): the flush bottom cart bar is
   the one signal + action. Screen readers still get the announcement. */
function showToast(message) { announce(message); }
/* Floating labels: placeholder explains the empty field; the mini
   label appears on the border once it has a value. Sync covers
   typing, autofill, restored details, and programmatic fills. */
function syncFloatLabels(root) {
  (root || document).querySelectorAll(".float-field").forEach((field) => {
    const input = field.querySelector("input, select");
    if (input) field.classList.toggle("has-value", !!input.value);
  });
}
document.addEventListener("input", (e) => {
  const field = e.target.closest && e.target.closest(".float-field");
  if (field) field.classList.toggle("has-value", !!e.target.value);
});
document.addEventListener("focusout", () => syncFloatLabels());
/* Checkout step numbers follow the visible panels (pickup hides
   delivery + tip, so numbers never skip). Summary is not a step. */
function renumberSteps() { /* Noor: no numbered decoration — cards complete one by one */ }
function highlight(text) {
  const tokens = searchNorm(state.search).split(/\s+/).filter(Boolean);
  if (!tokens.length) return esc(text);
  const lower = text.toLowerCase();
  let out = "", i = 0;
  while (i < text.length) {
    let hit = null;
    for (const t of tokens) if (lower.startsWith(t, i) && (!hit || t.length > hit.length)) hit = t;
    if (hit) { out += "<mark>" + esc(text.slice(i, i + hit.length)) + "</mark>"; i += hit.length; }
    else { out += esc(text[i]); i += 1; }
  }
  return out;
}
function itemQty(itemId) {
  return state.cart.filter((l) => l.itemId === itemId).reduce((n, l) => n + l.qty, 0);
}
function addControl(item) {
  const un = itemUnavailable(item);
  if (un === "soldout") return `<button type="button" class="add-button" data-add="${esc(item.id)}" disabled aria-label="${esc(item.name)} is sold out"><span>Sold out</span></button>`;
  const qty = itemQty(item.id);
  if (qty > 0) return `<span class="row-stepper" role="group" aria-label="${esc(item.name)} quantity in cart">
      <button type="button" data-row-dec="${item.id}" aria-label="Remove one ${esc(item.name)}">&minus;</button>
      <span aria-live="polite">${qty}</span>
      <button type="button" data-row-inc="${item.id}" aria-label="Add one more ${esc(item.name)}">+</button>
    </span>`;
  return `<button type="button" class="add-button" data-add="${esc(item.id)}" aria-label="Add ${esc(item.name)} to cart">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Add</span>
    </button>`;
}
function renderAddControls() {
  document.querySelectorAll("[data-add-wrap]").forEach((wrap) => {
    const item = findItem(wrap.dataset.addWrap);
    if (item) wrap.innerHTML = addControl(item);
  });
}
function itemCard(item, eager) {
  const badgeText = item.dealLabel || item.badge;
  const badge = item.soldOut || !badgeText || item.dealLabel ? "" /* deal label carries the offer; no duplicate badge */
    : `<span class="badge${item.dealLabel || item.badge === "Deal" ? " badge-deal" : ""}">${esc(badgeText)}</span>`;
  const tagHtml = (item.tags || []).map((t) =>
    `<span class="tag${t === "Vegan" || t === "Vegetarian" ? " tag-veg" : ""}">${esc(t)}</span>`).join("");
  return `<article class="menu-item${item.soldOut ? " sold-out" : ""}" data-item="${esc(item.id)}" tabindex="0" aria-label="${esc(item.name)}, ${money(item.priceCents)}${item.soldOut ? ", sold out" : ""}. Activate for options.">
    <div class="item-body">
      <h3 class="item-name">${highlight(item.name)} ${badge}</h3>
      <p class="item-desc">${highlight(item.desc)}</p>
      ${item.meta ? `<p class="item-meta">${esc(item.meta)}</p>` : ""}
      ${tagHtml ? `<p class="item-tags">${tagHtml}</p>` : ""}
      <span class="item-price">${money(item.priceCents)}</span>
    </div>
    <div class="item-side">
      ${item.dealLabel && !item.soldOut ? `<span class="deal-label">${esc(item.id === "lunch" && lunchAvailable() ? lunchCountdownLabel() : item.dealLabel)}</span>` : ""}
      <div class="item-photo"><img src="${esc(eager ? item.image : item.image.replace(/\.jpg$/, "-320.jpg"))}" srcset="${esc(item.image.replace(/\.jpg$/, "-320.jpg"))} 320w, ${esc(item.image)} 480w" sizes="${eager ? "(max-width:480px) 74vw, 264px" : "112px"}" alt="${esc(item.name)}" loading="${eager ? "eager" : "lazy"}" decoding="async" width="480" height="360"></div>
      <div class="add-wrap" data-add-wrap="${esc(item.id)}">${addControl(item)}</div>
    </div>
  </article>`;
}
const searchNorm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function renderMenu() {
  const tokens = searchNorm(state.search).split(/\s+/).filter(Boolean);
  const q = tokens.join(" ");
  let visible = 0;
  const seen = new Set(); /* search shows each dish once, not per section */
  $("categoryNav").hidden = !!q; /* tabs are meaningless mid-search */
  $("menuSections").innerHTML = MENU.map((section) => {
    const items = section.items.filter((i) => {
      if (!q) return true;
      if (seen.has(i.id)) return false;
      /* Dish name/desc/tags only: option labels ("Extra chicken") must
         not pull vegetarian dishes into a "chicken" search (audit3 #6). */
      const hay = searchNorm(i.name + " " + i.desc + " " + (i.tags || []).join(" "));
      const ok = tokens.every((t) => hay.includes(t));
      if (ok) seen.add(i.id);
      return ok;
    });
    const stocked = items.filter((i) => !(section.id === "deals" && i.soldOut));
    const dietItems = stocked.filter((i) => {
      if (state.diet === "vegetarian") return (i.tags || []).some((t) => /vegetarian|vegan/i.test(t));
      if (state.diet === "vegan") return (i.tags || []).some((t) => /vegan/i.test(t));
      if (state.diet === "no-spice") return !(i.tags || []).some((t) => /spicy/i.test(t));
      return true;
    });
    visible += dietItems.length;
    if (!dietItems.length) return "";
    return `<section class="menu-section" id="section-${esc(section.id)}">
      <h2>${esc(section.title)}</h2>
      <div class="menu-grid${section.id === "deals" && !q ? " deals-row" : ""}">${dietItems.map((i) => itemCard(i, section.id === "deals" && !q)).join("")}</div>
    </section>`;
  }).join("");
  if (!q && state.diet === "all") {
    const mains = $("section-mains");
    if (mains) mains.insertAdjacentHTML("afterend",
      `<section class="story-card"><h2>From our kitchen</h2><p>Every curry starts with onions, ginger, and whole spices ground in-house each morning — the way it has been done in our family for three generations.</p><p class="muted">Sample story — the restaurant writes its own in setup.</p></section>`);
  }
  /* Time strip + diet filter sit after Deals: first screen keeps a
     price and Add in view (density rule), filter still precedes dishes. */
  const rec = $("section-rec");
  if (rec && $("timePromise")) { rec.before($("dietFilterRow")); rec.before($("timePromise")); }
  $("searchEmpty").hidden = visible > 0;
  $("searchClear").hidden = !q;
  const status = $("searchStatus");
  status.hidden = !q;
  if (q) status.textContent = visible === 1 ? "1 item found" : `${visible} items found`;
  $("menuSections").removeAttribute("aria-busy");
  observeSections();
}

/* ---------- cart ---------- */
function deliveryFeeForKm(km) {
  if (km == null || !isFinite(km)) return null;
  const extraKm = Math.max(0, Math.ceil(km - RESTAURANT.deliveryIncludedKm));
  return RESTAURANT.deliveryBaseFeeCents + extraKm * RESTAURANT.deliveryPerKmCents;
}
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = (d) => d * Math.PI / 180;
  const a = Math.sin(rad(lat2-lat1)/2)**2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2-lon1)/2)**2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function setDeliveryDistance(km, estimated) {
  state.deliveryDistanceKm = km == null ? null : Math.round(km * 10) / 10;
  state.deliveryDistanceEstimated = !!estimated;
  if (km != null) state.deliveryOutsideArea = false;
  const note = $("areaNote");
  if (note) {
    if (state.deliveryDistanceKm == null)
      note.textContent = `Delivery fee depends on distance: ${money(RESTAURANT.deliveryBaseFeeCents)} covers the first ${RESTAURANT.deliveryIncludedKm} km, then ${money(RESTAURANT.deliveryPerKmCents)} per extra km. Enter your address to see your exact fee before you pay.`;
    else if (state.deliveryDistanceKm > RESTAURANT.deliveryZone.maxKm)
      note.textContent = `That address is about ${state.deliveryDistanceKm.toFixed(1)} km away, outside our delivery area. Choose pickup, or call us and we will see what we can do.`;
    else if (state.deliveryOutsideArea)
      note.textContent = "That postal code is outside our delivery area. Choose pickup, or call us and we will see what we can do.";
    else
      note.textContent = `About ${state.deliveryDistanceKm.toFixed(1)} km away${estimated ? " (estimated from postal code)" : ""} — delivery fee ${money(deliveryFeeForKm(state.deliveryDistanceKm))}, shown in your total before you pay.`;
  }
  renderCart();
}
/* Zone distances come from restaurant config (setup/database in
   production). Exact address distance is geocoded server-side there;
   this sample estimates from the configured zone only. */
const POSTAL_KM = RESTAURANT.deliveryZone.postalKm;
function estimateFromPostal() {
  if (state.deliveryDistanceKm != null && !state.deliveryDistanceEstimated) return;
  const postal = ($("postalInput").value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const addr = ($("addressInput").value || "").trim();
  const km = POSTAL_KM[postal.slice(0,3)];
  /* Unknown B-prefix = outside the area we serve, never a free pass:
     no fee is invented and checkout blocks delivery (audit 1). */
  state.deliveryOutsideArea = postal.length >= 3 && km == null;
  if (addr && km != null) setDeliveryDistance(km, true);
  else if (state.deliveryDistanceEstimated) setDeliveryDistance(null, false);
  else renderCart();
}
function cartTotals() {
  const subtotal = state.cart.reduce((sum, l) => sum + l.unitCents * l.qty, 0);
  const feeKnown = state.fulfilment === "delivery" && state.deliveryDistanceKm != null &&
    state.deliveryDistanceKm <= RESTAURANT.deliveryZone.maxKm;
  const deliveryFee = state.fulfilment === "delivery" && subtotal > 0 && feeKnown
    ? deliveryFeeForKm(state.deliveryDistanceKm) : 0;
  const tax = Math.round((subtotal + deliveryFee) * RESTAURANT.taxRate);
  const tipOn = state.fulfilment === "delivery" || (CD && CD.getConfig().pickupTipEnabled);
  const tip = tipOn && (state.fulfilment === "delivery" || state.tipChosen) ? Math.round(subtotal * state.tipPercent / 100) : 0;
  return { subtotal, deliveryFee, deliveryFeeKnown: feeKnown, tax, tip, total: subtotal + deliveryFee + tax + tip,
           count: state.cart.reduce((n, l) => n + l.qty, 0) };
}
function addLine(item, qty, detail, unitCents) {
  const key = item.id + "|" + detail;
  const existing = state.cart.find((l) => l.key === key);
  if (existing) existing.qty = Math.min(MAX_QTY, existing.qty + qty);
  else state.cart.push({ key, itemId: item.id, name: item.name, unitCents, qty: Math.min(MAX_QTY, qty), detail });
  announce(`${item.name} added to cart.`);
  renderCart();
}
function renderCart() {
  const t = cartTotals();
  const countEl = $("cartCount");
  const prevCount = Number(countEl.dataset.count || 0);
  countEl.hidden = t.count === 0;
  countEl.textContent = t.count;
  $("cartButton").setAttribute("aria-label",
    t.count === 0 ? "Open cart, empty" : `Open cart, ${t.count} item${t.count === 1 ? "" : "s"}`);
  countEl.dataset.count = t.count;
  if (t.count > prevCount && prevCount > 0) {
    countEl.classList.remove("is-bumping");
    void countEl.offsetWidth; // restart the quiet bump
    countEl.classList.add("is-bumping");
  }
  $("cartBar").hidden = t.count === 0 || state.view !== "menu";
  document.body.classList.toggle("has-bottom-bar", (t.count > 0 && state.view === "menu") || (state.view === "cart" && t.count > 0) || state.view === "checkout");
  $("cartFoot").hidden = t.count === 0;
  $("cartBarLabel").textContent = `View cart · ${t.count} item${t.count === 1 ? "" : "s"}`;
  $("cartBarTotal").textContent = money(t.subtotal);
  $("cartEmpty").hidden = t.count > 0;
  $("cartTotals").hidden = t.count === 0;
  const belowMinEarly = state.fulfilment === "delivery" && t.subtotal > 0 &&
    t.subtotal < RESTAURANT.minimumDeliveryCents;
  $("checkoutButton").disabled = t.count === 0 || belowMinEarly;
  $("checkoutButton").textContent = belowMinEarly
    ? `Add ${money(RESTAURANT.minimumDeliveryCents - t.subtotal)} more for delivery`
    : "Go to checkout";

  const lineHtml = (l) => `<li class="cart-line">
      <div class="cart-line-body">
        <div class="cart-line-name">${esc(l.name)}</div>
        ${l.detail ? `<div class="cart-line-detail">${esc(l.detail)}</div>` : ""}
        <span class="line-qty">
          <button type="button" data-dec="${esc(l.key)}" aria-label="Remove one ${esc(l.name)}">&minus;</button>
          <span>${l.qty}</span>
          <button type="button" data-inc="${esc(l.key)}" aria-label="Add one ${esc(l.name)}">+</button>
        </span>
      </div>
      <span class="cart-line-price">${money(l.unitCents * l.qty)}</span>
    </li>`;
  $("cartLines").innerHTML = state.cart.map(lineHtml).join("");
  /* Quantity steppers live in the checkout summary too, so changing a
     quantity never needs an Edit-cart trip. */
  $("summaryLines").innerHTML = state.cart.map(lineHtml).join("");

  $("subtotalValue").textContent = money(t.subtotal);
  $("deliveryFeeRow").hidden = state.fulfilment !== "delivery";
  const feeLabel = t.deliveryFeeKnown
    ? `Delivery (${state.deliveryDistanceKm.toFixed(1)} km${state.deliveryDistanceEstimated ? ", est." : ""})`
    : "Delivery fee";
  $("deliveryFeeLabel").textContent = feeLabel;
  $("deliveryFeeValue").textContent = t.deliveryFeeKnown ? money(t.deliveryFee) : state.deliveryOutsideArea ? "Outside delivery area" : "By distance at checkout";
  const feeNote = $("deliveryFeeNote");
  if (feeNote) feeNote.textContent = state.fulfilment === "delivery" && !t.deliveryFeeKnown && t.count > 0
    ? `Delivery fee is based on distance (${money(RESTAURANT.deliveryBaseFeeCents)} for the first ${RESTAURANT.deliveryIncludedKm} km, then ${money(RESTAURANT.deliveryPerKmCents)}/km) and is added once you enter your address at checkout. Tax is calculated at checkout, after your address.`
    : "";
  $("tipRow").hidden = t.tip === 0;
  $("tipValue").textContent = money(t.tip);
  $("grandTotalValue").textContent = money(t.subtotal);
  const gtl = $("grandTotalLabel"); if (gtl) gtl.textContent = "Items total";

  const belowMin = state.fulfilment === "delivery" && t.subtotal > 0 &&
    t.subtotal < RESTAURANT.minimumDeliveryCents;
  $("minimumWarning").hidden = true; /* fixed cart foot carries it, always visible */
  if (belowMin) $("minimumWarning").textContent =
    `Add ${money(RESTAURANT.minimumDeliveryCents - t.subtotal)} more to reach the ${money(RESTAURANT.minimumDeliveryCents)} delivery minimum. Pickup has no minimum.`;
  const footWarn = $("cartFootWarning");
  if (footWarn) { footWarn.hidden = !belowMin;
    if (belowMin) footWarn.textContent = $("minimumWarning").textContent; }
  const prog = $("minimumProgress");
  if (prog) {
    prog.hidden = !belowMin;
    if (belowMin) $("minimumProgressFill").style.width =
      Math.min(100, Math.round(t.subtotal / RESTAURANT.minimumDeliveryCents * 100)) + "%";
  }
  const checkoutWarn = $("checkoutMinimumWarning");
  if (checkoutWarn) {
    checkoutWarn.hidden = !belowMin;
    if (belowMin) checkoutWarn.textContent =
      `Delivery minimum is ${money(RESTAURANT.minimumDeliveryCents)}. Add ${money(RESTAURANT.minimumDeliveryCents - t.subtotal)} more, or switch to pickup (no minimum).`;
  }

  // Upsells: drinks/extras not already in cart
  const upsells = allItems().filter((i) => i.upsell &&
    (!state.cart.some((l) => l.itemId === i.id) || i.id === state.justAddedUpsell));
  /* Once a drink/extra is in the cart the meal is covered: hide the whole
     upsell block instead of pushing more (less scroll, fewer decisions).
     It stays briefly after an upsell add so "Added" is seen. */
  const mealCovered = state.cart.some((l) => { const it = findItem(l.itemId); return it && it.upsell; });
  $("upsellBlock").hidden = t.count === 0 || upsells.length === 0 ||
    (mealCovered && !state.justAddedUpsell);
  $("upsellItems").innerHTML = upsells.slice(0, 3).map((i) => {
    const added = i.id === state.justAddedUpsell;
    return `<div class="upsell-item"><img class="upsell-thumb" src="${esc(i.image)}" alt="" width="44" height="44" loading="lazy" decoding="async"><span class="upsell-name">${esc(i.name)} <span class="muted">${money(i.priceCents)}</span></span>
     <button type="button" class="btn ${added ? "btn-primary" : "btn-secondary"}" data-upsell="${esc(i.id)}" ${added ? "disabled" : ""}>${added ? "Added" : "Add"}</button></div>`;
  }).join("");

  // Checkout summary mirrors the cart — full price early, no surprises.
  $("sumSubtotal").textContent = money(t.subtotal);
  $("sumDeliveryRow").hidden = state.fulfilment !== "delivery";
  $("sumDeliveryLabel").textContent = feeLabel;
  $("sumDelivery").textContent = t.deliveryFeeKnown ? money(t.deliveryFee) : state.deliveryOutsideArea ? "Outside area" : "Enter address";
  /* Tax is calculated at the end, after the address (Noor): until the
     delivery fee is known (or pickup), show no tax/total figure that
     would jump later. */
  const taxReady = state.fulfilment === "pickup" || t.deliveryFeeKnown;
  $("sumTax").textContent = taxReady ? money(t.tax) : "At payment";
  $("sumTotal").textContent = taxReady ? money(t.total) : money(t.subtotal + t.tip) + " + tax";
  if ($("stickyTotal")) $("stickyTotal").textContent = taxReady ? money(t.total) : money(t.subtotal + t.tip);
  const stickyLabel = document.querySelector(".checkout-sticky-total span");
  if (stickyLabel) stickyLabel.textContent = taxReady ? "Total" : "Before tax";
  $("tipBlock").hidden = !(state.fulfilment === "delivery" || (CD && CD.getConfig().pickupTipEnabled));
  const tipLabel = $("tipLabel"); if (tipLabel) tipLabel.textContent = state.fulfilment === "delivery" ? "Tip for your driver" : "Tip for the restaurant (optional)";
  $("sumTip").textContent = money(t.tip);
  updatePlaceOrderButton();
  updateLunchWarning();
  renderAddControls();
  saveCart();
}

/* ---------- item modal ---------- */
let modalItem = null, modalQty = 1, lastFocus = null, modalReturnToCart = false;
/* One-tap Add: dishes whose required choices all have a sensible default
   (spice = Medium) add straight from the menu row. Tapping the dish itself
   still opens options to change spice/extras. Items with a real required
   choice and no default (pop flavour) still open the dialog. */
function quickAddSelection(item) {
  if (!item.options || !item.options.length) return { detail: "", unitCents: item.priceCents };
  const labels = []; let extra = 0;
  for (const group of item.options) {
    if (!group.required) continue;
    const choice = group.choices.find((c) => c.id === group.defaultChoiceId);
    if (!choice) return null;
    labels.push(choice.label); extra += choice.priceCents;
  }
  return { detail: labels.join(", "), unitCents: item.priceCents + extra };
}
function quickAdd(item) {
  if (itemUnavailable(item)) { openItem(item); return false; }
  const sel = quickAddSelection(item);
  if (!sel) { openItem(item); return false; }
  addLine(item, 1, sel.detail, sel.unitCents);
  if (sel.detail) announce(`${item.name} (${sel.detail}) added. Tap the dish to change it.`);
  return true;
}
function closeItemModal() {
  $("itemBackdrop").hidden = true;
  document.body.classList.remove("no-scroll");
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
function openItem(item) {
  const un = itemUnavailable(item);
  if (un === "soldout") { showToast(`${item.name} is sold out today — the rest of the menu is available.`); announce(`${item.name} is sold out today.`); return; }
  if (!item.options || item.options.length === 0) { addLine(item, 1, "", item.priceCents); return; }
  modalItem = item; modalQty = 1;
  modalReturnToCart = state.view === "cart";
  $("itemModalTitle").textContent = item.name;
  $("qtyValue").textContent = "1";
  const pairs = allItems().filter((x) => x.id !== item.id && ["drinks","breads"].includes(x.section) && !x.soldOut).slice(0, 3);
  $("itemModalBody").innerHTML =
    `<img class="modal-photo" src="${esc(item.image)}" alt="${esc(item.name)}" width="480" height="360"><p class="muted" id="itemModalDesc">${esc(item.desc)}</p>${item.dealLabel ? `<p class="modal-deal-line">${esc(item.dealLabel)}${item.meta ? " \u00b7 " + esc(item.meta) : ""}</p>` : ""}` + item.options.map((group) => `
    <fieldset class="option-group" data-group="${esc(group.id)}">
      <legend>${esc(group.label)}${group.required ? "" : " (optional)"}</legend>
      ${group.choices.map((c, idx) => `
        <label class="option-row">
          <span class="option-left">
            <input type="${group.type === "single" ? "radio" : "checkbox"}"
              name="opt-${esc(group.id)}" value="${esc(c.id)}" data-price="${c.priceCents}" data-label="${esc(c.label)}"
              ${group.type === "single" && idx === (group.id === "spice" ? 1 : 0) ? "checked" : ""}>
            ${esc(c.label)}
          </span>
          <span class="muted">${c.priceCents ? "+" + money(c.priceCents) : ""}</span>
        </label>`).join("")}
    </fieldset>`).join("") +
    `<label class="field float-field"><input type="text" id="itemNote" maxlength="120" placeholder="Note for the kitchen (optional)" aria-label="Note for the kitchen, optional"><span class="float-label" aria-hidden="true">Kitchen note</span></label>`;
  if (pairs.length) $("itemModalBody").insertAdjacentHTML("beforeend",
    `<div class="pairs-well"><h3>Pairs well with</h3><div class="pairs-row">` +
    pairs.map((x) => `<button type="button" class="pair-chip" data-pair="${esc(x.id)}">${esc(x.name)} \u00b7 ${money(x.priceCents)}</button>`).join("") +
    `</div></div>`);
  updateModalButton();
  lastFocus = document.activeElement;
  $("itemBackdrop").hidden = false;
  document.body.classList.add("no-scroll");
  $("itemModal").focus({ preventScroll: true });
}
function modalSelection() {
  const chosen = [...document.querySelectorAll("#itemModalBody input:checked")];
  const extra = chosen.reduce((s, el) => s + Number(el.dataset.price || 0), 0);
  const labels = chosen.map((el) => el.dataset.label);
  const note = (($("itemNote") && $("itemNote").value.trim()) || "").slice(0, 120);
  if (note) labels.push("Note: " + note);
  return { unitCents: modalItem.priceCents + extra, detail: labels.join(", ") };
}
function updateModalButton() {
  const sel = modalSelection();
  $("addToCartButton").textContent = `Add · ${money(sel.unitCents * modalQty)}`;
  $("addToCartButton").setAttribute("aria-label", `Add to cart, ${money(sel.unitCents * modalQty)}`);
}
function flashAdded(itemId) {
  const btn = document.querySelector(`[data-add="${itemId}"]`);
  if (!btn) return;
  const original = btn.innerHTML;
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg>`;
  setTimeout(() => { btn.innerHTML = original; }, 1100);
}

/* ---------- cart page / views ---------- */
/* Cart is a full-screen page (Noor, Dec 17), never a sidebar. It is a
   normal view like checkout/tracking, so the dish sheet (fixed, z 100+)
   always opens ON TOP of it — pop flavour from cart included. */
let cartReturnView = "menu";
let menuScrollY = 0; /* customer's place in the menu (audit 4) */
function openCart() {
  if (state.view !== "cart") cartReturnView = state.view;
  showView("cart");
}
function closeCart() { goBack(); }
let histIdx = 0, curHistIdx = 0;
function showView(name, opts) {
  opts = opts || {};
  /* Re-opening the view already showing (pop added from cart) must not
     push a duplicate history entry — Back then lands on the same view
     and the menu place is lost (audit Dec 17). */
  if (name === state.view && !opts.fromHistory && !opts.top) { renderCart(); return; }
  if (state.view === "menu" && name !== "menu") menuScrollY = window.scrollY;
  state.view = name;
  document.querySelector("main").hidden = name !== "menu";
  $("cartView").hidden = name !== "cart";
  $("checkoutView").hidden = name !== "checkout";
  $("trackingView").hidden = name !== "tracking";
  document.body.classList.toggle("has-bottom-bar",
    (name === "menu" && cartTotals().count > 0) ||
    (name === "cart" && cartTotals().count > 0) || name === "checkout");
  refreshOpenState();
  renderCart();
  /* Instant, not smooth: restoring a place must not animate past it. */
  if (name === "menu" && !opts.top) window.scrollTo({ top: menuScrollY, behavior: "instant" });
  else window.scrollTo({ top: 0, behavior: "instant" });
  if (name === "menu") { renderOrderAgain(); if (window.__resetPlacing) window.__resetPlacing(); }
  /* One history entry per view: browser Back/Forward walk the same
     path the customer took (menu -> cart -> checkout -> tracking),
     never skipping the cart or leaving dead entries (audit 5). */
  if (!opts.fromHistory && !opts.replace) {
    histIdx += 1; curHistIdx = histIdx;
    history.pushState({ view: name, idx: histIdx }, "");
  } else if (opts.replace)
    history.replaceState({ view: name, idx: curHistIdx }, "");
}
function goBack() {
  if (history.state && history.state.view === state.view && state.view !== "menu")
    history.back();
  else showView("menu");
}
function setFulfilment(value) {
  state.fulfilment = value;
  document.querySelectorAll("[data-fulfilment]").forEach((b) => {
    const active = b.dataset.fulfilment === value;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll('input[name="fulfilment"]').forEach((r) => { r.checked = r.value === value; });
  $("deliveryPanel").hidden = value !== "delivery";
  $("tipBlock").hidden = value !== "delivery";
  renumberSteps();
  if (window.__refreshContinueLabels) window.__refreshContinueLabels();
  if (state.when === "scheduled") setWhen("scheduled");
  renderCart();
}

/* ---------- phone verification (SMS seam) ---------- */
let codeCooldownUntil = 0, codeAttempts = 0, codeLockUntil = 0, codeLockTimer = null;
/* Lockout + attempts + cooldown survive reload (audit 2). Client-side
   persistence only raises the bar — real SMS MUST rate-limit attempts
   server-side; a determined attacker can clear site data. */
function saveCodeGuard() {
  try { localStorage.setItem("counterdoor-code-guard", JSON.stringify(
    { attempts: codeAttempts, lockUntil: codeLockUntil, cooldownUntil: codeCooldownUntil })); }
  catch (e) { /* optional */ }
}
function loadCodeGuard() {
  try {
    const g = JSON.parse(localStorage.getItem("counterdoor-code-guard") || "null");
    if (!g) return;
    codeAttempts = Math.min(20, Math.max(0, Number(g.attempts) || 0));
    codeLockUntil = Number(g.lockUntil) || 0;
    codeCooldownUntil = Number(g.cooldownUntil) || 0;
    if (Date.now() >= codeLockUntil && codeLockUntil) { codeAttempts = 0; codeLockUntil = 0; saveCodeGuard(); }
  } catch (e) { /* fresh guard */ }
}
/* Verified-device proof (audit 3): a plain verifiedPhone flag in
   storage was forgeable by writing one key. Now verification issues a
   tamper-evident proof bound to a random per-device secret + expiry;
   the naive write no longer verifies. Honest limit: anyone with full
   device/storage access can still forge it — only a server session
   (real SMS + backend) truly closes this. */
function deviceSecret() {
  try {
    let s = localStorage.getItem("counterdoor-device-secret");
    if (!s) {
      s = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("counterdoor-device-secret", s);
    }
    return s;
  } catch (e) { return "no-storage"; }
}
function proofHash(str) { /* cyrb53 — tamper-evidence, not cryptography */
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}
function issueVerifiedProof(digits) {
  const issuedAt = Date.now();
  const proof = { v: 2, phone: digits, issuedAt,
    mac: proofHash(digits + "|" + issuedAt + "|" + deviceSecret()) };
  try { localStorage.setItem("counterdoor-verified", JSON.stringify(proof)); } catch (e) {}
  return proof;
}
function readVerifiedProof(digits) {
  try {
    const p = JSON.parse(localStorage.getItem("counterdoor-verified") || "null");
    if (!p || p.v !== 2 || p.phone !== digits || !p.issuedAt) return false;
    if (Date.now() - p.issuedAt > 90 * 864e5) return false; /* re-verify after 90 days */
    return p.mac === proofHash(p.phone + "|" + p.issuedAt + "|" + deviceSecret());
  } catch (e) { return false; }
}
function showLockoutCountdown() {
  clearInterval(codeLockTimer);
  const tick = () => {
    const left = Math.ceil((codeLockUntil - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(codeLockTimer);
      codeAttempts = 0; codeLockUntil = 0; saveCodeGuard();
      $("codeStatus").classList.remove("is-error");
      $("codeStatus").textContent = "You can send a new code now.";
      return;
    }
    $("codeStatus").classList.add("is-error");
    $("codeStatus").textContent = `Too many wrong tries. Wait ${left} second${left === 1 ? "" : "s"}, then send a new code.`;
  };
  tick();
  codeLockTimer = setInterval(tick, 1000);
}
const phoneDigits = () => $("phoneInput").value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
function setVerifiedUI() {
  $("codeStatus").classList.remove("is-error");
  $("codeStatus").classList.add("is-success");
  $("codeStatus").textContent = "Phone verified.";
  setFieldError($("phoneInput"), $("phoneError"), "");
  $("sendCodeButton").hidden = true;
  $("codeRow").hidden = true;
  $("testCodeNote").hidden = true;
  $("codeInput").readOnly = true;
  delete $("placeOrderNote").dataset.error;
  $("placeOrderNote").classList.remove("status-error", "status-warning");
}
function clearVerifiedUI() {
  state.phoneVerified = false; state.verifiedPhoneDigits = "";
  $("sendCodeButton").textContent = "Send text code";
  $("sendCodeButton").disabled = false;
  $("sendCodeButton").hidden = false;
  $("testCodeNote").hidden = false;
  $("codeInput").readOnly = false;
  $("codeInput").value = "";
  $("codeRow").hidden = true;
  $("codeStatus").textContent = "";
  $("codeStatus").classList.remove("is-error", "is-success");
  syncFloatLabels();
  updatePlaceOrderButton();
}
function sendCode() {
  if (state.phoneVerified) return;
  if (Date.now() < codeLockUntil) {
    showLockoutCountdown();
    return;
  }
  if (Date.now() < codeCooldownUntil) {
    $("codeStatus").textContent = "Code already sent — type it in, it verifies by itself.";
    if (!$("codeRow").hidden) $("codeInput").focus();
    return;
  }
  if (phoneDigits().length !== 10 || /[a-z]/i.test($("phoneInput").value)) {
    setFieldError($("phoneInput"), $("phoneError"), "Enter a valid 10-digit mobile number first.");
    $("phoneInput").focus();
    return;
  }
  setFieldError($("phoneInput"), $("phoneError"), "");
  $("codeStatus").classList.remove("is-error");
  /* TODO: call SMS provider via a server function and remove TEST_CODE.
     Real version: code check + attempt limits MUST be server-side
     rate-limited; the client counter here is only UX. */
  /* Resending never resets wrong-try attempts (audit 2). */
  $("codeRow").hidden = false;
  $("codeInput").value = "";
  $("codeStatus").classList.remove("is-success");
  $("codeStatus").textContent = "Code sent — type it in and it verifies by itself.";
  codeCooldownUntil = Date.now() + 30000;
  saveCodeGuard();
  $("sendCodeButton").textContent = "Send code again";
  $("codeInput").focus();
}
function focusAfterVerify() {
  /* Move straight to the next thing needed, no extra tap or scroll hunt. */
  const missing = !$("nameInput").value.trim() ? $("nameInput")
    : state.fulfilment === "delivery" && !$("addressInput").value.trim() ? $("addressInput")
    : state.fulfilment === "delivery" && !$("postalInput").value.trim() ? $("postalInput")
    : $("placeOrderButton");
  missing.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  setTimeout(() => missing.focus({ preventScroll: true }), 300);
}
function verifyCode() {
  if (state.phoneVerified) return;
  if (Date.now() < codeLockUntil) { showLockoutCountdown(); return; }
  $("codeInput").value = $("codeInput").value.replace(/\D/g, "").slice(0, 6);
  if ($("codeInput").value.length < 6) {
    $("codeStatus").textContent = "Enter the 6-digit code from the text message.";
    $("codeStatus").classList.add("is-error");
    $("codeInput").focus();
    return;
  }
  if ($("codeInput").value !== TEST_CODE) {
    codeAttempts += 1;
    $("codeStatus").classList.add("is-error");
    if (codeAttempts >= 5) {
      codeLockUntil = Date.now() + 60000;
      codeCooldownUntil = Math.max(codeCooldownUntil, codeLockUntil);
      saveCodeGuard();
      showLockoutCountdown();
    } else {
      saveCodeGuard();
      $("codeStatus").textContent = "That code is not right — check it and try again.";
    }
    $("codeInput").select();
    return;
  }
  state.phoneVerified = true;
  state.verifiedPhoneDigits = phoneDigits();
  codeAttempts = 0; codeLockUntil = 0; saveCodeGuard();
  /* Remember this device as verified for this number (proof record,
     audit 3), so a returning customer never re-verifies the same
     phone. Contact details are stored separately, without any
     verified flag. */
  issueVerifiedProof(state.verifiedPhoneDigits);
  try { localStorage.setItem("counterdoor-details", JSON.stringify({
    name: $("nameInput").value.trim(), phone: $("phoneInput").value.trim(),
    address: $("addressInput").value.trim(), unit: $("unitInput").value.trim(),
    postal: $("postalInput").value.trim() })); } catch (e) { /* optional */ }
  setVerifiedUI();
  updatePlaceOrderButton();
  announce("Phone verified.");
  focusAfterVerify();
}
function setPlaceNote(message, kind) {
  const note = $("placeOrderNote");
  note.textContent = message;
  note.classList.toggle("status-error", kind === "error");
  note.classList.toggle("status-warning", kind === "warning");
  if (kind === "error") note.dataset.error = "1"; else delete note.dataset.error;
}
function updatePlaceOrderButton() {
  const btn = $("placeOrderButton");
  if (!btn) return;
  const t = cartTotals();
  const belowMin = state.fulfilment === "delivery" && t.subtotal > 0 &&
    t.subtotal < RESTAURANT.minimumDeliveryCents;
  btn.disabled = false; /* never a dead button: click explains what is missing */
  btn.classList.toggle("is-blocked", !state.phoneVerified || t.count === 0 || belowMin);
  btn.textContent = !state.phoneVerified ? "Verify phone to continue"
    : belowMin ? `Add ${money(RESTAURANT.minimumDeliveryCents - t.subtotal)} more for delivery`
    : `Place order \u00b7 ${money(t.total)}`;
  const sticky = $("stickyPlaceButton");
  if (sticky) { sticky.textContent = btn.textContent; sticky.classList.toggle("is-blocked", btn.classList.contains("is-blocked")); }
  if (!$("placeOrderNote").dataset.error)
    setPlaceNote(state.phoneVerified
      ? "Test mode: no payment taken; the order goes to the restaurant app in this same-browser preview."
      : "Use the temporary test code above to unlock the test order flow.");
}

/* ---------- tracking ---------- */
const TRACKING_STEPS = [
  "Order placed", "Accepted by the restaurant", "Being prepared",
  "Driver assigned", "Driver going to the restaurant", "Driver waiting for the food",
  "Picked up", "On the way", "Nearby", "Delivered",
];
const PICKUP_STEPS = [
  "Order placed", "Accepted by the restaurant", "Being prepared",
  "Ready for pickup", "Picked up",
];
function trackingSteps() { return state.fulfilment === "pickup" ? PICKUP_STEPS : TRACKING_STEPS; }
function renderTracking(currentStep) {
  const steps = trackingSteps();
  $("trackingTimeline").innerHTML = steps.map((label, i) =>
    `<li class="${i < currentStep ? "done" : i === currentStep ? "current" : ""}">${label}</li>`).join("");
  announce(steps[currentStep] || "");
  $("ratingPanel").hidden = currentStep < steps.length - 1;
  const back = $("backToMenuButton");
  back.classList.toggle("btn-primary", $("ratingPanel").hidden);
  back.classList.toggle("btn-secondary", !$("ratingPanel").hidden);
  $("messageDriverButton").hidden = state.fulfilment === "pickup";
  /* Call driver is real once a driver exists (step 3+ delivery);
     sample number in test build, driver's number from dispatch live. */
  $("callDriverLink").hidden = !(state.fulfilment === "delivery" && currentStep >= 3);
}
function renderStars(selected) {
  $("starRow").innerHTML = [1, 2, 3, 4, 5].map((n) =>
    `<button type="button" class="star-btn${n <= selected ? " is-on" : ""}" data-star="${n}"
       role="radio" aria-checked="${n === selected}" aria-label="${n} star${n > 1 ? "s" : ""}">
       <svg viewBox="0 0 24 24" width="30" height="30" fill="${n <= selected ? "currentColor" : "none"}"
         stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
         <path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z"/></svg>
     </button>`).join("");
}

/* ---------- order again (remembered device) ---------- */
function renderOrderAgain() {
  try {
    const saved = JSON.parse(localStorage.getItem("counterdoor-last-order") || "null");
    if (!saved || !saved.lines || !saved.lines.length) return;
    $("orderAgain").hidden = false;
    const when = saved.orderedAt ? new Date(saved.orderedAt) : null;
    const days = when ? Math.floor((new Date().setHours(0,0,0,0) - new Date(when).setHours(0,0,0,0)) / 864e5) : null;
    const whenText = days === null ? "" : days <= 0 ? " · Ordered today"
      : days === 1 ? " · Ordered yesterday"
      : " · Ordered " + when.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
    $("orderAgainSummary").textContent = saved.summary + whenText;
    const refill = () => {
      if (saved.fulfilment) setFulfilment(saved.fulfilment);
      if (typeof saved.tipPercent === "number") {
        state.tipPercent = saved.tipPercent;
        document.querySelectorAll("[data-tip]").forEach((b) => {
          const on = Number(b.dataset.tip) === state.tipPercent;
          b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", String(on));
        });
      }
      const skipped = [];
      let added = 0;
      saved.lines.forEach((l) => {
        const item = findItem(l.itemId);
        if (item && !itemUnavailable(item)) {
          const extra = Math.min(2000, Math.max(0, (Number(l.unitCents) || item.priceCents) - item.priceCents));
          addLine(item, l.qty, String(l.detail || "").slice(0, 160), item.priceCents + extra);
          added += 1;
        } else if (item) skipped.push(item.name);
      });
      return { added, skipped };
    };
    const reorder = (toCheckout) => {
      const { added, skipped } = refill();
      const notice = $("cartNotice");
      if (skipped.length) {
        notice.textContent = added
          ? `${skipped.join(", ")} ${skipped.length === 1 ? "is" : "are"} not available right now, so ${skipped.length === 1 ? "it was" : "they were"} left out. Everything else is in your cart.`
          : `${skipped.join(", ")} ${skipped.length === 1 ? "is" : "are"} not available right now, so nothing was added. Pick something else from the menu.`;
        notice.hidden = false;
        announce(notice.textContent);
      } else notice.hidden = true;
      /* Below-minimum or nothing added: land in cart with the reason,
         never a dead-end checkout (audit 6+7). */
      const t = cartTotals();
      const belowMin = state.fulfilment === "delivery" && t.subtotal > 0 &&
        t.subtotal < RESTAURANT.minimumDeliveryCents;
      if (toCheckout && added && !belowMin) { showView("checkout"); renderCart(); }
      else openCart();
    };
    $("orderAgainButton").onclick = () => reorder(false);
    $("orderAgainCheckoutButton").onclick = () => reorder(true);
    $("notYouButton").onclick = () => {
      localStorage.removeItem("counterdoor-last-order");
      localStorage.removeItem("counterdoor-details");
      localStorage.removeItem("counterdoor-verified");
      $("orderAgain").hidden = true;
    };
  } catch (e) { /* remembered device is optional; menu still works */ }
}

/* ---------- wiring ---------- */
document.addEventListener("input", (e) => {
  if (e.target.id === "customTipInput") {
    const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
    state.tipPercent = v;
    document.querySelectorAll("[data-tip]").forEach((b) => { b.classList.remove("is-active"); b.setAttribute("aria-pressed","false"); });
    renderCart(); saveDraft();
  }
});
document.addEventListener("click", (e) => {
  const add = e.target.closest("[data-add]");
  if (add) {
    const article = add.closest(".menu-item");
    quickAdd(findItem(add.dataset.add));
    /* Add becomes a stepper: keep keyboard focus on the new control
       instead of dropping it to the page body (fresh audit). */
    const next = article && article.querySelector("[data-row-inc]");
    if (next) next.focus({ preventScroll: true });
    return;
  }
  const rowInc = e.target.closest("[data-row-inc]"), rowDec = e.target.closest("[data-row-dec]");
  if (rowInc) {
    const item = findItem(rowInc.dataset.rowInc);
    const article = rowInc.closest(".menu-item");
    const lines = state.cart.filter((l) => l.itemId === item.id);
    const last = lines[lines.length - 1];
    if (last) addLine(item, 1, last.detail, last.unitCents); // same spice/extras, no dialog
    else quickAdd(item);
    const next = article && article.querySelector("[data-row-inc]");
    if (next) next.focus({ preventScroll: true });
    return;
  }
  if (rowDec) {
    const article = rowDec.closest(".menu-item");
    const lines = state.cart.filter((l) => l.itemId === rowDec.dataset.rowDec);
    const line = lines[lines.length - 1];
    if (line) { line.qty -= 1; if (line.qty <= 0) state.cart = state.cart.filter((l) => l !== line); renderCart(); }
    const next = article && (article.querySelector("[data-row-dec]") || article.querySelector("[data-add]"));
    if (next) next.focus({ preventScroll: true });
    return;
  }
  const card = e.target.closest(".menu-item");
  if (card && !e.target.closest("button")) { openItem(findItem(card.dataset.item)); return; }
  const upsell = e.target.closest("[data-upsell]");
  if (upsell) {
    const item = findItem(upsell.dataset.upsell);
    if (!item.options || item.options.length === 0) {
      // Simple upsell: add directly, button confirms "Added", total updates.
      state.justAddedUpsell = item.id;
      addLine(item, 1, "", item.priceCents);
      setTimeout(() => { state.justAddedUpsell = null; renderCart(); }, 1300);
    } else {
      // Needs a choice (e.g. pop flavour): sheet opens ON TOP of the
      // cart page (fixed backdrop z-100; cart is normal flow).
      openItem(item);
    }
    return;
  }
  const inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]");
  if (inc || dec) {
    const btn = inc || dec;
    const key = btn.dataset.inc || btn.dataset.dec;
    const listId = btn.closest("#summaryLines") ? "summaryLines" : "cartLines";
    const line = state.cart.find((l) => l.key === key);
    if (line) { line.qty = Math.min(MAX_QTY, line.qty + (inc ? 1 : -1)); if (line.qty <= 0) state.cart = state.cart.filter((l) => l !== line); renderCart(); }
    /* Lines re-render: restore focus to the same stepper (fresh audit). */
    const next = document.querySelector(
      `#${listId} [data-${inc ? "inc" : "dec"}="${CSS.escape(key)}"]`) ||
      document.querySelector(`#${listId} [data-inc], #${listId} [data-dec]`);
    if (next) next.focus({ preventScroll: true });
    return;
  }
  const toggle = e.target.closest("[data-fulfilment]");
  if (toggle) { setFulfilment(toggle.dataset.fulfilment); return; }
  const tip = e.target.closest("[data-tip]");
  if (tip) {
    state.tipPercent = Number(tip.dataset.tip); state.tipChosen = true;
    document.querySelectorAll("[data-tip]").forEach((b) => { b.classList.toggle("is-active", b === tip); b.setAttribute("aria-pressed", String(b === tip)); });
    renderCart(); return;
  }
  const star = e.target.closest("[data-star]");
  if (star) { renderStars(Number(star.dataset.star)); return; }
});
let searchTimer = null;
$("searchInput").addEventListener("focus", () => { if (!$("searchInput").value) $("searchChips").hidden = false; });
$("searchInput").addEventListener("blur", () => setTimeout(() => { $("searchChips").hidden = true; }, 180));
document.addEventListener("click", (e) => {
  const pair = e.target.closest("[data-pair]");
  if (pair) { const it = findItem(pair.dataset.pair); if (it) openItem(it); return; }
  const diet = e.target.closest("[data-diet]");
  if (diet) { state.diet = diet.dataset.diet;
    document.querySelectorAll("[data-diet]").forEach((b) => { b.classList.toggle("is-active", b === diet); b.setAttribute("aria-pressed", String(b === diet)); });
    renderMenu(); return; }
  if (e.target.closest("#largeTextToggle")) {
    const on = document.documentElement.classList.toggle("large-text");
    $("largeTextToggle").setAttribute("aria-pressed", String(on));
    $("largeTextToggle").classList.toggle("is-active", on); return; }
  const chip = e.target.closest("[data-search-chip]");
  if (chip) { $("searchInput").value = chip.dataset.searchChip;
    $("searchInput").dispatchEvent(new Event("input", { bubbles: true }));
    $("searchChips").hidden = true; }
});
$("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderMenu, 120);
});
function clearSearch() { state.search = ""; $("searchInput").value = ""; renderMenu(); $("searchInput").focus(); }
$("searchClear").addEventListener("click", clearSearch);
$("clearSearchButton").addEventListener("click", clearSearch);
document.querySelectorAll("[data-suggest]").forEach((b) => b.addEventListener("click", () => {
  state.search = b.dataset.suggest; $("searchInput").value = state.search; renderMenu();
}));
$("browseMenuButton").addEventListener("click", () => { menuScrollY = 0; showView("menu", { top: true }); });
document.querySelectorAll("[data-nav]").forEach((link) => link.addEventListener("click", (e) => {
  e.preventDefault();
  if (state.view !== "menu") showView("menu", { top: true });
  const target = link.dataset.nav === "top" ? document.body : $(link.dataset.nav);
  if (target === document.body) window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  else if (target) target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}));
$("categoryNav").addEventListener("click", (e) => {
  const link = e.target.closest(".category-link");
  if (!link) return;
  e.preventDefault();
  if (state.search) { state.search = ""; $("searchInput").value = ""; renderMenu(); }
  setActiveSection(link.dataset.section);
  const section = $("section-" + link.dataset.section);
  if (section) section.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
});
$("cartButton").addEventListener("click", openCart);
$("cartBar").addEventListener("click", openCart);
$("closeCart").addEventListener("click", closeCart);
$("closeItemModal").addEventListener("click", closeItemModal);
$("itemBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeItemModal(); });
$("itemModalBody").addEventListener("change", updateModalButton);
$("itemModalBody").addEventListener("input", updateModalButton);
$("qtyMinus").addEventListener("click", () => { modalQty = Math.max(1, modalQty - 1); $("qtyValue").textContent = modalQty; updateModalButton(); });
$("qtyPlus").addEventListener("click", () => { modalQty = Math.min(MAX_QTY, modalQty + 1); $("qtyValue").textContent = modalQty; updateModalButton(); });
$("addToCartButton").addEventListener("click", () => {
  const sel = modalSelection(), item = modalItem, qty = modalQty;
  const backToCart = modalReturnToCart;
  closeItemModal();
  addLine(item, qty, sel.detail, sel.unitCents);
  /* From the menu: stay on the menu (cart bar updates) so adding the next
     dish needs no extra tap. From the cart page (upsell): stay there. */
  if (backToCart) openCart();
});
$("checkoutButton").addEventListener("click", () => {
  if (cartTotals().count === 0) { announce("Your cart is empty. Add something from the menu first."); $("browseMenuButton").focus(); return; }
  showView("checkout"); renderCart();
});
$("backToMenu").addEventListener("click", goBack);
document.querySelectorAll('input[name="fulfilment"]').forEach((r) =>
  r.addEventListener("change", () => setFulfilment(r.value)));
function fmtLocalInput(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function setWhen(value) {
  /* Closed: ASAP is not a real choice — land on Schedule, preselected,
     with the earliest slot (next opening + prep) already filled in. */
  if (value === "asap" && asapProblem()) value = "scheduled";
  state.when = value;
  document.querySelectorAll("[data-when]").forEach((b) => {
    const active = b.dataset.when === value;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-pressed", String(active));
  });
  $("scheduleField").hidden = value !== "scheduled";
  if (value === "scheduled") {
    /* Only available slots exist in the select; an untouched default
       follows fulfilment (pickup prep vs delivery prep), a customer's
       own pick is kept while it remains an available slot. */
    buildScheduleOptions();
    setFieldError($("scheduleInput"), $("scheduleError"), scheduleProblem());
    syncFloatLabels();
  }
  updateWhenUI();
}
document.querySelectorAll("[data-when]").forEach((b) =>
  b.addEventListener("click", () => setWhen(b.dataset.when)));
function scheduleProblem() {
  const v = $("scheduleInput").value;
  if (!v) return "Pick a date and time for your order.";
  const when = new Date(v), now = restaurantNow();
  if (isNaN(when)) return "Pick a date and time for your order.";
  if (when < now) return "That time has already passed — pick a later time.";
  if (!isOpenNow(now) && when < earliestValidSchedule(now)) {
    const e = earliestValidSchedule(now);
    return `Earliest is ${dayLabel(e, now)} ${timeLabel(e)} — we open ${dayLabel(nextOpening(now), now)} ${timeLabel(nextOpening(now))} and need prep time.`;
  }
  if (when < new Date(now.getTime() + 30 * 60000))
    return "Give us at least 30 minutes — pick a time a little later, or choose As soon as possible.";
  if (when > new Date(now.getTime() + RESTAURANT.scheduleMaxDays * 864e5))
    return `We take scheduled orders up to ${RESTAURANT.scheduleMaxDays} days ahead — pick a sooner time.`;
  if (!isOpenNow(when))
    return `We are closed at that time (open ${RESTAURANT.hours.today}) — pick a time while we are open.`;
  if (state.cart.some((l) => l.itemId === "lunch") && !lunchAvailable(when))
    return "Lunch Special is weekdays until 3 p.m. — pick a weekday lunch time, or remove it from your cart.";
  if (!availableScheduleSlots(now).some((slot) => fmtLocalInput(slot) === v))
    return "That time is not available — pick one of the available times.";
  return "";
}
const onScheduleInput = () => {
  scheduleTouched = true;
  setFieldError($("scheduleInput"), $("scheduleError"), scheduleProblem());
  updateLunchWarning();
};
$("scheduleInput").addEventListener("input", onScheduleInput);
$("scheduleInput").addEventListener("change", onScheduleInput);
$("sendCodeButton").addEventListener("click", sendCode);
$("phoneInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendCode(); } });
$("codeInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); verifyCode(); } });
/* Auto-verify: the moment the full correct code is in — typed, pasted, or
   autofilled — it verifies itself. No Verify tap needed.
   Wrong full code shows an error and can be corrected. */
$("codeInput").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
  if (e.target.value.length === 6 && !state.phoneVerified) verifyCode();
  else if (e.target.value.length < 6 && $("codeStatus").classList.contains("is-error")) {
    $("codeStatus").classList.remove("is-error");
    $("codeStatus").textContent = "Type the 6-digit code — it verifies by itself.";
    $("codeStatus").classList.remove("is-success");
  }
});
$("phoneInput").addEventListener("input", () => {
  if (state.phoneVerified && phoneDigits() !== state.verifiedPhoneDigits) clearVerifiedUI();
});
/* Enter moves to the next field instead of doing nothing / submitting. */
const ENTER_NEXT = { addressInput: "postalInput", unitInput: "postalInput",
  postalInput: "nameInput", notesInput: "nameInput", nameInput: "phoneInput" };
Object.entries(ENTER_NEXT).forEach(([from, to]) => {
  $(from).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (from === "addressInput" && !$("addressSuggestions").hidden) return; // suggestion pick handles Enter
    e.preventDefault(); $(to).focus();
  });
});
$("postalInput").addEventListener("input", (e) => {
  const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  e.target.value = raw.length > 3 ? raw.slice(0, 3) + " " + raw.slice(3) : raw;
  /* Flag a wrong shape as soon as it is complete enough to judge —
     a US ZIP must not silently reformat into a fake postal code. */
  let msg = "";
  if (/^\d{5}$/.test(raw)) msg = "That looks like a US ZIP code. We deliver in Halifax — enter a Canadian postal code, like B3K 1A1.";
  else if (raw.length === 6 && !/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(raw))
    msg = "That postal code does not look right. Example: B3K 1A1.";
  else if (raw.length >= 3 && /^[A-Z]\d[A-Z]/.test(raw) && !(raw.slice(0, 3) in POSTAL_KM) &&
      !(state.deliveryDistanceKm != null && !state.deliveryDistanceEstimated))
    msg = "That postal code is outside our delivery area. Choose pickup, or call us and we will see what we can do.";
  setFieldError(e.target, $("postalError"), msg);
});
let trackingStep = 0;
function setFieldError(input, errorEl, message) {
  input.setAttribute("aria-invalid", message ? "true" : "false");
  if (errorEl) { errorEl.hidden = !message; errorEl.textContent = message || ""; }
  return !message;
}
/* Address sanity (client-side only; real geocoding is server-side):
   a street address needs a house number, and a typed city must not
   contradict the postal code's area. */
function addressProblem() {
  const addr = $("addressInput").value.trim();
  if (!addr) return "Add your delivery address, or switch to pickup.";
  if (!/\d/.test(addr)) return "Add the house number and street, like 123 Robie Street.";
  const postal = $("postalInput").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const areas = [["dartmouth", ["B2W","B2Y","B3A","B3B"]], ["bedford", ["B4A","B4B"]],
    ["sackville", ["B4C","B4E","B4G"]], ["halifax", ["B3H","B3J","B3K","B3L","B3M","B3N","B3P","B3S","B3T","B3V","B3W","B3X","B3Y","B3Z"]]];
  const lower = addr.toLowerCase();
  for (const [city, prefixes] of areas)
    if (lower.includes(city) && postal.length >= 3 && postal.slice(0,3) in POSTAL_KM && !prefixes.includes(postal.slice(0,3)))
      return `That address says ${city[0].toUpperCase()+city.slice(1)} but the postal code is for a different area \u2014 check both.`;
  return "";
}
function validateCheckout() {
  let ok = true, firstBad = null;
  const check = (input, errorEl, message) => {
    if (!setFieldError(input, errorEl, message)) { ok = false; if (!firstBad) firstBad = input; }
  };
  check($("nameInput"), $("nameError"), $("nameInput").value.trim() ? "" : "Add your name so the restaurant knows whose order it is.");
  if (state.fulfilment === "delivery") {
    check($("addressInput"), $("addressError"), addressProblem());
    $("postalInput").value = $("postalInput").value.trim().toUpperCase();
    const postal = $("postalInput").value;
    if (!postal)
      check($("postalInput"), $("postalError"), "Add your postal code so we can check the delivery area.");
    else if (!/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/.test(postal))
      check($("postalInput"), $("postalError"), "That postal code does not look right. Example: B3K 1A1.");
    else if (!postal.startsWith("B") || !(postal.replace(/[^A-Z0-9]/g, "").slice(0, 3) in POSTAL_KM) &&
        !(state.deliveryDistanceKm != null && !state.deliveryDistanceEstimated &&
          state.deliveryDistanceKm <= RESTAURANT.deliveryZone.maxKm))
      check($("postalInput"), $("postalError"), "That postal code is outside our delivery area. Choose pickup, or call us and we will see what we can do.");
    else {
      check($("postalInput"), $("postalError"), "");
      if (state.deliveryDistanceKm != null && state.deliveryDistanceKm > RESTAURANT.deliveryZone.maxKm)
        check($("addressInput"), $("addressError"), `That address is about ${state.deliveryDistanceKm.toFixed(1)} km away, outside our delivery area. Choose pickup, or call us and we will see what we can do.`);
    }
  }
  if (state.when === "scheduled")
    check($("scheduleInput"), $("scheduleError"), scheduleProblem());
  else if (lunchProblem()) {
    updateLunchWarning();
    ok = false;
    if (!firstBad) firstBad = document.querySelector('[data-when="scheduled"]');
  }
  if (firstBad) { if (window.__openCheckoutCard) window.__openCheckoutCard(firstBad); firstBad.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); setTimeout(() => firstBad.focus({ preventScroll: true }), 350); }
  return ok;
}
[["nameInput","nameError"],["addressInput","addressError"]].forEach(([id, errId]) =>
  $(id).addEventListener("input", () => setFieldError($(id), $(errId), "")));
$("postalInput").addEventListener("input", estimateFromPostal);
$("addressInput").addEventListener("blur", estimateFromPostal);
$("phoneInput").addEventListener("input", () => {
  const v = $("phoneInput").value;
  setFieldError($("phoneInput"), $("phoneError"),
    /[a-z]/i.test(v) ? "Enter digits only — no extension. We text this number." : "");
});
$("phoneInput").addEventListener("blur", () => {
  const v = $("phoneInput").value.trim();
  const digits = v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!v) return;
  if (/[a-z]/i.test(v) || digits.length !== 10) {
    setFieldError($("phoneInput"), $("phoneError"),
      "That number does not look right. Example: (902) 555-0100.");
    return;
  }
  setFieldError($("phoneInput"), $("phoneError"), "");
  $("phoneInput").value = `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}`;
});
let placingOrder = false;
window.__resetPlacing = () => { placingOrder = false; };
$("placeOrderButton").addEventListener("click", async () => {
  if (placingOrder) return;
  if (cartTotals().count === 0) { setPlaceNote("Your cart is empty — add something from the menu first.", "warning"); return; }
  if (state.fulfilment === "delivery" && cartTotals().subtotal < RESTAURANT.minimumDeliveryCents) {
    setPlaceNote(`Delivery minimum is ${money(RESTAURANT.minimumDeliveryCents)} — add ${money(RESTAURANT.minimumDeliveryCents - cartTotals().subtotal)} more, or switch to pickup.`, "warning");
    openCart(); return;
  }
  if (!state.phoneVerified) {
    /* One tap does the next step: if the number is ready, send the code
       right here instead of just pointing at the phone field. */
    setPlaceNote("One quick step: we sent a code to your phone — type it in and it verifies by itself.");
    $("phoneInput").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    setTimeout(() => { if (phoneDigits().length >= 10) sendCode(); else $("phoneInput").focus({ preventScroll: true }); }, 350);
    return;
  }
  if (!validateCheckout()) {
    setPlaceNote("Check the highlighted fields above.", "error");
    return;
  }
  if (!navigator.onLine) {
    setPlaceNote("You are offline — reconnect and place the order again. Your cart is saved on this device.", "warning");
    return;
  }
  if (state.when !== "scheduled" && asapProblem()) {
    setWhen("scheduled");
    setPlaceNote(`${asapProblem()} Your order is set to schedule for ${dayLabel(scheduleDate())} ${timeLabel(scheduleDate())}. Check the time above, then place the order.`, "warning");
    $("scheduleInput").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    return;
  }
  if (!validateCardIfUsed(true)) {
    setPlaceNote("Check the card details, or clear them to use a wallet.", "error");
    return;
  }
  applyEngineStock();
  const gone = state.cart.filter((l) => { const it = findItem(l.itemId); return !it || it.soldOut; });
  if (gone.length) {
    setPlaceNote(gone.map((l) => l.name).join(", ") + " just sold out — remove it from the cart or pick a substitute, then place the order.", "error");
    return;
  }
  const t = cartTotals();
  try {
    localStorage.setItem("counterdoor-details", JSON.stringify({
      name: $("nameInput").value.trim(), phone: $("phoneInput").value.trim(),
      address: $("addressInput").value.trim(), unit: $("unitInput").value.trim(),
      postal: $("postalInput").value.trim(),
    }));
    localStorage.setItem("counterdoor-last-order", JSON.stringify({
      summary: state.cart.map((l) => `${l.qty} × ${l.name}${l.detail ? " (" + l.detail + ")" : ""}`).join(", ") +
        ` · ${money(t.subtotal)}`,
      orderedAt: Date.now(), fulfilment: state.fulfilment, tipPercent: state.tipPercent,
      lines: state.cart.map((l) => ({ itemId: l.itemId, qty: l.qty, detail: l.detail, unitCents: l.unitCents })),
    }));
  } catch (e) { /* remembered device is optional */ }
  const schedNote = ""; /* scheduled detail lives in the banner below */
  placingOrder = true;
  state.orderPlaced = true;
  trackingStep = 0;
  let placed = null;
  if (CD) {
    placed = CD.placeOrder({
      fulfilment: state.fulfilment,
      customer: $("nameInput").value.trim(), phone: $("phoneInput").value.trim(),
      address: state.fulfilment === "delivery" ? [$("addressInput").value.trim(), $("unitInput").value.trim(), $("postalInput").value.trim()].filter(Boolean).join(", ") : "",
      notes: ($("notesInput") ? $("notesInput").value.trim() : ""),
      items: state.cart.map((l) => ({ itemId: l.itemId, name: l.name, qty: l.qty, priceCents: l.unitCents, opt: l.detail })),
      foodCents: t.subtotal, feeCents: t.deliveryFee, tipCents: t.tip, taxCents: t.tax, totalCents: t.total,
      scheduledFor: state.when === "scheduled" && scheduleDate() ? scheduleDate().toISOString() : null,
    });
    currentOrderId = placed.id;
    if (CD.mode === "remote") {
      /* Never claim success until the server accepted the order.
         Sold out / paused / minimum / offline reject here in plain
         words, cart stays intact, no fake tracking screen. */
      setPlaceNote("Sending your order to the restaurant…");
      try {
        await CD.whenSynced(placed.id);
        const real = CD.getOrder(placed.id);
        if (real) currentOrderId = real.id;
      } catch (e) {
        placingOrder = false; state.orderPlaced = false;
        setPlaceNote(CD.plainError(e && e.message || e) + " Your cart is saved — nothing was charged.", "error");
        return;
      }
    }
    ["cardNumberInput","cardExpiryInput","cardCvcInput"].forEach((id) => { const el = $(id); if (el) el.value = ""; });
    try { localStorage.setItem("counterdoor-current-order", currentOrderId); } catch (e) {}
  }
  /* Fresh rating + message thread for every order. */
  selectedStars = 0; ratingSent = false; renderStars(0);
  $("submitRatingButton").disabled = false;
  $("submitRatingButton").textContent = "Send rating";
  $("ratingStatus").textContent = "";
  $("ratingComment").value = "";
  $("messageThread").innerHTML = "";
  $("messageBox").hidden = true;
  $("trackingMeta").textContent =
    `Order ${currentOrderId || ""} — test mode, no payment taken · ${state.fulfilment === "delivery" ? "Delivery" : "Pickup"} · ${CD && CD.mode === "remote" ? "sent to the restaurant" : "local demo mode — same-browser preview sync, not connected"}${schedNote}`;
  const schedBanner = $("trackingScheduled");
  if (schedBanner) {
    const when = state.when === "scheduled" ? scheduleDate() : null;
    schedBanner.hidden = !when;
    if (when) schedBanner.textContent =
      `Scheduled for ${when.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })} at ${timeLabel(when)} (${dayLabel(when)}). Paid now in the live version — test mode, no payment taken. We start preparing so it is ready for that time.`;
  }
  $("trackingStatus").textContent = "";
  const recap = $("trackingRecap");
  recap.hidden = false;
  recap.innerHTML = "<h2>Order summary</h2>" + state.cart.map((l) =>
    `<div class="total-row"><span>${l.qty} &times; ${esc(l.name)}${l.detail ? " (" + esc(l.detail) + ")" : ""}</span><span>${money(l.unitCents * l.qty)}</span></div>`).join("") +
    `<div class="total-row total-grand"><span>Total</span><span>${money(t.total)}</span></div>`;
  $("simulateStepButton").hidden = true; /* real status from restaurant app, no fake simulate */
  syncTrackingFromEngine();
  renderTracking(trackingStep);
  state.cart = []; saveCart();
  showView("tracking");
});
function stepForStatus(status) {
  const pickup = state.fulfilment === "pickup";
  const map = pickup
    ? { scheduled:0, new:0, preparing:2, ready:3, delivered:4, rejected:0, cancelled:0 }
    : { scheduled:0, new:0, preparing:2, ready:3, delivery:7, delivered:9, rejected:0, cancelled:0 };
  return map[status] ?? 0;
}
function syncTrackingFromEngine() {
  if (!CD || !currentOrderId) return;
  const o = CD.getOrder(currentOrderId); if (!o) return;
  state.fulfilment = o.fulfilment;
  trackingStep = stepForStatus(o.status);
  renderTracking(trackingStep);
  const labels = { scheduled:"Scheduled — paid now (test), kitchen alerted at cooking time.", new:"Sent to the restaurant — waiting for them to accept.", preparing:"Accepted — being prepared.", ready: o.fulfilment === "pickup" ? "Ready for pickup." : "Ready — driver being assigned around ready time.", delivery:"Picked up — on the way.", delivered: o.fulfilment === "pickup" ? "Picked up. Enjoy!" : "Delivered, proof saved.", rejected:"The restaurant could not take this order — test refund issued in full.", cancelled:"Cancelled — test refund issued in full." };
  $("trackingStatus").textContent = o.syncError
    ? "Sync problem: " + o.syncError
    : (labels[o.status] || o.status);
  const cancelBtn = $("cancelOrderButton");
  if (cancelBtn) {
    const cancellable = ["new","scheduled"].includes(o.status) &&
      (!o.scheduledFor || new Date(o.scheduledFor).getTime() - Date.now() > 2*3600*1000);
    cancelBtn.hidden = !cancellable;
  }
  const thread = $("messageThread");
  if (thread && o.messages.length) {
    thread.innerHTML = o.messages.map((m) =>
      `<li class="${m.from === "customer" ? "message-mine" : "message-theirs"}">${esc(m.text)}</li>`).join("");
  }
}
if (CD) CD.subscribe(() => { applyEngineStock(); renderMenu(); syncTrackingFromEngine(); });
const cancelBtnEl = $("cancelOrderButton");
if (cancelBtnEl) cancelBtnEl.addEventListener("click", async () => {
  if (!CD || !currentOrderId) return;
  const o = CD.getOrder(currentOrderId);
  CD.transition(currentOrderId, "cancelled", "Customer cancelled before acceptance", "customer");
  if (o) CD.refund(currentOrderId, o.totalCents, "Customer cancelled before acceptance — full test refund", "system");
  syncTrackingFromEngine();
  if (CD.mode === "remote") {
    try { await CD.whenSynced(currentOrderId); }
    catch (e) { $("trackingStatus").textContent =
      "Cancel did not reach the restaurant: " + CD.plainError(e && e.message || e) +
      " Call the restaurant to be sure."; }
    syncTrackingFromEngine();
  }
});
$("simulateStepButton").addEventListener("click", () => {
  trackingStep = Math.min(trackingSteps().length - 1, trackingStep + 1);
  renderTracking(trackingStep);
  if (trackingStep >= trackingSteps().length - 1) $("simulateStepButton").hidden = true;
});
let selectedStars = 0;
let ratingSent = false;
$("starRow").addEventListener("click", (e) => {
  const star = e.target.closest("[data-star]");
  if (star && !ratingSent) { selectedStars = Number(star.dataset.star); renderStars(selectedStars); }
});
$("starRow").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  e.preventDefault();
  selectedStars = Math.min(5, Math.max(1, (selectedStars || 0) + (e.key === "ArrowRight" ? 1 : -1)));
  renderStars(selectedStars);
  const btn = document.querySelector(`[data-star="${selectedStars}"]`);
  if (btn) btn.focus();
});
$("submitRatingButton").addEventListener("click", async () => {
  if (!selectedStars) { $("ratingStatus").textContent = "Tap a star first, then send your rating."; $("ratingStatus").className = "muted small status-error"; return; }
  ratingSent = true;
  document.querySelectorAll("[data-star]").forEach((b) => { b.disabled = true; });
  if (CD && currentOrderId) {
    CD.rate(currentOrderId, selectedStars, $("ratingComment").value.trim());
    if (CD.mode === "remote") {
      try { await CD.whenSynced(currentOrderId); }
      catch (e) {
        ratingSent = false;
        document.querySelectorAll("[data-star]").forEach((b) => { b.disabled = false; });
        $("submitRatingButton").disabled = false;
        $("ratingStatus").textContent = "Rating did not send: " + CD.plainError(e && e.message || e);
        $("ratingStatus").className = "muted small status-error";
        return;
      }
    }
  }
  $("ratingStatus").textContent = "Thanks for rating — sent to the restaurant.";
  $("ratingStatus").className = "muted small status-success";
  $("submitRatingButton").disabled = true;
  $("submitRatingButton").textContent = "Rating sent";
});
let messageTarget = "restaurant";
function openMessageBox(target) {
  messageTarget = target;
  $("messageBox").hidden = false;
  $("messageInput").placeholder = target === "driver" ? "Message your driver" : "Message the restaurant";
  $("trackingStatus").textContent = target === "driver" && trackingStep < 3
    ? "Your driver gets this once one is assigned."
    : "";
  $("messageInput").focus();
}
$("messageRestaurantButton").addEventListener("click", () => openMessageBox("restaurant"));
$("messageDriverButton").addEventListener("click", () => openMessageBox("driver"));
async function sendMessage() {
  const text = $("messageInput").value.trim();
  if (!text) { $("trackingStatus").textContent = "Type a message first."; return; }
  const li = document.createElement("li");
  li.className = "message-mine";
  li.textContent = text; /* textContent: never HTML */
  $("messageThread").appendChild(li);
  $("messageInput").value = "";
  syncFloatLabels();
  if (CD && currentOrderId) {
    CD.addMessage(currentOrderId, "customer", text);
    if (CD.mode === "remote") {
      $("trackingStatus").textContent = "Sending…";
      try { await CD.whenSynced(currentOrderId); }
      catch (e) {
        $("trackingStatus").textContent =
          "Message did not send: " + CD.plainError(e && e.message || e);
        return;
      }
    }
  }
  $("trackingStatus").textContent = `Sent to the ${messageTarget}.`;
  announce("Message sent.");
}
$("sendMessageButton").addEventListener("click", sendMessage);
$("messageInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); sendMessage(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (!$("itemBackdrop").hidden) closeItemModal(); else if (state.view === "cart") closeCart(); }
  if ((e.key === "Enter" || e.key === " ") && e.target.classList &&
      e.target.classList.contains("menu-item")) {
    e.preventDefault();
    openItem(findItem(e.target.dataset.item));
  }
});

/* ---------- smart address autocomplete ----------
   Photon (OpenStreetMap data, no API key), debounced, Halifax-biased.
   Production at scale may need paid geocoding (Google/Mapbox) — Photon is
   a free community service with fair-use limits, so we debounce, cache,
   cap results, and never call it per keystroke. Manual typing always works. */
const HALIFAX = { lat: 44.6488, lon: -63.5752 };
let addressTimer = null, addressAbort = null, addressCache = {}, addressActive = -1, addressResults = [];
function addressLabel(p) {
  const street = [p.housenumber, p.street || p.name].filter(Boolean).join(" ");
  return [street, p.city || p.town || p.village, p.state, p.postcode].filter(Boolean).join(", ");
}
function closeSuggestions() {
  $("addressSuggestions").hidden = true;
  $("addressInput").setAttribute("aria-expanded", "false");
  $("addressInput").removeAttribute("aria-activedescendant");
  addressActive = -1;
}
function showSuggestions(features) {
  addressResults = features;
  const list = $("addressSuggestions");
  if (!features.length) { closeSuggestions(); return; }
  list.innerHTML = features.map((f, i) =>
    `<li role="option" id="addr-opt-${i}" data-addr="${i}" aria-selected="false">${esc(addressLabel(f.properties))}</li>`).join("");
  list.hidden = false;
  $("addressInput").setAttribute("aria-expanded", "true");
  addressActive = -1;
}
function pickSuggestion(i) {
  const f = addressResults[i]; if (!f) return;
  const p = f.properties;
  $("addressInput").value = [p.housenumber, p.street || p.name].filter(Boolean).join(" ") || addressLabel(p);
  if (p.postcode) $("postalInput").value = p.postcode;
  $("addressInput").removeAttribute("aria-invalid");
  $("addressStatus").textContent = p.city ? `${p.city}${p.postcode ? " · " + p.postcode : ""}` : "";
  const coords = f.geometry && f.geometry.coordinates;
  if (coords && coords.length === 2)
    setDeliveryDistance(distanceKm(RESTAURANT.lat, RESTAURANT.lon, coords[1], coords[0]), false);
  else estimateFromPostal();
  closeSuggestions();
  syncFloatLabels();
  /* Unit is optional: jump to the next field actually needed. */
  const next = !$("nameInput").value.trim() ? $("nameInput")
    : !$("phoneInput").value.trim() ? $("phoneInput") : $("sendCodeButton");
  next.focus();
}
async function fetchSuggestions(q) {
  if (addressCache[q]) { showSuggestions(addressCache[q]); return; }
  if (addressAbort) addressAbort.abort();
  addressAbort = new AbortController();
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${HALIFAX.lat}&lon=${HALIFAX.lon}&limit=6&lang=en`;
    const res = await fetch(url, { signal: addressAbort.signal });
    if (!res.ok) throw new Error("geocode " + res.status);
    const data = await res.json();
    let features = (data.features || []).filter((f) => f.properties && (f.properties.street || f.properties.name));
    // Prefer Nova Scotia / Canada results, keep others after.
    features.sort((a, b) => {
      const score = (f) => (f.properties.state === "Nova Scotia" ? 0 : f.properties.country === "Canada" ? 1 : 2);
      return score(a) - score(b);
    });
    features = features.slice(0, 5);
    addressCache[q] = features;
    $("addressStatus").textContent = features.length ? "" : "No matches — keep typing or enter it manually.";
    $("addressStatus").className = "muted small" + (features.length ? "" : " status-warning");
    showSuggestions(features);
  } catch (err) {
    if (err.name === "AbortError") return;
    closeSuggestions();
    $("addressStatus").textContent = "Suggestions unavailable right now — type your address manually.";
    $("addressStatus").className = "muted small status-warning";
  }
}
$("addressInput").addEventListener("input", (e) => {
  if (state.deliveryDistanceKm != null && !state.deliveryDistanceEstimated) setDeliveryDistance(null, false);
  const q = e.target.value.trim();
  clearTimeout(addressTimer);
  if (q.length < 3) { closeSuggestions(); return; }
  addressTimer = setTimeout(() => fetchSuggestions(q), 350);
});
$("addressInput").addEventListener("keydown", (e) => {
  const list = $("addressSuggestions");
  if (list.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    addressActive = e.key === "ArrowDown"
      ? Math.min(addressResults.length - 1, addressActive + 1)
      : Math.max(0, addressActive - 1);
    [...list.children].forEach((li, i) => {
      li.classList.toggle("is-active", i === addressActive);
      li.setAttribute("aria-selected", String(i === addressActive));
    });
    $("addressInput").setAttribute("aria-activedescendant", "addr-opt-" + addressActive);
  } else if (e.key === "Enter" && addressActive >= 0) {
    e.preventDefault(); pickSuggestion(addressActive);
  } else if (e.key === "Escape") closeSuggestions();
});
$("addressSuggestions").addEventListener("click", (e) => {
  const li = e.target.closest("[data-addr]");
  if (li) pickSuggestion(Number(li.dataset.addr));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".address-wrap")) closeSuggestions();
});
$("useLocationButton").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("addressStatus").textContent = "Location is not available on this device — type your address.";
    $("addressStatus").className = "muted small status-warning";
    return;
  }
  $("addressStatus").textContent = "Finding your location…";
  navigator.geolocation.getCurrentPosition(async (pos) => {
    try {
      const { latitude, longitude } = pos.coords;
      const res = await fetch(`https://photon.komoot.io/reverse?lat=${latitude}&lon=${longitude}&lang=en`);
      if (!res.ok) throw new Error("reverse " + res.status);
      const data = await res.json();
      const f = (data.features || [])[0];
      if (!f) throw new Error("no result");
      addressResults = [f]; pickSuggestion(0);
      $("addressStatus").textContent = "Location added — check the address is right.";
      $("addressStatus").className = "muted small status-success";
    } catch (err) {
      $("addressStatus").textContent = "Could not turn your location into an address — type it manually.";
      $("addressStatus").className = "muted small status-warning";
    }
  }, () => {
    $("addressStatus").textContent = "Location permission was not given — type your address manually.";
    $("addressStatus").className = "muted small status-warning";
  }, { timeout: 10000, maximumAge: 60000 });
});

/* Focus trap: Tab stays inside the open modal. */
document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const container = !$("itemBackdrop").hidden ? $("itemModal") : null;
  if (!container) return;
  const focusables = [...container.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select, a[href], [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
    e.preventDefault(); last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault(); first.focus();
  }
});
$("stickyPlaceButton").addEventListener("click", () => $("placeOrderButton").click());
if ($("editCartButton")) $("editCartButton").addEventListener("click", openCart);
function walletPay(name) {
  const note = $("paymentNote");
  note.hidden = false;
  if (cartTotals().count === 0) { note.textContent = "Your cart is empty — add something from the menu first."; note.className = "field-note status-warning"; return; }
  if (!state.phoneVerified) {
    note.textContent = `One quick step: type the code we sent, then ${name} can complete the order.`; note.className = "field-note status-warning";
    $("phoneInput").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    setTimeout(() => { if (phoneDigits().length >= 10) sendCode(); else $("phoneInput").focus({ preventScroll: true }); }, 350);
    return;
  }
  /* Real wallets need Stripe + domain verification. Test build: clear
     inline feedback and the test order path — never a fake charge. */
  note.textContent = `Test mode — ${name} connects with Stripe setup, no payment taken. Placing your test order.`; note.className = "field-note";
  setTimeout(() => $("placeOrderButton").click(), 450);
}
$("applePayButton").addEventListener("click", () => walletPay("Apple Pay"));
$("googlePayButton").addEventListener("click", () => walletPay("Google Pay"));
/* Show the device's own wallet first; both stay available. */
(function orderWallets() {
  const ua = navigator.userAgent || "";
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua);
  const wrap = $("walletButtons");
  if (!apple && wrap) wrap.appendChild($("applePayButton")); // Google Pay first elsewhere
})();
/* Card format validation only (test build). Production: Stripe
   Elements hosts these fields and does these format checks instantly;
   numbers never enter our code, storage, or logs. Format checks can
   catch a mistyped number/date/code length, but only the bank knows
   if the CVC matches that card or funds exist — that answer comes
   back at payment time as a plain decline, no charge, fix + retry. */
function cardBrand(digits) {
  if (/^4/.test(digits)) return { name: "Visa", lengths: [13, 16, 19], cvc: 3 };
  if (/^(5[1-5]|2[2-7])/.test(digits)) return { name: "Mastercard", lengths: [16], cvc: 3 };
  if (/^3[47]/.test(digits)) return { name: "Amex", lengths: [15], cvc: 4 };
  if (/^(6011|65|64[4-9])/.test(digits)) return { name: "Discover", lengths: [16, 19], cvc: 3 };
  if (/^35/.test(digits)) return { name: "JCB", lengths: [16, 17, 18, 19], cvc: 3 };
  if (/^62/.test(digits)) return { name: "UnionPay", lengths: [16, 17, 18, 19], cvc: 3 };
  if (/^(36|38|30[0-5])/.test(digits)) return { name: "Diners Club", lengths: [14], cvc: 3 };
  return null;
}
const luhnOk = (digits) => {
  let sum = 0;
  [...digits].reverse().forEach((d, i) => {
    let n = Number(d);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  });
  return digits.length > 0 && sum % 10 === 0;
};
const cardDigits = (id) => $(id).value.replace(/\D/g, "");
function markCardField(input, errorEl, message) {
  setFieldError(input, errorEl, message);
  const valid = !message && !!input.value;
  input.classList.toggle("is-valid", valid);
  const field = input.closest(".float-field");
  if (field) field.classList.toggle("is-valid", valid);
  return !message;
}
/* Each checker returns "" when the field is fine (or still empty and
   not being forced), else the plain message for under that field. */
function cardNumberProblem(force) {
  const digits = cardDigits("cardNumberInput");
  if (!digits) return force ? "Enter the card number, or clear the card fields to use a wallet." : "";
  const brand = cardBrand(digits);
  if (!brand || !brand.lengths.includes(digits.length) || !luhnOk(digits))
    return "Check the card number.";
  return "";
}
function cardExpiryProblem(force) {
  const digits = cardDigits("cardExpiryInput");
  if (!digits) return force ? "Enter the expiry date." : "";
  if (digits.length !== 4) return "Enter expiry as MM / YY.";
  const month = Number(digits.slice(0, 2)), year = 2000 + Number(digits.slice(2));
  if (month < 1 || month > 12) return "Check the expiry month.";
  if (new Date(year, month) <= new Date()) return "That date has passed.";
  if (year > new Date().getFullYear() + 20) return "Check the expiry date.";
  return "";
}
function cardCvcProblem(force) {
  const digits = cardDigits("cardCvcInput");
  const brand = cardBrand(cardDigits("cardNumberInput"));
  const want = brand ? brand.cvc : 3;
  if (!digits) return force ? `Enter the ${want}-digit code.` : "";
  if (digits.length !== want) return `Check the ${want}-digit code.`;
  return "";
}
const CARD_FIELDS = [
  ["cardNumberInput", "cardNumberError", cardNumberProblem],
  ["cardExpiryInput", "cardExpiryError", cardExpiryProblem],
  ["cardCvcInput", "cardCvcError", cardCvcProblem],
];
/* All three empty = wallet path, fine. Any one filled = all three
   must be right; errors sit under the exact field. With focus=true
   (Place Order) the first problem field is scrolled to + focused. */
function validateCardIfUsed(focusFirst) {
  const anyFilled = CARD_FIELDS.some(([id]) => cardDigits(id));
  let firstBad = null;
  CARD_FIELDS.forEach(([id, errId, problem]) => {
    const msg = anyFilled ? problem(true) : "";
    if (!markCardField($(id), $(errId), msg) && !firstBad) firstBad = $(id);
  });
  if (firstBad && focusFirst) {
    firstBad.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    setTimeout(() => firstBad.focus({ preventScroll: true }), 350);
  }
  return !firstBad;
}
/* Flag as soon as a field is complete or left — never mid-typing.
   A complete, correct field quietly advances to the next one. */
function checkCardField(id, advanceTo) {
  const [, errId, problem] = CARD_FIELDS.find(([f]) => f === id);
  const msg = problem(false);
  markCardField($(id), $(errId), msg);
  if (!msg && advanceTo) $(advanceTo).focus();
  return !msg;
}
$("cardNumberInput").addEventListener("input", (e) => {
  const digits = e.target.value.replace(/\D/g, "").slice(0, 19);
  const amex = /^3[47]/.test(digits);
  e.target.value = amex
    ? [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)].filter(Boolean).join(" ")
    : digits.replace(/(\d{4})(?=\d)/g, "$1 ");
  setFieldError(e.target, $("cardNumberError"), "");
  e.target.classList.remove("is-valid");
  const brand = cardBrand(digits);
  const complete = (brand && brand.lengths.includes(digits.length) &&
    (digits.length >= 15 || digits.length === Math.max(...brand.lengths))) ||
    (!brand && digits.length >= 16); // unrecognized brand at full length
  if (complete) checkCardField("cardNumberInput", "cardExpiryInput");
  if ($("cardCvcInput").value) checkCardField("cardCvcInput"); // Amex changes code length
});
$("cardExpiryInput").addEventListener("input", (e) => {
  const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
  e.target.value = digits.length > 2 ? digits.slice(0, 2) + " / " + digits.slice(2) : digits;
  setFieldError(e.target, $("cardExpiryError"), "");
  e.target.classList.remove("is-valid");
  if (digits.length === 4) checkCardField("cardExpiryInput", "cardCvcInput");
});
$("cardCvcInput").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4);
  setFieldError(e.target, $("cardCvcError"), "");
  e.target.classList.remove("is-valid");
  const brand = cardBrand(cardDigits("cardNumberInput"));
  const want = brand ? brand.cvc : 3;
  if (e.target.value.length === want) checkCardField("cardCvcInput", "placeOrderButton");
  else if (e.target.value.length >= 2) checkCardField("cardCvcInput");
});
CARD_FIELDS.forEach(([id]) => $(id).addEventListener("blur", () => {
  if (cardDigits(id)) checkCardField(id);
}));
/* A short CVC/expiry left sitting is wrong, not "still typing": flag it
   after a brief pause so it is caught before Place Order. Typing again
   clears the timer (and the error) first. */
[["cardExpiryInput", 4], ["cardCvcInput", 3]].forEach(([id, want]) => {
  let timer = null;
  $(id).addEventListener("input", () => {
    clearTimeout(timer);
    const digits = cardDigits(id);
    const need = id === "cardCvcInput" && cardBrand(cardDigits("cardNumberInput"))
      ? cardBrand(cardDigits("cardNumberInput")).cvc : want;
    if (digits && digits.length < need)
      timer = setTimeout(() => { if (cardDigits(id).length < need) checkCardField(id); }, 900);
  });
});
/* Keyboard open: the checkout sticky bar steps aside while typing so it
   never covers the focused field; it returns when typing ends. */
document.addEventListener("focusin", (e) => {
  if (e.target.matches("#checkoutView input, #checkoutView textarea, #checkoutView select"))
    document.body.classList.add("keyboard-open");
});
document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (!document.activeElement?.matches?.("#checkoutView input, #checkoutView textarea, #checkoutView select"))
      document.body.classList.remove("keyboard-open");
  }, 60);
});
$("printReceiptButton").addEventListener("click", () => window.print());


/* ---------- cart persistence / offline / back button ---------- */
function saveCart() {
  try { localStorage.setItem("counterdoor-cart", JSON.stringify(
    { cart: state.cart, fulfilment: state.fulfilment, tipPercent: state.tipPercent })); }
  catch (e) { /* storage optional */ }
}
function restoreCart() {
  try {
    const saved = JSON.parse(localStorage.getItem("counterdoor-cart") || "null");
    if (!saved || !Array.isArray(saved.cart)) return;
    /* Never trust stored prices/names: rebuild from the menu, cap detail. */
    const merged = new Map();
    saved.cart.filter((l) => findItem(l.itemId) && l.qty > 0 && !findItem(l.itemId).soldOut)
      .forEach((l) => {
        const k = l.itemId + "|" + String(l.detail || "").slice(0, 160);
        if (merged.has(k)) merged.get(k).qty += Number(l.qty) || 0;
        else merged.set(k, { ...l });
      });
    state.cart = [...merged.values()]
      .map((l) => { const item = findItem(l.itemId);
        const extra = Math.min(2000, Math.max(0, (Number(l.unitCents) || item.priceCents) - item.priceCents));
        const detail = String(l.detail || "").slice(0, 160);
        return { key: item.id + "|" + detail, itemId: item.id, name: item.name,
          unitCents: item.priceCents + extra,
          qty: Math.min(MAX_QTY, Math.max(1, Math.floor(l.qty) || 1)),
          detail }; });
    if (saved.fulfilment === "delivery" || saved.fulfilment === "pickup") state.fulfilment = saved.fulfilment;
    if (typeof saved.tipPercent === "number" && saved.tipPercent >= 0 && saved.tipPercent <= 100) state.tipPercent = saved.tipPercent;
  } catch (e) { /* fresh cart */ }
}
function updateOnlineBanner() {
  const banner = $("offlineBanner");
  if (banner) banner.hidden = navigator.onLine;
}
window.addEventListener("online", updateOnlineBanner);
window.addEventListener("offline", updateOnlineBanner);
/* Browser Back/Forward: show the view that history entry names.
   After an order is placed, Back skips cart/checkout (that order is
   done) and lands on tracking/menu instead of a stale checkout. */
window.addEventListener("popstate", (e) => {
  const view = (e.state && e.state.view) || "menu";
  const idx = (e.state && e.state.idx) || 0;
  const dir = idx < curHistIdx ? -1 : 1;
  curHistIdx = idx;
  if (state.orderPlaced && (view === "cart" || view === "checkout")) {
    /* Skip the finished order's cart/checkout in whichever direction
       the customer is travelling, so Forward still reaches tracking
       (audit Dec 17: always-back made Forward dead). */
    if (dir < 0) history.back(); else history.forward();
    return;
  }
  showView(view, { fromHistory: true });
});


function fillRestaurantInfo() {
  /* Header stays clean: delivery fee + minimum appear only in
     cart/checkout, where the customer needs them before paying. */
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set("infoAddress", RESTAURANT.address);
  set("infoHours", `Open today ${RESTAURANT.hours.today}`);
  set("infoArea", `Delivery: ${RESTAURANT.deliveryZone.label}. Area is checked before payment.`);
  const call = $("callRestaurantLink");
  if (call) { call.href = RESTAURANT.phoneHref; call.setAttribute("aria-label", `Call ${RESTAURANT.name} at ${RESTAURANT.phoneDisplay}`); }
  const callText = $("callRestaurantText");
  if (callText) callText.textContent = `Call ${RESTAURANT.phoneDisplay}`;
  const dir = $("directionsLink");
  if (dir) dir.href = "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(RESTAURANT.name + " " + RESTAURANT.address);
  refreshOpenState();
}

/* ---------- init ---------- */
function init() {
  $("restaurantName").textContent = RESTAURANT.name;
  $("restaurantTitle").textContent = RESTAURANT.name;
  $("restaurantMeta").textContent = `${RESTAURANT.cuisine} · ${RESTAURANT.city}`;
  fillRestaurantInfo();
  restoreCart();
  loadCodeGuard();
  if (Date.now() < codeLockUntil) showLockoutCountdown();
  renderCategories();
  renderMenu();
  renderCart();
  renderOrderAgain();
  try {
    const d = JSON.parse(localStorage.getItem("counterdoor-details") || "null");
    if (d && (d.name || d.phone)) { $("savedDetailsNote").hidden = false; $("nameInput").value = d.name || ""; $("phoneInput").value = d.phone || "";
      $("addressInput").value = d.address || ""; $("unitInput").value = d.unit || "";
      $("postalInput").value = d.postal || "";
      /* Same number verified before on this device (proof record,
         audit 3 — a plain storage flag no longer counts). */
      if (readVerifiedProof(phoneDigits())) {
        state.phoneVerified = true; state.verifiedPhoneDigits = phoneDigits();
        setVerifiedUI();
        $("codeStatus").textContent = "Phone verified on this device.";
        $("codeStatus").classList.add("is-success");
      } }
  } catch (e) { /* saved details are optional */ }
  renderTracking(0);
  renderStars(0);
  syncFloatLabels();
  renumberSteps();
  /* Sticky checkout bar hides itself while the real Place Order
     button is on screen — one total, one action at a time. */
  const placeBlock = document.querySelector(".place-order-block");
  if (placeBlock && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      entries.forEach((entry) =>
        $("checkoutStickyBar").classList.toggle("is-yielded", entry.isIntersecting));
    }, { threshold: 0.35 }).observe(placeBlock);
  }
  setFulfilment(state.fulfilment || "delivery");
  refreshOpenState();
  setInterval(refreshOpenState, 60000);
  updateOnlineBanner();
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  history.replaceState({ view: "menu", idx: 0 }, "");
}
init();
/* Offline shell: network-first service worker (sw.js) so a reload with
   no connection still shows the menu; fresh code always wins online. */
if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
  navigator.serviceWorker.register("sw.js").catch(() => {});

/* Image retry (delegated; no inline handlers, CSP-safe). */
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t && t.tagName === "IMG" && !t.dataset.retried && t.src.includes("/images/")) {
    t.dataset.retried = "1";
    t.src = t.src.split("?")[0] + "?retry=1";
  }
}, true);

/* Save checkout details as typed (same on-device store used after
   verification) so a refresh mid-checkout loses nothing. "Not you?"
   clears it. Card fields are never saved. */
(function () {
  let draftTimer = null;
  const saveDraft = () => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        const prev = JSON.parse(localStorage.getItem("counterdoor-details") || "{}");
        localStorage.setItem("counterdoor-details", JSON.stringify({
          name: $("nameInput").value.trim(), phone: $("phoneInput").value.trim(),
          address: $("addressInput").value.trim(), unit: $("unitInput").value.trim(),
          postal: $("postalInput").value.trim(),
        }));
      } catch (e) { /* storage optional */ }
    }, 400);
  };
  ["nameInput", "phoneInput", "addressInput", "unitInput", "postalInput"]
    .forEach((id) => { const el = $(id); if (el) el.addEventListener("input", saveDraft); });
})();

$("backToMenuButton").addEventListener("click", () => { menuScrollY = 0; showView("menu", { top: true }); });


/* Category tab bar is flat until it sticks under the header,
   then a soft shadow separates it from scrolling dishes. */
(function stuckShadow() {
  const nav = $("categoryNav");
  if (!nav) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    nav.classList.toggle("is-stuck",
      nav.getBoundingClientRect().top <= 54.5 && window.scrollY > 8);
  };
  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();

/* Swipe-to-close from the dish sheet head (body scroll untouched). */
(function swipeClose() {
  const wire = (head, axis, close) => {
    if (!head) return;
    let start = null;
    head.addEventListener("touchstart", (e) => {
      if (e.target.closest("button")) return;
      const t = e.changedTouches[0];
      start = axis === "y" ? t.clientY : t.clientX;
    }, { passive: true });
    head.addEventListener("touchend", (e) => {
      if (start === null) return;
      const t = e.changedTouches[0];
      const delta = (axis === "y" ? t.clientY : t.clientX) - start;
      start = null;
      if (delta > 70) close();
    }, { passive: true });
  };
  wire(document.querySelector(".modal-head"), "y", closeItemModal);
  
})();

/* Checkout cards completed one by one (Noor, Dec 17): one card open,
   finished cards collapse to a summary with Edit, payment last.
   No numbered decoration. */
(function checkoutCards(){
  const panels=[...document.querySelectorAll(".checkout-main > fieldset, .payment-panel")]; /* 3 steps: Delivery details, Your details, Review and pay */
  if(!panels.length) return;
  const summaries=[
    ()=> (state.fulfilment==="delivery"?"Delivery":"Pickup")+" · "+(state.when==="scheduled"?"Scheduled":"As soon as possible")+(state.fulfilment==="delivery"&&$("addressInput").value.trim()?" · "+$("addressInput").value.trim():""),
    ()=> [$("nameInput").value.trim(),$("phoneInput").value.trim()].filter(Boolean).join(" · ")||"Name and phone",
    ()=> "Review and pay"
  ];
  panels.forEach((p,i)=>{
    const legend=p.querySelector("legend");
    const sum=document.createElement("span"); sum.className="card-summary"; legend.appendChild(sum);
    const edit=document.createElement("button"); edit.type="button"; edit.className="text-button card-edit"; edit.textContent="Edit";
    edit.addEventListener("click",()=>open(i,true)); legend.appendChild(edit);
    if(i<panels.length-1){
      const row=document.createElement("div"); row.className="card-continue-row";
      const btn=document.createElement("button"); btn.type="button"; btn.className="btn btn-primary card-continue"; btn.dataset.panel=i;
      btn.addEventListener("click",()=>{ if(validatePanel(i)) open(nextVisible(i),true); });
      row.appendChild(btn); p.appendChild(row);
    }
    p._summary=sum; p._summaryFn=summaries[i]||(()=> "");
  });
  function visible(){ return panels.filter(p=>!p.hidden); }
  function nextVisible(i){ const v=visible(); const idx=v.indexOf(panels[i]); return panels.indexOf(v[Math.min(idx+1,v.length-1)]); }
  function open(i,scroll){
    panels.forEach((p,j)=>{
      const isOpen=j===i;
      p.classList.toggle("is-collapsed",!isOpen);
      p.classList.toggle("is-done",j<i);
      if(p._summary) p._summary.textContent=(!isOpen&&j<i)?p._summaryFn():"";
    });
    document.querySelectorAll("#stepsProgress li").forEach((li,j)=>{
      li.classList.toggle("is-current",j===i);
      li.classList.toggle("is-done",j<i);
      const b=li.querySelector("button");
      b.textContent=(j<i?"\u2713 ":"")+["Delivery","Details","Payment"][j];
      b.setAttribute("aria-current",j===i?"step":"false");
    });
    if(scroll) panels[i].scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  }
  function validatePanel(i){
    if(i===0 && state.when==="scheduled"){ const msg=scheduleProblem();
      setFieldError($("scheduleInput"),$("scheduleError"),msg); if(msg) return false; }
    if(i===0 && state.fulfilment==="delivery"){
      let ok=true;
      const ap=addressProblem(); if(ap){ setFieldError($("addressInput"),$("addressError"),ap); ok=false; }
      const postal=$("postalInput").value.trim().toUpperCase(); $("postalInput").value=postal;
      if(!/^[A-Z]\d[A-Z][ -]?\d[A-Z]\d$/.test(postal)){ setFieldError($("postalInput"),$("postalError"),"Add your postal code so we can check the delivery area. Example: B3K 1A1."); ok=false; }
      return ok;
    }
    if(i===1){
      let ok=true;
      if(!$("nameInput").value.trim()){ setFieldError($("nameInput"),$("nameError"),"Add your name so the restaurant knows whose order it is."); ok=false; }
      if(phoneDigits().length!==10){ setFieldError($("phoneInput"),$("phoneError"),"That number does not look right. Example: (902) 555-0100."); ok=false; }
      return ok;
    }
    return true;
  }
  window.__openCheckoutCard=(el)=>{ const i=panels.findIndex(p=>p.contains(el)); if(i>=0) open(i,false); };
  const nextLabel=(i)=> i===0 ? "Confirm phone number" : "Review order";
  window.__refreshContinueLabels=()=>document.querySelectorAll(".card-continue")
    .forEach((b)=>{ b.textContent=nextLabel(Number(b.dataset.panel)); });
  window.__refreshContinueLabels();
  document.querySelectorAll("#stepsProgress li button").forEach((b,j)=>
    b.addEventListener("click",()=>{ if(b.parentElement.classList.contains("is-done")) open(j,true); }));
  open(0,false);
})();
