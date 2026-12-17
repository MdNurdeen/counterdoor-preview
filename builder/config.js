// CounterDoor config = the product data model. The customer page is an
// empty shelf: everything it shows comes from this object, which the owner
// builds in the setup app. Shape mirrors a future Supabase row:
//   restaurants(id, name, config jsonb, updated_at)
// For now it lives in localStorage (same-browser demo sync, labelled).
(function () {
  const KEY = 'counterdoor-config-v1';
  const PHOTOS = ['hero','butter-chicken','biryani','chana','palak','lamb','tikka',
    'garlic-naan','plain-naan','rice','raita','papad','mango-lassi','pop','family','lunch'];
  const item = (id, catId, name, desc, price, photo, extra) =>
    Object.assign({ id, catId, name, desc, price, photo, options: null,
      inStock: true, included: true, dealOffer: '', tags: [] }, extra || {});
  const spice = { label: 'Spice level', choices: ['Mild', 'Medium', 'Hot'] };
  const flavour = { label: 'Flavour', choices: ['Coke', 'Diet Coke', 'Sprite', 'Canada Dry'] };

  const DEFAULT_CONFIG = {
    version: 1,
    sample: true,
    restaurant: { name: 'Punjabi Kitchen', tagline: 'North Indian · Halifax',
      color: '#14532d', logoPhoto: 'hero', logoImage: '', font: 'modern', fontUpload: null },
    settings: {
      taxRate: 15, taxLabel: 'HST', minOrder: 20, prepMins: 25,
      hours: { open: '11:00', close: '22:00' },
      delivery: { baseFee: 5, baseKm: 3, perKm: 1, maxKm: 12,
        areas: ['B3K', 'B3L', 'B3H', 'B3J', 'B3M', 'B3N', 'B3P', 'B3S', 'B4A', 'B4B', 'B2Y'] },
      scheduleDays: 3
    },
    categories: [
      { id: 'mains', name: 'Mains' },
      { id: 'breads', name: 'Breads & Rice' },
      { id: 'drinks', name: 'Drinks' }
    ],
    items: [
      item('butter-chicken','mains','Butter Chicken','Creamy tomato sauce, tandoor chicken, fenugreek.',18.99,'butter-chicken',{options:spice,tags:['non-vegetarian','curry']}),
      item('biryani','mains','Chicken Biryani','Layered basmati, saffron, crispy onions, raita.',17.49,'biryani',{options:spice,tags:['non-vegetarian']}),
      item('chana','mains','Chana Masala','Chickpeas simmered in spiced tomato and ginger.',15.99,'chana',{options:spice,tags:['vegetarian','curry']}),
      item('palak','mains','Palak Paneer','Spinach curry with house paneer and cream.',16.49,'palak',{options:spice,tags:['vegetarian','curry']}),
      item('lamb','mains','Lamb Rogan Josh','Slow-braised lamb, warm spices, fresh coriander.',21.99,'lamb',{options:spice,tags:['non-vegetarian','curry']}),
      item('tikka','mains','Chicken Tikka','Charred marinated chicken, mint chutney.',17.99,'tikka',{options:spice,tags:['non-vegetarian']}),
      item('garlic-naan','breads','Garlic Naan','Tandoor-baked, garlic butter, coriander.',4.49,'garlic-naan',{tags:['vegetarian','bread']}),
      item('plain-naan','breads','Plain Naan','Soft tandoor flatbread.',3.49,'plain-naan',{tags:['vegetarian','bread']}),
      item('rice','breads','Basmati Rice','Steamed long-grain basmati.',4.99,'rice',{tags:['vegetarian']}),
      item('raita','breads','Cucumber Raita','Cool yogurt, cucumber, roasted cumin.',3.99,'raita',{tags:['vegetarian']}),
      item('papad','breads','Papad','Crisp lentil wafers, tamarind dip.',3.49,'papad',{tags:['vegetarian','appetizer']}),
      item('mango-lassi','drinks','Mango Lassi','Mango, yogurt, a touch of cardamom.',5.49,'mango-lassi',{tags:['vegetarian','drink']}),
      item('pop','drinks','Pop Can','Chilled 355 ml can.',1.99,'pop',{options:flavour,tags:['drink']}),
      item('family','mains','Family Dinner for Four','Butter chicken, chana masala, four naan, rice and raita. Serves four.',54.99,'family',{dealOffer:'Family bundle · Serves 4',tags:['non-vegetarian']}),
      item('lunch','mains','Lunch Special','Curry of the day, rice, naan and pop. Weekdays until 3 p.m.',13.99,'lunch',{dealOffer:'Lunch bundle · Until 3 p.m.',tags:['curry']})
    ],
    shelf: { cartSide: 'right', filtersEnabled: true,
      filters: [
        { id: 'f-all', name: 'All', kind: 'all', value: '' },
        { id: 'f-deals', name: 'Deals', kind: 'deals', value: '' },
        { id: 'f-veg', name: 'Vegetarian', kind: 'tag', value: 'vegetarian' },
        { id: 'f-nonveg', name: 'Non-vegetarian', kind: 'tag', value: 'non-vegetarian' },
        { id: 'f-curries', name: 'Curries', kind: 'tag', value: 'curry' },
        { id: 'f-breads', name: 'Breads', kind: 'group', value: 'breads' }
      ],
      blocks: [
      { id: 'b-header', type: 'header', enabled: true, hero: true },
      { id: 'b-fulfil', type: 'fulfilment', enabled: true, placement: 'top' },
      { id: 'b-search', type: 'search', enabled: true },
      { id: 'b-deals', type: 'deals', enabled: true, title: 'Deals' },
      { id: 'b-mains', type: 'category', catId: 'mains', enabled: true, style: 'cards' },
      { id: 'b-breads', type: 'category', catId: 'breads', enabled: true, style: 'list' },
      { id: 'b-drinks', type: 'category', catId: 'drinks', enabled: true, style: 'slide' }
    ] }
  };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const c = JSON.parse(raw);
        if (c && c.version === 1) {
          const d = structuredClone(DEFAULT_CONFIG);
          c.restaurant = Object.assign(d.restaurant, c.restaurant);
          c.settings = Object.assign(d.settings, c.settings);
          c.shelf = Object.assign(d.shelf, c.shelf);
          if (!c.shelf.filters) c.shelf.filters = d.shelf.filters;
          c.items.forEach(i => { if (!i.tags) i.tags = []; });
          return c;
        }
      }
    } catch (e) { /* fall through to sample */ }
    return structuredClone(DEFAULT_CONFIG);
  }
  function save(cfg) {
    cfg.updatedAt = new Date().toISOString();
    localStorage.setItem(KEY, JSON.stringify(cfg));
    // Same-browser sync: other tabs/pages hear this immediately.
    try { new BroadcastChannel('counterdoor').postMessage({ type: 'config' }); } catch (e) {}
  }
  function reset() { localStorage.removeItem(KEY); return load(); }
  const money = n => '$' + Number(n || 0).toFixed(2);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const uid = p => p + '-' + Math.random().toString(36).slice(2, 8);

  // Colour guardrail: whatever brand colour the owner picks, text on it
  // stays readable (white or near-black, whichever contrasts more), and
  // brand-coloured text on light surfaces is darkened until readable.
  function luminance(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 0;
    const n = parseInt(m[1], 16);
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  }
  function shade(hex, amt) { // amt -1..1 (darken/lighten)
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = v => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
    return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)]
      .map(v => v.toString(16).padStart(2, '0')).join('');
  }
  const PALETTES = [
    { name: 'Forest green', color: '#14532d' }, { name: 'Charcoal', color: '#292524' },
    { name: 'Deep red', color: '#991b1b' }, { name: 'Saffron', color: '#b45309' },
    { name: 'Royal blue', color: '#1e40af' }, { name: 'Teal', color: '#0f766e' },
    { name: 'Plum', color: '#6b21a8' }, { name: 'Terracotta', color: '#c2410c' }
  ];
  function applyBrand(cfg) {
    const color = cfg.restaurant.color || '#14532d';
    const lum = luminance(color);
    const root = document.documentElement.style;
    root.setProperty('--brand', color);
    root.setProperty('--brand-ink', lum > 0.35 ? '#1c1917' : '#ffffff');
    // Brand text on light background: darken light colours until readable.
    let text = color, guard = 0;
    while (luminance(text) > 0.18 && guard++ < 8) text = shade(text, -0.18);
    const dark = document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme !== 'light' &&
        window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) { // brand text must lighten on dark surfaces instead
      let t2 = color, g2 = 0;
      while (luminance(t2) < 0.22 && g2++ < 8) t2 = shade(t2, 0.22);
      root.setProperty('--brand-text', t2);
      root.setProperty('--brand-soft', shade(color, -0.55));
    } else {
      root.setProperty('--brand-text', text);
      root.setProperty('--brand-soft', shade(color, 0.88));
    }
  }

  const FONTS = {
    modern: { name: 'Modern (Apple / Uber style)', stack: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif' },
    rounded: { name: 'Rounded friendly', stack: '"SF Pro Rounded","Hiragino Maru Gothic ProN",Quicksand,Comfortaa,-apple-system,sans-serif' },
    clean: { name: 'Clean geometric', stack: 'Avenir,"Avenir Next",Montserrat,"Century Gothic",-apple-system,sans-serif' },
    classic: { name: 'Classic serif headings', stack: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      heading: 'Georgia,"Times New Roman",serif' }
  };
  let loadedUpload = '';
  function applyFont(cfg) {
    const f = FONTS[cfg.restaurant.font] || FONTS.modern;
    const root = document.documentElement.style;
    if (cfg.restaurant.font === 'upload' && cfg.restaurant.fontUpload &&
        cfg.restaurant.fontUpload.data && loadedUpload !== cfg.restaurant.fontUpload.name) {
      loadedUpload = cfg.restaurant.fontUpload.name;
      try {
        const face = new FontFace('OwnerFont', 'url(' + cfg.restaurant.fontUpload.data + ')');
        face.load().then(ff => { document.fonts.add(ff); }).catch(() => {});
      } catch (e) { /* fall back to stack */ }
    }
    root.setProperty('--font', cfg.restaurant.font === 'upload'
      ? '"OwnerFont",' + FONTS.modern.stack : f.stack);
    root.setProperty('--font-heading', f.heading || 'var(--font)');
  }

  window.CD = { KEY, PHOTOS, PALETTES, FONTS, DEFAULT_CONFIG, load, save, reset, money, esc, uid, applyBrand, applyFont };
})();
