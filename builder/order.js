// Customer shelf: renders ONLY from the owner config (config.js).
// No menu, price, tax, hours or layout is hard-coded here.
(function () {
  const { money, esc } = CD;
  let cfg = CD.load();
  const app = document.getElementById('app');
  const barHost = document.getElementById('barHost');
  const sheetHost = document.getElementById('sheetHost');

  // ---------- state ----------
  let view = 'menu';               // menu | cart | checkout | tracking
  let fulfil = 'delivery';         // delivery | pickup
  let when = 'asap';               // asap | schedule
  let slot = '';                   // ISO of chosen schedule slot
  let search = '';
  let activeFilter = 'f-all';
  let cart = loadCart();           // [{itemId, choice, qty, note}]
  let checkout = { step: 1, address: '', unit: '', postal: '', notes: '',
    name: '', phone: '', code: '', verified: false, codeSent: false,
    tipPct: 15, payMethod: 'card', card: '', expiry: '', cvc: '' };
  let order = null;
  let menuScroll = 0;

  function loadCart() {
    try { return JSON.parse(localStorage.getItem('cd-cart') || '[]'); } catch (e) { return []; }
  }
  function saveCart() { localStorage.setItem('cd-cart', JSON.stringify(cart)); }
  const items = () => cfg.items.filter(i => i.included);
  const itemById = id => cfg.items.find(i => i.id === id);
  const cartCount = () => cart.reduce((n, l) => n + l.qty, 0);
  const subtotal = () => cart.reduce((n, l) => {
    const it = itemById(l.itemId); return it ? n + it.price * l.qty : n;
  }, 0);

  // ---------- time / hours (restaurant clock = this device for demo) ----------
  function hm(s) { const [h, m] = s.split(':').map(Number); return h * 60 + m; }
  function openState(now) {
    now = now || new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const open = hm(cfg.settings.hours.open), close = hm(cfg.settings.hours.close);
    const isOpen = mins >= open && mins < close;
    const nextOpen = new Date(now);
    if (mins >= close) nextOpen.setDate(nextOpen.getDate() + 1);
    nextOpen.setHours(Math.floor(open / 60), open % 60, 0, 0);
    if (isOpen) nextOpen.setTime(now.getTime());
    return { isOpen, nextOpen, closeMins: close };
  }
  const fmtTime = d => d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const fmtDay = d => {
    const t = new Date(); const tom = new Date(); tom.setDate(tom.getDate() + 1);
    if (d.toDateString() === t.toDateString()) return 'Today';
    if (d.toDateString() === tom.toDateString()) return 'Tomorrow';
    return d.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
  };
  // Only real available slots exist as choices (opening + prep … close).
  function slots() {
    const out = []; const now = new Date();
    const prep = cfg.settings.prepMins + (fulfil === 'delivery' ? 15 : 0);
    for (let day = 0; day <= cfg.settings.scheduleDays; day++) {
      const base = new Date(now); base.setDate(base.getDate() + day);
      const open = new Date(base); open.setHours(...cfg.settings.hours.open.split(':').map(Number), 0, 0);
      const close = new Date(base); close.setHours(...cfg.settings.hours.close.split(':').map(Number), 0, 0);
      let t = new Date(Math.max(open.getTime(), now.getTime()) + prep * 60000);
      t.setMinutes(Math.ceil(t.getMinutes() / 15) * 15, 0, 0);
      for (; t <= close; t = new Date(t.getTime() + 15 * 60000)) out.push(new Date(t));
    }
    return out;
  }

  // ---------- delivery ----------
  function deliveryQuote(postal) {
    const d = cfg.settings.delivery;
    const prefix = (postal || '').replace(/\s/g, '').slice(0, 3).toUpperCase();
    if (!/^[A-Z]\d[A-Z]$/.test(prefix)) return { ok: false, reason: 'Enter a valid postal code.' };
    if (!d.areas.map(a => a.toUpperCase()).includes(prefix))
      return { ok: false, reason: 'Sorry — we do not deliver to ' + prefix + ' yet. Pickup is available.' };
    // Demo distance estimate per area; real product uses the address pin.
    const idx = d.areas.map(a => a.toUpperCase()).indexOf(prefix);
    const km = Math.round((2 + idx * 0.9) * 10) / 10;
    if (km > d.maxKm) return { ok: false, reason: 'That address is outside our delivery area.' };
    const fee = Math.round((d.baseFee + Math.max(0, km - d.baseKm) * d.perKm) * 100) / 100;
    return { ok: true, km, fee };
  }

  // ---------- small render helpers ----------
  function toast(msg) {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  function qtyOf(itemId, choice) {
    const l = cart.find(l => l.itemId === itemId && (l.choice || '') === (choice || ''));
    return l ? l.qty : 0;
  }
  function addToCart(itemId, choice) {
    const it = itemById(itemId); if (!it || !it.inStock) return;
    const key = choice || (it.options ? it.options.choices[Math.min(1, it.options.choices.length - 1)] : '');
    const line = cart.find(l => l.itemId === itemId && (l.choice || '') === key);
    if (line) line.qty = Math.min(20, line.qty + 1);
    else cart.push({ itemId, choice: key, qty: 1, note: '' });
    saveCart(); render(false);
  }
  function setQty(itemId, choice, qty) {
    const line = cart.find(l => l.itemId === itemId && (l.choice || '') === (choice || ''));
    if (!line) return;
    line.qty = qty;
    if (qty <= 0) cart = cart.filter(l => l !== line);
    saveCart(); render(false);
  }
  function addControl(it, overlap) {
    if (!it.inStock) return '<button class="add-btn' + (overlap ? ' add-overlap' : '') + '" disabled>Sold out</button>';
    const defChoice = it.options ? it.options.choices[Math.min(1, it.options.choices.length - 1)] : '';
    const q = qtyOf(it.id, defChoice);
    if (q > 0) return '<span class="stepper' + (overlap ? ' stepper-overlap' : '') + '">' +
      '<button type="button" data-dec="' + it.id + '" data-choice="' + esc(defChoice) + '" aria-label="Remove one">−</button>' +
      '<span class="qty">' + q + '</span>' +
      '<button type="button" data-inc="' + it.id + '" data-choice="' + esc(defChoice) + '" aria-label="Add one">+</button></span>';
    return '<button type="button" class="add-btn' + (overlap ? ' add-overlap' : '') + '" data-add="' + it.id + '">Add · ' + money(it.price) + '</button>';
  }
  const photo = (it, big) => 'images/' + it.photo + (big ? '' : '-320') + '.jpg';

  function dishCard(it) {
    return '<article class="dish-card' + (it.inStock ? '' : ' sold-out') + '">' +
      '<div class="photo-wrap"><img src="' + photo(it, true) + '" alt="' + esc(it.name) + '" loading="lazy">' +
      addControl(it, true) + '</div>' +
      '<div class="card-body" style="padding-top:32px"><div class="dish-name">' + esc(it.name) + '</div>' +
      '<div class="dish-desc">' + esc(it.desc) + '</div>' +
      '<div class="price-row"><span class="price">' + money(it.price) + '</span>' +
      '<button type="button" class="btn-quiet btn" data-detail="' + it.id + '" style="min-height:44px">Details</button></div></div></article>';
  }
  function dishRow(it) {
    return '<article class="dish-list-row' + (it.inStock ? '' : ' sold-out') + '">' +
      '<div class="grow"><div class="dish-name">' + esc(it.name) + '</div>' +
      '<div class="dish-desc">' + esc(it.desc) + '</div>' +
      '<div class="price-row"><span class="price">' + money(it.price) + '</span>' +
      '<button type="button" class="btn-quiet btn" data-detail="' + it.id + '" style="min-height:44px">Details</button></div></div>' +
      '<div class="thumb"><img src="' + photo(it) + '" alt="' + esc(it.name) + '" loading="lazy">' +
      addControl(it, true) + '</div></article>';
  }
  function slideCard(it) {
    return '<article class="slide-card' + (it.inStock ? '' : ' sold-out') + '">' +
      '<div class="photo-wrap"><img src="' + photo(it) + '" alt="' + esc(it.name) + '" loading="lazy">' +
      addControl(it, true) + '</div>' +
      '<div class="card-body" style="padding-top:32px"><div class="dish-name">' + esc(it.name) + '</div>' +
      '<div class="price-row"><span class="price">' + money(it.price) + '</span></div></div></article>';
  }
  function dealCard(it) {
    return '<article class="deal-card' + (it.inStock ? '' : ' sold-out') + '">' +
      '<div class="deal-photo"><img src="' + photo(it, true) + '" alt="' + esc(it.name) + '" loading="lazy">' +
      addControl(it, true) + '</div>' +
      '<div class="card-body" style="padding-top:32px">' +
      (it.dealOffer ? '<div class="offer">' + esc(it.dealOffer) + '</div>' : '') +
      '<div class="dish-name" style="font-size:19px">' + esc(it.name) + '</div>' +
      '<div class="price-row"><span class="price" style="font-size:18.5px">' + money(it.price) + '</span>' +
      '<button type="button" class="btn-quiet btn" data-detail="' + it.id + '" style="min-height:44px">What’s inside</button></div></div></article>';
  }

  // ---------- blocks (the shelf) ----------
  function blockHtml(b) {
    if (!b.enabled) return '';
    const st = openState();
    if (b.type === 'header') {
      return (b.hero === false ? '' : '<div class="hero"><img src="images/' + esc(cfg.restaurant.logoPhoto) + '.jpg" alt="' + esc(cfg.restaurant.name) + '"></div>') +
        '<section class="identity"><h1>' + esc(cfg.restaurant.name) + '</h1>' +
        '<div class="muted">' + esc(cfg.restaurant.tagline) + '</div>' +
        '<div class="status-line"><span class="dot' + (st.isOpen ? '' : ' closed') + '"></span>' +
        (st.isOpen
          ? 'Open now · until ' + fmtTime(new Date(new Date().setHours(...cfg.settings.hours.close.split(':').map(Number), 0, 0)))
          : 'Closed now · Opens ' + fmtDay(st.nextOpen).toLowerCase() + ' ' + fmtTime(st.nextOpen)) +
        ' · ' + cfg.settings.prepMins + ' min prep</div></section>';
    }
    if (b.type === 'fulfilment') {
      return '<div class="fulfil" role="group" aria-label="Delivery or pickup">' +
        '<button type="button" data-fulfil="delivery" aria-pressed="' + (fulfil === 'delivery') + '">Delivery</button>' +
        '<button type="button" data-fulfil="pickup" aria-pressed="' + (fulfil === 'pickup') + '">Pickup</button></div>';
    }
    if (b.type === 'search') {
      return '<div class="search-box"><input id="searchInput" type="search" placeholder="Search the menu" value="' + esc(search) + '" aria-label="Search the menu">' +
        (search ? '<button type="button" class="search-clear" id="searchClear" aria-label="Clear search">✕</button>' : '') + '</div>';
    }
    if (b.type === 'deals') {
      const deals = items().filter(i => i.dealOffer && matches(i));
      if (!deals.length) return '';
      return '<section class="menu-section"><h2>' + esc(b.title || 'Deals') + '</h2>' +
        '<div class="rail">' + deals.map(dealCard).join('') + '</div></section>';
    }
    if (b.type === 'category') {
      const cat = cfg.categories.find(c => c.id === b.catId);
      if (!cat) return '';
      const list = items().filter(i => i.catId === cat.id && matches(i));
      if (!list.length) return '';
      let inner;
      if (b.style === 'slide') inner = '<div class="rail">' + list.map(slideCard).join('') + '</div>';
      else if (b.style === 'list') inner = list.map(dishRow).join('');
      else inner = list.map(dishCard).join('');
      return '<section class="menu-section"><h2>' + esc(cat.name) + '</h2>' + inner + '</section>';
    }
    return '';
  }
  function matches(it) {
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!(it.name + ' ' + it.desc + ' ' + (it.tags || []).join(' ')).toLowerCase().includes(q)) return false;
    }
    const f = (cfg.shelf.filters || []).find(x => x.id === activeFilter);
    if (!f || f.kind === 'all') return true;
    if (f.kind === 'deals') return !!it.dealOffer;
    if (f.kind === 'group') return it.catId === f.value;
    if (f.kind === 'tag') return (it.tags || []).map(t => t.toLowerCase()).includes(String(f.value).toLowerCase());
    return true;
  }
  function filterTabsHtml() {
    if (!cfg.shelf.filtersEnabled || !(cfg.shelf.filters || []).length) return '';
    return '<nav class="filter-tabs" aria-label="Menu filters">' + cfg.shelf.filters.map(f =>
      '<button type="button" class="chip" data-filter="' + f.id + '" aria-pressed="' + (activeFilter === f.id) + '">' + esc(f.name) + '</button>').join('') + '</nav>';
  }

  // ---------- views ----------
  function renderMenu() {
    const blocks = cfg.shelf.blocks;
    const top = blocks.filter(b => !(b.type === 'fulfilment' && b.placement === 'bottom'));
    const bottom = blocks.filter(b => b.type === 'fulfilment' && b.placement === 'bottom');
    let html = '';
    let tabsDone = false;
    top.forEach(b => { html += blockHtml(b);
      if (!tabsDone && b.type === 'search' && b.enabled) { html += filterTabsHtml(); tabsDone = true; } });
    if (!tabsDone) html = filterTabsHtml() + html;
    if (search && !items().some(matches))
      html += '<div class="empty"><h3>Nothing matches “' + esc(search) + '”</h3><p>Try a dish name like “biryani”.</p></div>';
    html += bottom.map(blockHtml).join('');
    html += '<div class="footer">' + esc(cfg.restaurant.name) + ' · Order direct, same prices as in store.<br>' +
      'Preview — menu and layout come from the owner setup. Test mode, no real orders.</div>';
    app.innerHTML = html;
    renderBar();
    const si = document.getElementById('searchInput');
    if (si) si.addEventListener('input', () => {
      search = si.value; const pos = si.selectionStart;
      renderMenu();
      const n = document.getElementById('searchInput');
      if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    });
    const sc = document.getElementById('searchClear');
    if (sc) sc.addEventListener('click', () => { search = ''; renderMenu(); });
  }
  function renderBar() {
    const n = cartCount();
    const cc = document.getElementById('cartCount');
    cc.hidden = n === 0; cc.textContent = n;
    if (view === 'menu' && n > 0) {
      barHost.innerHTML = '<div class="bottom-bar"><div class="bottom-bar-in">' +
        '<div class="total"><span class="tiny">Items subtotal</span><b>' + money(subtotal()) + '</b></div>' +
        '<button type="button" class="btn btn-primary" id="viewCartBtn" style="flex:1">View cart · ' + n + ' item' + (n > 1 ? 's' : '') + '</button>' +
        '</div></div>';
      document.getElementById('viewCartBtn').addEventListener('click', () => go('cart'));
    } else if (view !== 'menu') {
      barHost.innerHTML = ''; // cart/checkout render their own bars
    } else barHost.innerHTML = '';
  }
  function go(v) {
    if (view === 'menu') menuScroll = window.scrollY;
    view = v; render(true);
    window.scrollTo(0, v === 'menu' ? menuScroll : 0);
  }
  function pageHead(title, backLabel, backView) {
    return '<div class="page-head"><button type="button" class="back-btn" data-go="' + backView + '">‹ ' + backLabel + '</button><h1>' + title + '</h1></div>';
  }
  function renderCart() {
    let html = '<div class="page">' + pageHead('Your cart', 'Menu', 'menu');
    if (!cart.length) {
      html += '<div class="empty"><h3>Your cart is empty</h3><p>Add something tasty from the menu.</p>' +
        '<button type="button" class="btn btn-primary" data-go="menu">Back to menu</button></div></div>';
      app.innerHTML = html; barHost.innerHTML = ''; return;
    }
    html += cart.map(l => {
      const it = itemById(l.itemId); if (!it) return '';
      return '<div class="cart-line"><img src="' + photo(it) + '" alt="">' +
        '<div class="grow"><div class="dish-name">' + esc(it.name) + '</div>' +
        (l.choice ? '<div class="small muted">' + esc(l.choice) + '</div>' : '') +
        '<div class="price-row"><span class="price">' + money(it.price * l.qty) + '</span>' +
        '<span class="stepper"><button type="button" data-dec="' + it.id + '" data-choice="' + esc(l.choice || '') + '" aria-label="Remove one">−</button>' +
        '<span class="qty">' + l.qty + '</span>' +
        '<button type="button" data-inc="' + it.id + '" data-choice="' + esc(l.choice || '') + '" aria-label="Add one">+</button></span></div></div></div>';
    }).join('');
    const min = cfg.settings.minOrder, sub = subtotal();
    html += '<div class="money-rows"><div class="r"><span>Items subtotal</span><span>' + money(sub) + '</span></div>' +
      '<div class="r muted small"><span>' + esc(cfg.settings.taxLabel) + ' and delivery are calculated at checkout, after your address.</span></div></div>';
    if (sub < min) html += '<div class="notice notice-warn" style="margin-top:14px">Minimum order is ' + money(min) +
      ' — add ' + money(min - sub) + ' more to check out.</div>';
    html += '</div>';
    app.innerHTML = html;
    barHost.innerHTML = '<div class="bottom-bar"><div class="bottom-bar-in">' +
      '<div class="total"><span class="tiny">Items subtotal</span><b>' + money(sub) + '</b></div>' +
      '<button type="button" class="btn btn-primary" id="toCheckout" style="flex:1" ' + (sub < min ? 'disabled' : '') + '>Checkout</button></div></div>';
    const tc = document.getElementById('toCheckout');
    if (tc) tc.addEventListener('click', () => { checkout.step = 1; go('checkout'); });
  }

  // ---------- checkout: small cards, completed one by one ----------
  function totals() {
    const sub = subtotal();
    const quote = fulfil === 'delivery' ? deliveryQuote(checkout.postal) : { ok: true, fee: 0 };
    const fee = quote.ok ? quote.fee : 0;
    const tip = fulfil === 'delivery' ? Math.round(sub * checkout.tipPct) / 100 : 0;
    const tax = Math.round((sub + fee) * cfg.settings.taxRate) / 100;
    return { sub, fee, tip, tax, quote, grand: sub + fee + tip + tax };
  }
  function cardShell(n, title, state, summary, body) {
    // state: done | active | locked
    const mark = state === 'done' ? '<span class="done-mark">✓</span>'
      : '<span class="step-mark">' + n + '</span>';
    return '<section class="check-card' + (state === 'locked' ? ' locked' : '') + '">' +
      '<div class="head">' + mark + '<h3>' + title + '</h3>' +
      (state === 'done' ? '<button type="button" class="btn btn-quiet" data-edit-step="' + n + '" style="min-height:44px">Edit</button>' : '') +
      '</div>' +
      (state !== 'active' && summary ? '<div class="summary">' + summary + '</div>' : '') +
      (state === 'active' ? '<div class="body">' + body + '</div>' : '') + '</section>';
  }
  function renderCheckout() {
    const st = openState();
    if (!st.isOpen && when === 'asap') when = 'schedule';
    const list = slots();
    if (when === 'schedule' && (!slot || !list.some(d => d.toISOString() === slot)))
      slot = list.length ? list[0].toISOString() : '';
    const t = totals();
    const step = checkout.step;
    let html = '<div class="page">' + pageHead('Checkout', 'Cart', 'cart');

    // Card 1 — fulfilment & when
    const whenSummary = (fulfil === 'delivery' ? 'Delivery' : 'Pickup') + ' · ' +
      (when === 'asap' ? 'As soon as possible' : fmtDay(new Date(slot)) + ' ' + fmtTime(new Date(slot)));
    let b1 = '<div class="fulfil" style="margin-top:0">' +
      '<button type="button" data-fulfil="delivery" aria-pressed="' + (fulfil === 'delivery') + '">Delivery</button>' +
      '<button type="button" data-fulfil="pickup" aria-pressed="' + (fulfil === 'pickup') + '">Pickup</button></div>' +
      '<div style="height:12px"></div><div class="fulfil" style="margin-top:0">' +
      '<button type="button" data-when="asap" aria-pressed="' + (when === 'asap') + '"' + (st.isOpen ? '' : ' disabled') + '>As soon as possible</button>' +
      '<button type="button" data-when="schedule" aria-pressed="' + (when === 'schedule') + '">Schedule</button></div>';
    if (!st.isOpen) b1 += '<p class="small muted" style="margin:8px 0 0">Closed now — earliest is ' +
      (list.length ? fmtDay(list[0]).toLowerCase() + ' ' + fmtTime(list[0]) : 'next opening') + '. Scheduled orders are paid now.</p>';
    if (when === 'schedule') {
      const days = {};
      list.forEach(d => { const k = fmtDay(d); (days[k] = days[k] || []).push(d); });
      b1 += Object.keys(days).slice(0, 3).map(k =>
        '<p class="small" style="font-weight:650;margin:16px 0 8px">' + k + '</p><div class="slot-grid">' +
        days[k].filter((_, i) => i % 2 === 0).map(d =>
          '<button type="button" class="chip" data-slot="' + d.toISOString() + '" aria-pressed="' + (slot === d.toISOString()) + '">' + fmtTime(d) + '</button>').join('') +
        '</div>').join('');
    }
    b1 += '<div style="height:16px"></div><button type="button" class="btn btn-primary btn-block" data-next="2">Continue</button>';
    html += cardShell(1, 'Delivery or pickup, and when', step === 1 ? 'active' : 'done', esc(whenSummary), b1);

    // Card 2 — address (delivery) or pickup note
    let b2 = '', s2 = '';
    if (fulfil === 'delivery') {
      s2 = esc([checkout.address, checkout.postal].filter(Boolean).join(', '));
      b2 = '<div class="field"><label for="fAddr">Street address</label>' +
        '<input class="input" id="fAddr" autocomplete="street-address" placeholder="123 Robie Street" value="' + esc(checkout.address) + '">' +
        '<div class="err" id="eAddr">Enter your street address.</div></div>' +
        '<div class="row2"><div class="field"><label for="fUnit">Unit / buzzer (optional)</label>' +
        '<input class="input" id="fUnit" value="' + esc(checkout.unit) + '"></div>' +
        '<div class="field"><label for="fPostal">Postal code</label>' +
        '<input class="input" id="fPostal" autocomplete="postal-code" placeholder="B3K 1A1" value="' + esc(checkout.postal) + '">' +
        '<div class="err" id="ePostal"></div></div></div>' +
        '<div class="field"><label for="fNotes">Delivery notes (optional)</label>' +
        '<input class="input" id="fNotes" placeholder="Leave at the door" value="' + esc(checkout.notes) + '"></div>' +
        '<div id="feeLine">' + feeLineHtml(t) + '</div>' +
        '<button type="button" class="btn btn-primary btn-block" data-next="3">Continue</button>';
    } else {
      s2 = 'Pickup from ' + esc(cfg.restaurant.name);
      b2 = '<p class="muted" style="margin-top:0">Pick up from ' + esc(cfg.restaurant.name) + '. We will text you when it is ready.</p>' +
        '<button type="button" class="btn btn-primary btn-block" data-next="3">Continue</button>';
    }
    html += cardShell(2, fulfil === 'delivery' ? 'Where should we deliver?' : 'Pickup',
      step === 2 ? 'active' : step > 2 ? 'done' : 'locked', s2, b2);

    // Card 3 — name & phone verification (auto-verify)
    const s3 = esc(checkout.name) + (checkout.verified ? ' · phone verified ✓' : '');
    let b3 = '<div class="field"><label for="fName">Your name</label>' +
      '<input class="input" id="fName" autocomplete="name" placeholder="Your name" value="' + esc(checkout.name) + '">' +
      '<div class="err" id="eName">Enter your name.</div></div>' +
      '<div class="field"><label for="fPhone">Mobile number</label>' +
      '<input class="input" id="fPhone" type="tel" autocomplete="tel" inputmode="tel" placeholder="(902) 555-0100" value="' + esc(checkout.phone) + '">' +
      '<div class="err" id="ePhone">Enter a valid mobile number.</div></div>';
    if (!checkout.codeSent && !checkout.verified)
      b3 += '<button type="button" class="btn btn-block" id="sendCode">Text me a code</button>' +
        '<p class="tiny" style="margin:10px 0 0">Preview test mode: the code is 123456. Real texts connect later.</p>';
    if (checkout.codeSent && !checkout.verified)
      b3 += '<div class="field"><label for="fCode">6-digit code</label>' +
        '<input class="input" id="fCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" value="' + esc(checkout.code) + '">' +
        '<div class="err" id="eCode">That code is not right — check and try again.</div></div>' +
        '<p class="tiny" style="margin:0">Correct code verifies by itself. Test code: 123456.</p>';
    if (checkout.verified)
      b3 += '<div class="notice notice-info">Phone verified ✓</div>' +
        '<button type="button" class="btn btn-primary btn-block" data-next="4">Continue to payment</button>';
    html += cardShell(3, 'Your name and phone', step === 3 ? 'active' : step > 3 ? 'done' : 'locked', s3, b3);

    // Card 4 — summary + tax (at the end) + payment last
    let b4 = '<div class="money-rows" style="margin-top:0">' +
      '<div class="r"><span>Items subtotal</span><span>' + money(t.sub) + '</span></div>';
    if (fulfil === 'delivery') b4 += '<div class="r"><span>Delivery fee' + (t.quote.ok ? ' (' + t.quote.km + ' km)' : '') + '</span><span>' + (t.quote.ok ? money(t.fee) : '—') + '</span></div>';
    if (fulfil === 'delivery') {
      b4 += '<div class="r"><span>Driver tip</span><span>' + money(t.tip) + '</span></div>' +
        '<div class="slot-grid" style="margin:4px 0 8px">' + [0, 10, 15, 20].map(p =>
          '<button type="button" class="chip" data-tip="' + p + '" aria-pressed="' + (checkout.tipPct === p) + '">' + (p === 0 ? 'No tip' : p + '%') + '</button>').join('') + '</div>';
    }
    b4 += '<div class="r"><span>' + esc(cfg.settings.taxLabel) + ' (' + cfg.settings.taxRate + '%)</span><span>' + money(t.tax) + '</span></div>' +
      '<div class="r grand"><span>Total</span><span>' + money(t.grand) + '</span></div></div>' +
      '<div style="height:14px"></div>' +
      '<div class="row2"><button type="button" class="btn" data-wallet="Apple Pay">Apple Pay</button>' +
      '<button type="button" class="btn" data-wallet="Google Pay">Google Pay</button></div>' +
      '<p class="tiny" style="text-align:center;margin:12px 0">or pay by card — test mode, no real charge</p>' +
      '<div class="field"><label for="fCard">Card number</label>' +
      '<input class="input" id="fCard" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" value="' + esc(checkout.card) + '">' +
      '<div class="err" id="eCard">That card number does not look right.</div></div>' +
      '<div class="row2"><div class="field"><label for="fExp">Expiry</label>' +
      '<input class="input" id="fExp" inputmode="numeric" autocomplete="off" placeholder="MM / YY" value="' + esc(checkout.expiry) + '">' +
      '<div class="err" id="eExp">Expiry must be in the future.</div></div>' +
      '<div class="field"><label for="fCvc">CVC</label>' +
      '<input class="input" id="fCvc" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="123" value="' + esc(checkout.cvc) + '">' +
      '<div class="err" id="eCvc">CVC is the 3 digits on the back.</div></div></div>' +
      '<button type="button" class="btn btn-primary btn-block" id="placeOrder" style="min-height:56px;font-size:17px">Place test order · ' + money(t.grand) + '</button>' +
      '<p class="tiny" style="text-align:center;margin:10px 0 0">Test mode — no payment is taken. Card details never touch our servers in the real product (Stripe).</p>';
    html += cardShell(4, 'Summary and payment', step === 4 ? 'active' : 'locked', '', b4);
    html += '</div>';
    app.innerHTML = html;
    barHost.innerHTML = step < 4
      ? '<div class="bottom-bar"><div class="bottom-bar-in"><div class="total">' +
        '<span class="tiny">Items subtotal · tax at the end</span><b>' + money(t.sub) + '</b></div></div></div>'
      : '';
    wireCheckout();
  }
  function feeLineHtml(t) {
    if (!checkout.postal) return '<p class="small muted">Delivery fee is by distance — enter your postal code to see it before you pay.</p>';
    if (!t.quote.ok) return '<div class="notice notice-error">' + esc(t.quote.reason) + '</div>';
    return '<div class="notice notice-info">About ' + t.quote.km + ' km away — delivery fee ' + money(t.fee) + ', shown in your total before you pay.</div>';
  }
  function fieldErr(id, show) {
    const e = document.getElementById(id); if (e) e.classList.toggle('show', !!show);
    const input = e && e.parentElement.querySelector('.input');
    if (input) input.classList.toggle('bad', !!show);
    return !show;
  }
  function luhn(num) {
    let s = 0, alt = false;
    for (let i = num.length - 1; i >= 0; i--) {
      let d = +num[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt;
    }
    return num.length >= 15 && s % 10 === 0;
  }
  function wireCheckout() {
    const bind = (id, key, after) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('input', () => { checkout[key] = el.value; if (after) after(el); });
    };
    bind('fAddr', 'address'); bind('fUnit', 'unit'); bind('fNotes', 'notes');
    bind('fName', 'name');
    bind('fPhone', 'phone', () => { if (checkout.verified) { checkout.verified = false; checkout.codeSent = false; } });
    const postal = document.getElementById('fPostal');
    if (postal) postal.addEventListener('input', () => {
      let v = postal.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (v.length > 3) v = v.slice(0, 3) + ' ' + v.slice(3);
      postal.value = v; checkout.postal = v;
      const fl = document.getElementById('feeLine');
      if (fl) fl.innerHTML = feeLineHtml(totals());
    });
    const send = document.getElementById('sendCode');
    if (send) send.addEventListener('click', () => {
      const okName = fieldErr('eName', !checkout.name.trim());
      const digits = checkout.phone.replace(/\D/g, '');
      const okPhone = fieldErr('ePhone', digits.length < 10);
      if (!okName || !okPhone) return;
      checkout.codeSent = true; render(false);
      const c = document.getElementById('fCode'); if (c) c.focus();
      toast('Code sent (test code 123456)');
    });
    const code = document.getElementById('fCode');
    if (code) code.addEventListener('input', () => {
      checkout.code = code.value.replace(/\D/g, '').slice(0, 6); code.value = checkout.code;
      if (checkout.code.length === 6) {
        if (checkout.code === '123456') {           // auto-verify, no button
          checkout.verified = true; checkout.codeSent = false; render(false);
          toast('Phone verified ✓');
        } else fieldErr('eCode', true);
      } else fieldErr('eCode', false);
    });
    bind('fCard', 'card', el => {
      const d = el.value.replace(/\D/g, '').slice(0, 16);
      el.value = d.replace(/(\d{4})(?=\d)/g, '$1 '); checkout.card = el.value;
      if (d.length >= 15) fieldErr('eCard', !luhn(d)); else fieldErr('eCard', false);
    });
    bind('fExp', 'expiry', el => {
      let d = el.value.replace(/\D/g, '').slice(0, 4);
      if (d.length > 2) d = d.slice(0, 2) + ' / ' + d.slice(2);
      el.value = d; checkout.expiry = d;
      if (d.replace(/\D/g, '').length === 4) fieldErr('eExp', !expiryOk(d));
    });
    bind('fCvc', 'cvc', el => {
      el.value = el.value.replace(/\D/g, '').slice(0, 4); checkout.cvc = el.value;
      if (el.value.length >= 3) fieldErr('eCvc', false);
    });
    document.querySelectorAll('[data-wallet]').forEach(b =>
      b.addEventListener('click', () => placeOrder(b.dataset.wallet)));
    const po = document.getElementById('placeOrder');
    if (po) po.addEventListener('click', () => {
      const d = checkout.card.replace(/\D/g, '');
      let ok = fieldErr('eCard', !luhn(d));
      ok = fieldErr('eExp', !expiryOk(checkout.expiry)) && ok;
      ok = fieldErr('eCvc', checkout.cvc.length < 3) && ok;
      if (!ok) { toast('Check the card details highlighted.'); return; }
      placeOrder('Card');
    });
  }
  function expiryOk(v) {
    const d = (v || '').replace(/\D/g, '');
    if (d.length !== 4) return false;
    const mm = +d.slice(0, 2), yy = 2000 + +d.slice(2);
    if (mm < 1 || mm > 12) return false;
    const now = new Date();
    return yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1);
  }
  function placeOrder(method) {
    const t = totals();
    if (fulfil === 'delivery' && !t.quote.ok) { checkout.step = 2; render(true); toast(t.quote.reason); return; }
    order = { id: 'CD-' + Math.floor(1000 + Math.random() * 9000), method,
      fulfil, when, slot, total: t.grand, name: checkout.name,
      lines: cart.slice(), placedAt: new Date() };
    cart = []; saveCart();
    go('tracking');
  }
  function renderTracking() {
    if (!order) { go('menu'); return; }
    const whenText = order.when === 'asap'
      ? 'Expected in about ' + (cfg.settings.prepMins + (order.fulfil === 'delivery' ? 20 : 0)) + ' minutes'
      : fmtDay(new Date(order.slot)) + ' at ' + fmtTime(new Date(order.slot));
    const steps = order.fulfil === 'delivery'
      ? ['Order placed', 'Restaurant is preparing', 'Driver on the way', 'Delivered']
      : ['Order placed', 'Restaurant is preparing', 'Ready for pickup'];
    app.innerHTML = '<div class="page">' + pageHead('Order ' + order.id, 'Menu', 'menu') +
      '<div class="notice notice-info"><b>Test order placed — no payment taken.</b><br>' +
      esc(order.fulfil === 'delivery' ? 'Delivery' : 'Pickup') + ' · ' + esc(whenText) + ' · Total ' + money(order.total) + ' (' + esc(order.method) + ')</div>' +
      '<div class="card">' + steps.map((s, i) =>
        '<div class="track-step' + (i === 0 ? ' done' : '') + '"><span class="dot2">' + (i === 0 ? '✓' : i + 1) + '</span>' +
        '<div class="grow"><b>' + s + '</b>' + (i === 0 ? '<div class="small muted">We texted your confirmation link.</div>' : '') + '</div></div>').join('') +
      '</div>' +
      '<div class="card" style="margin-top:14px"><h3>How was it?</h3>' +
      '<div class="stars" id="stars">' + [1,2,3,4,5].map(n =>
        '<button type="button" data-star="' + n + '" aria-label="' + n + ' stars">★</button>').join('') + '</div>' +
      '<p class="small muted" id="rateMsg">One tap — it helps the restaurant.</p></div>' +
      '<div style="height:16px"></div><button type="button" class="btn btn-primary btn-block" data-go="menu">Back to menu</button></div>';
    barHost.innerHTML = '';
    document.querySelectorAll('[data-star]').forEach(b => b.addEventListener('click', () => {
      const n = +b.dataset.star;
      document.querySelectorAll('[data-star]').forEach(x => x.classList.toggle('on', +x.dataset.star <= n));
      document.getElementById('rateMsg').textContent = 'Thanks — ' + n + ' star' + (n > 1 ? 's' : '') + ' sent.';
    }));
  }

  // ---------- dish detail sheet ----------
  function openDetail(id) {
    const it = itemById(id); if (!it) return;
    let choice = it.options ? it.options.choices[Math.min(1, it.options.choices.length - 1)] : '';
    const draw = () => {
      sheetHost.innerHTML = '<div class="sheet-back" id="sheetBack"><div class="sheet" role="dialog" aria-label="' + esc(it.name) + '">' +
        '<img class="hero-img" src="' + photo(it, true) + '" alt="">' +
        '<div class="sheet-in"><div class="dish-name" style="font-size:22px">' + esc(it.name) + '</div>' +
        (it.dealOffer ? '<div class="offer" style="margin-top:4px">' + esc(it.dealOffer) + '</div>' : '') +
        '<p class="muted">' + esc(it.desc) + '</p>' +
        (it.options ? '<h3 style="margin:16px 0 10px">' + esc(it.options.label) + '</h3>' +
          it.options.choices.map(c =>
            '<button type="button" class="choice" data-choice-pick="' + esc(c) + '" aria-pressed="' + (choice === c) + '">' + esc(c) + '</button>').join('') : '') +
        '<div style="height:8px"></div>' +
        (it.inStock
          ? '<button type="button" class="btn btn-primary btn-block" id="sheetAdd" style="min-height:54px">Add to cart · ' + money(it.price) + '</button>'
          : '<button type="button" class="btn btn-block" disabled>Sold out</button>') +
        '<button type="button" class="btn btn-quiet btn-block" id="sheetClose">Close</button>' +
        '</div></div></div>';
      document.getElementById('sheetBack').addEventListener('click', e => {
        if (e.target.id === 'sheetBack') closeSheet();
      });
      document.getElementById('sheetClose').addEventListener('click', closeSheet);
      sheetHost.querySelectorAll('[data-choice-pick]').forEach(b =>
        b.addEventListener('click', () => { choice = b.dataset.choicePick; draw(); }));
      const add = document.getElementById('sheetAdd');
      if (add) add.addEventListener('click', () => { addToCart(it.id, choice); closeSheet(); });
    };
    draw();
  }
  function closeSheet() { sheetHost.innerHTML = ''; }

  // ---------- global click routing ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-add],[data-inc],[data-dec],[data-detail],[data-go],[data-fulfil],[data-when],[data-slot],[data-next],[data-edit-step],[data-tip],[data-filter]');
    if (!t) return;
    if (t.dataset.add) {
      const it = itemById(t.dataset.add);
      // Options that are a real choice (flavour) open the sheet; spice defaults Medium.
      if (it && it.options && /flavour/i.test(it.options.label)) openDetail(it.id);
      else addToCart(t.dataset.add);
    }
    else if (t.dataset.inc) setQty(t.dataset.inc, t.dataset.choice, qtyOf(t.dataset.inc, t.dataset.choice) + 1);
    else if (t.dataset.dec) setQty(t.dataset.dec, t.dataset.choice, qtyOf(t.dataset.dec, t.dataset.choice) - 1);
    else if (t.dataset.detail) openDetail(t.dataset.detail);
    else if (t.dataset.filter) { activeFilter = t.dataset.filter; render(false); }
    else if (t.dataset.go) go(t.dataset.go);
    else if (t.dataset.fulfil) { fulfil = t.dataset.fulfil; render(false); }
    else if (t.dataset.when) { when = t.dataset.when; render(false); }
    else if (t.dataset.slot) { slot = t.dataset.slot; render(false); }
    else if (t.dataset.tip !== undefined && t.dataset.tip !== null && t.hasAttribute('data-tip')) {
      checkout.tipPct = +t.dataset.tip; render(false);
    }
    else if (t.dataset.editStep) { checkout.step = +t.dataset.editStep; render(false); }
    else if (t.dataset.next) {
      const next = +t.dataset.next;
      if (next === 3 && fulfil === 'delivery') {
        let ok = fieldErr('eAddr', !checkout.address.trim());
        const q = deliveryQuote(checkout.postal);
        const ep = document.getElementById('ePostal');
        if (ep) ep.textContent = q.ok ? '' : q.reason;
        ok = fieldErr('ePostal', !q.ok) && ok;
        if (!ok) return;
      }
      checkout.step = next; render(true); window.scrollTo(0, 0);
    }
  });
  document.getElementById('cartBtn').addEventListener('click', () => go('cart'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  function applyBrand() {
    document.title = 'Order · ' + cfg.restaurant.name;
    document.getElementById('brandName').textContent = cfg.restaurant.name;
    CD.applyBrand(cfg); CD.applyFont(cfg);
    const head = document.querySelector('.site-head-in');
    if (head) head.classList.toggle('cart-left', cfg.shelf.cartSide === 'left');
    const mark = document.getElementById('logoMark');
    if (mark && cfg.restaurant.logoImage)
      mark.outerHTML = '<img class="logo-img" id="logoMark" src="' + cfg.restaurant.logoImage + '" alt="">';
  }
  function render(scrollTop) {
    applyBrand();
    if (view === 'menu') renderMenu();
    else if (view === 'cart') renderCart();
    else if (view === 'checkout') renderCheckout();
    else renderTracking();
    renderBarCountOnly();
    if (scrollTop && view !== 'menu') window.scrollTo(0, 0);
  }
  function renderBarCountOnly() {
    const n = cartCount(); const cc = document.getElementById('cartCount');
    cc.hidden = n === 0; cc.textContent = n;
  }
  // Live sync from the setup app (same browser demo).
  window.addEventListener('storage', e => { if (e.key === CD.KEY) { cfg = CD.load(); render(false); } });
  try {
    new BroadcastChannel('counterdoor').addEventListener('message', () => { cfg = CD.load(); render(false); });
  } catch (e) {}
  render(true);
})();
