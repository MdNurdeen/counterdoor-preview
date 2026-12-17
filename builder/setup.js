// Owner setup / builder. Step 1 menu, step 2 shelf designer (drag & drop),
// step 3 business settings. Every change saves the config; the customer
// page (order.html) is rendered from that config and updates live.
(function () {
  const { money, esc, uid } = CD;
  let cfg = CD.load();
  let step = 'menu';
  let editingId = null;      // item id being edited, or 'new:<catId>'
  const app = document.getElementById('app');
  const saveState = document.getElementById('saveState');
  let previewTimer = null;

  function save(msg) {
    cfg.sample = false;
    CD.save(cfg);
    saveState.textContent = msg || ('Saved on this device · ' +
      new Date().toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) +
      ' — customer page updated.');
    document.getElementById('setupName').textContent = cfg.restaurant.name + ' — setup';
    CD.applyBrand(cfg); CD.applyFont(cfg);
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const f = document.getElementById('previewFrame');
      if (f) f.src = 'order.html?embed=1&t=' + Date.now();
    }, 500);
  }
  const catName = id => (cfg.categories.find(c => c.id === id) || {}).name || '';
  const photoSrc = p => 'images/' + p + '-320.jpg';

  // ---------------- Step 1: menu ----------------
  function itemEditor(it, catId) {
    const isNew = !it;
    it = it || { id: uid('item'), catId, name: '', desc: '', price: 9.99, photo: 'butter-chicken',
      options: null, inStock: true, included: true, dealOffer: '', tags: [] };
    const optType = !it.options ? 'none' : /flavour/i.test(it.options.label) ? 'flavour' : 'spice';
    return '<div class="editor" id="editor">' +
      '<h3 style="margin-bottom:14px">' + (isNew ? 'New item' : 'Edit item') + '</h3>' +
      '<div class="field"><label for="eName">Name</label>' +
      '<input class="input" id="eName" value="' + esc(it.name) + '" placeholder="Butter Chicken">' +
      '<div class="err" id="eNameErr">Give the item a name.</div></div>' +
      '<div class="field"><label for="eDesc">Description</label>' +
      '<textarea class="input" id="eDesc" rows="2" placeholder="What is in it, in one line">' + esc(it.desc) + '</textarea></div>' +
      '<div class="row2"><div class="field"><label for="ePrice">Price ($)</label>' +
      '<input class="input" id="ePrice" type="number" min="0" step="0.01" inputmode="decimal" value="' + it.price + '"></div>' +
      '<div class="field"><label for="eCat">Group</label><select class="input" id="eCat">' +
      cfg.categories.map(c => '<option value="' + c.id + '"' + (c.id === it.catId ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') +
      '</select></div></div>' +
      '<div class="field"><label>Photo</label><div class="photo-grid" id="ePhotos">' +
      CD.PHOTOS.map(p => '<button type="button" data-photo="' + p + '" aria-pressed="' + (it.photo === p) + '" aria-label="Photo ' + p + '">' +
        '<img src="' + photoSrc(p) + '" alt=""></button>').join('') + '</div>' +
      '<label class="btn" style="cursor:pointer">Upload your own photo' +
      '<input type="file" id="eUpload" accept="image/*" hidden></label>' +
      '<p class="tiny" style="margin:8px 0 0">Uploaded photos stay on this device in the preview. In the real product they upload to your restaurant storage.</p></div>' +
      '<div class="row2"><div class="field"><label for="eOptions">Customer choice</label>' +
      '<select class="input" id="eOptions">' +
      '<option value="none"' + (optType === 'none' ? ' selected' : '') + '>None</option>' +
      '<option value="spice"' + (optType === 'spice' ? ' selected' : '') + '>Spice level (Mild / Medium / Hot)</option>' +
      '<option value="flavour"' + (optType === 'flavour' ? ' selected' : '') + '>Flavour (pop choices)</option></select></div>' +
      '<div class="field"><label for="eDeal">Deal label (optional)</label>' +
      '<input class="input" id="eDeal" value="' + esc(it.dealOffer) + '" placeholder="20% off · Buy one get one">' +
      '<p class="tiny" style="margin:6px 0 0">With a deal label, this item also appears in the Deals row.</p></div></div>' +
      '<div class="field"><label for="eTags">Tags (for your filter tabs)</label>' +
      '<input class="input" id="eTags" value="' + esc((it.tags || []).join(', ')) + '" placeholder="vegetarian, curry, appetizer">' +
      '<p class="tiny" style="margin:6px 0 0">Comma separated, your own words. Filter tabs in step 2 can show items by tag — e.g. vegetarian together, non-vegetarian together.</p></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
      '<button type="button" class="btn btn-primary" id="eSave" style="flex:1">Save item</button>' +
      '<button type="button" class="btn" id="eCancel">Cancel</button>' +
      (isNew ? '' : '<button type="button" class="btn btn-danger" id="eDelete">Delete</button>') +
      '</div></div>';
  }
  function wireEditor(it, catId) {
    let photo = it ? it.photo : 'butter-chicken';
    let uploaded = null;
    document.querySelectorAll('#ePhotos [data-photo]').forEach(b =>
      b.addEventListener('click', () => {
        photo = b.dataset.photo; uploaded = null;
        document.querySelectorAll('#ePhotos [data-photo]').forEach(x =>
          x.setAttribute('aria-pressed', x === b));
      }));
    const up = document.getElementById('eUpload');
    up.addEventListener('change', () => {
      const f = up.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { uploaded = r.result; toast('Photo added — save the item to use it.'); };
      r.readAsDataURL(f);
    });
    document.getElementById('eCancel').addEventListener('click', () => { editingId = null; render(); });
    const del = document.getElementById('eDelete');
    if (del) del.addEventListener('click', () => {
      cfg.items = cfg.items.filter(i => i.id !== it.id);
      editingId = null; save('Item deleted.'); render();
    });
    document.getElementById('eSave').addEventListener('click', () => {
      const name = document.getElementById('eName').value.trim();
      if (!name) { document.getElementById('eNameErr').classList.add('show'); return; }
      const opt = document.getElementById('eOptions').value;
      const data = {
        id: it ? it.id : uid('item'),
        catId: document.getElementById('eCat').value,
        name, desc: document.getElementById('eDesc').value.trim(),
        price: Math.max(0, parseFloat(document.getElementById('ePrice').value) || 0),
        photo: uploaded || photo,
        options: opt === 'spice' ? { label: 'Spice level', choices: ['Mild', 'Medium', 'Hot'] }
          : opt === 'flavour' ? { label: 'Flavour', choices: ['Coke', 'Diet Coke', 'Sprite', 'Canada Dry'] } : null,
        dealOffer: document.getElementById('eDeal').value.trim(),
        tags: document.getElementById('eTags').value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
        inStock: it ? it.inStock : true, included: it ? it.included : true
      };
      if (it) Object.assign(it, data); else cfg.items.push(data);
      editingId = null; save('“' + name + '” saved — see it on the customer page.'); render();
    });
  }
  function renderMenu() {
    let html = '<div class="notice notice-info"><b>Step 1 — your menu.</b> Add everything you sell. ' +
      'Switch items off to hide them, mark sold out for today, add a deal label to put an item in Deals. ' +
      'Next step you choose how each section is displayed.</div>';
    cfg.categories.forEach(cat => {
      const list = cfg.items.filter(i => i.catId === cat.id);
      html += '<section class="cat-block"><div class="section-head">' +
        '<input class="input" data-rename-group="' + cat.id + '" value="' + esc(cat.name) + '" aria-label="Group name" style="flex:1;font-weight:700;font-size:19px;min-height:48px">' +
        '<button type="button" class="btn" data-add-item="' + cat.id + '">+ Add item</button>' +
        '<button type="button" class="icon-btn" data-delete-group="' + cat.id + '" aria-label="Delete group ' + esc(cat.name) + '">✕</button></div>' +
        '<p class="tiny" style="margin:-4px 0 10px">Your group, your name. Use ↑ ↓ on items to decide what sits on top.</p>';
      if (editingId === 'new:' + cat.id) html += itemEditor(null, cat.id);
      html += list.map(it => {
        if (editingId === it.id) return itemEditor(it);
        return '<div class="item-row' + (it.included ? '' : ' off') + '">' +
          '<img src="' + (it.photo.startsWith('data:') ? it.photo : photoSrc(it.photo)) + '" alt="">' +
          '<div class="grow"><div class="name">' + esc(it.name) + '</div>' +
          '<div class="small muted">' + money(it.price) +
          (it.dealOffer ? ' · <span class="tag">' + esc(it.dealOffer) + '</span>' : '') +
          (!it.inStock ? ' · <span class="tag grey">Sold out</span>' : '') +
          (!it.included ? ' · <span class="tag grey">Hidden</span>' : '') + '</div></div>' +
          '<div style="display:flex;flex-direction:column;gap:4px">' +
          '<button type="button" class="icon-btn" data-item-move="' + it.id + ':-1" aria-label="Move ' + esc(it.name) + ' up">↑</button>' +
          '<button type="button" class="icon-btn" data-item-move="' + it.id + ':1" aria-label="Move ' + esc(it.name) + ' down">↓</button></div>' +
          '<button type="button" class="btn" data-edit="' + it.id + '">Edit</button></div>' +
          '<div style="display:flex;gap:18px;padding:2px 6px 14px;flex-wrap:wrap">' +
          '<label style="display:flex;gap:8px;align-items:center;font-size:14.5px;font-weight:600">On menu ' +
          '<button type="button" class="switch" role="switch" aria-checked="' + it.included + '" data-toggle-included="' + it.id + '" aria-label="Show ' + esc(it.name) + ' on menu"></button></label>' +
          '<label style="display:flex;gap:8px;align-items:center;font-size:14.5px;font-weight:600">In stock ' +
          '<button type="button" class="switch" role="switch" aria-checked="' + it.inStock + '" data-toggle-stock="' + it.id + '" aria-label="' + esc(it.name) + ' in stock"></button></label></div>';
      }).join('');
      if (!list.length && editingId !== 'new:' + cat.id)
        html += '<p class="muted small">No items yet in ' + esc(cat.name) + '.</p>';
      html += '</section>';
    });
    html += '<div class="card"><h3 style="margin-bottom:12px">Add a group</h3>' +
      '<div style="display:flex;gap:10px"><input class="input" id="newCat" placeholder="e.g. Vegetarian, Appetizers, Pizza, Desserts" style="flex:1">' +
      '<button type="button" class="btn btn-primary" id="addCat">Add</button></div>' +
      '<p class="tiny" style="margin:10px 0 0">Groups are yours to define — vegetarian together, non-vegetarian together, however you sell. New groups appear on the shelf in step 2.</p></div>';
    app.innerHTML = html;
    if (editingId) {
      const it = cfg.items.find(i => i.id === editingId);
      wireEditor(it || null, editingId.startsWith('new:') ? editingId.slice(4) : (it && it.catId));
      const ed = document.getElementById('editor');
      if (ed) ed.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    document.querySelectorAll('[data-rename-group]').forEach(inp =>
      inp.addEventListener('change', () => {
        const cat = cfg.categories.find(c => c.id === inp.dataset.renameGroup);
        if (cat && inp.value.trim()) { cat.name = inp.value.trim(); save('Group renamed.'); render(); }
      }));
    document.getElementById('addCat').addEventListener('click', () => {
      const name = document.getElementById('newCat').value.trim();
      if (!name) { toast('Type a group name first.'); return; }
      const id = uid('cat');
      cfg.categories.push({ id, name });
      cfg.shelf.blocks.push({ id: uid('b'), type: 'category', catId: id, enabled: true, style: 'cards' });
      save('Group “' + name + '” added — design it in step 2.'); render();
    });
  }

  // ---------------- Step 2: shelf designer ----------------
  const BLOCK_LABEL = { header: 'Header (photo, name, open hours)', fulfilment: 'Delivery / Pickup choice',
    search: 'Search bar', deals: 'Deals row' };
  function blockTitle(b) {
    return b.type === 'category' ? catName(b.catId) + ' section' : BLOCK_LABEL[b.type];
  }
  function renderShelf() {
    const colourCard = '<div class="card" style="margin-bottom:16px"><h3 style="margin-bottom:6px">Your colours</h3>' +
      '<p class="small muted" style="margin:0 0 12px">Pick your restaurant colour — buttons, prices highlights and the header mark use it on the customer page. Text contrast adjusts automatically so it always stays readable.</p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
      CD.PALETTES.map(p =>
        '<button type="button" data-palette="' + p.color + '" aria-label="' + p.name + '" title="' + p.name + '" ' +
        'style="width:52px;height:52px;border-radius:14px;background:' + p.color + ';border:3px solid ' +
        (cfg.restaurant.color.toLowerCase() === p.color ? 'var(--ink)' : 'transparent') + '"></button>').join('') +
      '<label style="display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12.5px;font-weight:650;color:var(--muted)">Custom' +
      '<input type="color" id="shelfColor" value="' + esc(cfg.restaurant.color) + '" style="width:52px;height:52px;border:1px solid var(--line);border-radius:14px;background:var(--surface);padding:2px"></label>' +
      '</div></div>';
    const brandCard = '<div class="card" style="margin-bottom:16px"><h3 style="margin-bottom:6px">Logo and font</h3>' +
      '<p class="small muted" style="margin:0 0 12px">Upload your logo and pick a font style — the customer page takes them over automatically.</p>' +
      '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:14px">' +
      (cfg.restaurant.logoImage
        ? '<img src="' + cfg.restaurant.logoImage + '" alt="Your logo" style="width:56px;height:56px;border-radius:12px">'
        : '<span class="logo-mark" style="width:56px;height:56px;border-radius:12px"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 17h16M5 17a7 7 0 0 1 14 0M12 10V8M10 8h4"/></svg></span>') +
      '<label class="btn" style="cursor:pointer">Upload logo<input type="file" id="logoUpload" accept="image/*" hidden></label>' +
      (cfg.restaurant.logoImage ? '<button type="button" class="btn btn-danger" id="logoRemove">Remove</button>' : '') +
      '</div>' +
      '<div class="field" style="margin-bottom:8px"><label for="fontPick">Font style</label>' +
      '<select class="input" id="fontPick">' +
      Object.keys(CD.FONTS).map(k => '<option value="' + k + '"' + (cfg.restaurant.font === k ? ' selected' : '') + '>' + CD.FONTS[k].name + '</option>').join('') +
      '<option value="upload"' + (cfg.restaurant.font === 'upload' ? ' selected' : '') + '>My uploaded font' +
      (cfg.restaurant.fontUpload ? ' (' + esc(cfg.restaurant.fontUpload.name) + ')' : '') + '</option></select></div>' +
      '<label class="btn" style="cursor:pointer">Upload font file<input type="file" id="fontUpload" accept=".woff,.woff2,.ttf,.otf" hidden></label>' +
      '<p class="tiny" style="margin:8px 0 0">Preview keeps uploads on this device; the real product stores them with your restaurant. Body text stays a readable size whatever font you pick.</p></div>';
    const placementCard = '<div class="card" style="margin-bottom:16px"><h3 style="margin-bottom:6px">Placement</h3>' +
      '<p class="small muted" style="margin:0 0 12px">Where things sit is your choice. Header and hero are blocks below — drag them, or switch them off.</p>' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:15px">Cart button:</b>' +
      [['left','Top left'],['right','Top right']].map(([v,label]) =>
        '<button type="button" class="chip" data-cart-side="' + v + '" aria-pressed="' + ((cfg.shelf.cartSide || 'right') === v) + '">' + label + '</button>').join('') +
      '</div></div>';
    const filterCard = '<div class="card" style="margin-bottom:16px"><div style="display:flex;gap:12px;align-items:center">' +
      '<h3 style="flex:1">Filter tabs</h3>' +
      '<button type="button" class="switch" role="switch" aria-checked="' + !!cfg.shelf.filtersEnabled + '" data-toggle-filters aria-label="Show filter tabs"></button></div>' +
      '<p class="small muted" style="margin:6px 0 12px">Tabs across the top of your menu — you build them and name them whatever you want: Recommended, Deals, Vegetarian, Curries, Breads, Appetizers…</p>' +
      (cfg.shelf.filters || []).map(f =>
        '<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center">' +
        '<input class="input" data-filter-name="' + f.id + '" value="' + esc(f.name) + '" aria-label="Filter name" style="flex:1;min-height:46px">' +
        '<select class="input" data-filter-kind="' + f.id + '" aria-label="Filter shows" style="flex:1;min-height:46px">' +
        [['all','Everything'],['deals','Deals only'],['tag','Tag…'],['group','Group…']].map(([v,label]) =>
          '<option value="' + v + '"' + (f.kind === v ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>' +
        (f.kind === 'tag'
          ? '<input class="input" data-filter-value="' + f.id + '" value="' + esc(f.value) + '" placeholder="vegetarian" aria-label="Tag" style="flex:1;min-height:46px">'
          : f.kind === 'group'
            ? '<select class="input" data-filter-value="' + f.id + '" aria-label="Group" style="flex:1;min-height:46px">' +
              cfg.categories.map(c => '<option value="' + c.id + '"' + (f.value === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>'
            : '') +
        '<button type="button" class="icon-btn" data-delete-filter="' + f.id + '" aria-label="Delete filter ' + esc(f.name) + '">✕</button></div>').join('') +
      '<button type="button" class="btn" id="addFilter">+ Add filter tab</button></div>';
    const left = '<div>' + colourCard + brandCard + placementCard + filterCard + '<div class="notice notice-info"><b>Step 2 — design your shelf.</b> ' +
      'Drag blocks into the order you want (or use ↑ ↓). Turn the header off if your website already has one. ' +
      'Each menu section can show as big-photo cards, a list, or a left-right slide row — like a drinks row. ' +
      'The phone preview updates as you change things.</div>' +
      '<div id="blockList">' + cfg.shelf.blocks.map((b, i) => {
        let extra = '';
        if (b.type === 'category') {
          extra = '<div class="style-picker" role="group" aria-label="Display style">' +
            [['cards', 'Big-photo cards'], ['list', 'List rows'], ['slide', 'Slide row →']].map(([v, label]) =>
              '<button type="button" class="chip" data-style="' + b.id + ':' + v + '" aria-pressed="' + (b.style === v) + '">' + label + '</button>').join('') + '</div>';
        }
        if (b.type === 'header') {
          extra = '<div class="style-picker">' +
            [[true,'Hero photo on top'],[false,'No hero photo']].map(([v,label]) =>
              '<button type="button" class="chip" data-hero="' + v + '" aria-pressed="' + ((b.hero !== false) === v) + '">' + label + '</button>').join('') + '</div>';
        }
        if (b.type === 'fulfilment') {
          extra = '<div class="style-picker">' +
            [['top', 'At the top'], ['bottom', 'At the bottom']].map(([v, label]) =>
              '<button type="button" class="chip" data-placement="' + v + '" aria-pressed="' + ((b.placement || 'top') === v) + '">' + label + '</button>').join('') + '</div>';
        }
        if (b.type === 'deals') {
          extra = '<div style="margin-top:8px"><input class="input" data-deals-title value="' + esc(b.title || 'Deals') +
            '" aria-label="Deals section title" style="min-height:44px"></div>';
        }
        return '<div class="block-row' + (b.enabled ? '' : ' off') + '" data-block="' + b.id + '">' +
          '<button type="button" class="drag-handle" data-drag="' + b.id + '" aria-label="Drag to reorder ' + esc(blockTitle(b)) + '">⠿</button>' +
          '<div class="grow"><b>' + esc(blockTitle(b)) + '</b>' + extra + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:4px">' +
          '<button type="button" class="icon-btn" data-move="' + b.id + ':-1" aria-label="Move up" ' + (i === 0 ? 'disabled' : '') + '>↑</button>' +
          '<button type="button" class="icon-btn" data-move="' + b.id + ':1" aria-label="Move down" ' + (i === cfg.shelf.blocks.length - 1 ? 'disabled' : '') + '>↓</button></div>' +
          '<button type="button" class="switch" role="switch" aria-checked="' + b.enabled + '" data-toggle-block="' + b.id + '" aria-label="Show ' + esc(blockTitle(b)) + '"></button></div>';
      }).join('') + '</div>' +
      '<p class="small muted">Tip: a drinks-focused place often puts Drinks near the top as a slide row. ' +
      'A place with its own website header usually turns our header off.</p></div>';
    const right = '<div class="preview-col"><h3 style="margin-bottom:10px">Customer page preview</h3>' +
      '<div class="phone-frame"><iframe id="previewFrame" title="Customer page preview" src="order.html?embed=1"></iframe></div>' +
      '<p class="tiny" style="margin-top:8px">Live preview of the real customer page. Open it full-screen from the button below.</p></div>';
    app.innerHTML = '<div class="setup-grid">' + left + right + '</div>';
    wireDrag();
    document.querySelectorAll('[data-palette]').forEach(b =>
      b.addEventListener('click', () => {
        cfg.restaurant.color = b.dataset.palette;
        save('Colour saved — watch the preview.'); render();
      }));
    const sc = document.getElementById('shelfColor');
    if (sc) sc.addEventListener('input', () => { cfg.restaurant.color = sc.value; save(); });
    const readFile = (input, fn) => { const f = input.files[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => fn(f, r.result); r.readAsDataURL(f); };
    const lu = document.getElementById('logoUpload');
    if (lu) lu.addEventListener('change', () => readFile(lu, (f, data) => {
      cfg.restaurant.logoImage = data; save('Logo saved — see it in the preview.'); render();
    }));
    const lr = document.getElementById('logoRemove');
    if (lr) lr.addEventListener('click', () => { cfg.restaurant.logoImage = ''; save('Logo removed.'); render(); });
    const fp = document.getElementById('fontPick');
    if (fp) fp.addEventListener('change', () => {
      cfg.restaurant.font = fp.value; CD.applyFont(cfg);
      save('Font saved — watch the preview.'); render();
    });
    const fu = document.getElementById('fontUpload');
    if (fu) fu.addEventListener('change', () => readFile(fu, (f, data) => {
      if (data.length > 900000) { toast('That font file is too big for the preview (keep under ~650 KB).'); return; }
      cfg.restaurant.fontUpload = { name: f.name, data };
      cfg.restaurant.font = 'upload'; CD.applyFont(cfg);
      save('Font uploaded — watch the preview.'); render();
    }));
    document.querySelectorAll('[data-filter-name]').forEach(inp =>
      inp.addEventListener('input', () => {
        cfg.shelf.filters.find(f => f.id === inp.dataset.filterName).name = inp.value; save();
      }));
    document.querySelectorAll('[data-filter-kind]').forEach(sel =>
      sel.addEventListener('change', () => {
        const f = cfg.shelf.filters.find(x => x.id === sel.dataset.filterKind);
        f.kind = sel.value;
        f.value = sel.value === 'group' ? (cfg.categories[0] || {}).id || '' : '';
        save('Filter updated.'); render();
      }));
    document.querySelectorAll('[data-filter-value]').forEach(inp =>
      inp.addEventListener('input', () => {
        cfg.shelf.filters.find(f => f.id === inp.dataset.filterValue).value = inp.value; save();
      }));
    const af = document.getElementById('addFilter');
    if (af) af.addEventListener('click', () => {
      cfg.shelf.filters.push({ id: uid('f'), name: 'New tab', kind: 'tag', value: '' });
      save('Filter tab added — name it and pick what it shows.'); render();
    });
    const dt = document.querySelector('[data-deals-title]');
    if (dt) dt.addEventListener('input', () => {
      cfg.shelf.blocks.find(b => b.type === 'deals').title = dt.value; save();
    });
  }
  function moveBlock(id, dir) {
    const blocks = cfg.shelf.blocks;
    const i = blocks.findIndex(b => b.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    save('Shelf order saved.'); render();
  }
  function wireDrag() {
    document.querySelectorAll('[data-drag]').forEach(handle => {
      handle.addEventListener('pointerdown', e => {
        e.preventDefault();
        const row = handle.closest('.block-row');
        const list = document.getElementById('blockList');
        row.classList.add('dragging');
        const startY = e.clientY;
        const move = ev => {
          row.style.transform = 'translateY(' + (ev.clientY - startY) + 'px)';
          // Which row is the pointer over now (ignoring the dragged row)?
          const rows = [...list.children].filter(r => r !== row);
          const over = rows.find(r => {
            const b = r.getBoundingClientRect();
            return ev.clientY >= b.top && ev.clientY <= b.bottom;
          });
          if (!over) return;
          const blocks = cfg.shelf.blocks;
          const from = blocks.findIndex(b => b.id === row.dataset.block);
          const to = blocks.findIndex(b => b.id === over.dataset.block);
          if (from === -1 || to === -1 || from === to) return;
          const [b] = blocks.splice(from, 1); blocks.splice(to, 0, b);
          const sorted = [...list.children].sort((a, b2) =>
            blocks.findIndex(x => x.id === a.dataset.block) -
            blocks.findIndex(x => x.id === b2.dataset.block));
          sorted.forEach(r => list.appendChild(r));
        };
        const up = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', up);
          row.classList.remove('dragging'); row.style.transform = '';
          save('Shelf order saved.'); render();
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
      });
    });
  }

  // ---------------- Step 3: business settings ----------------
  function renderSettings() {
    const s = cfg.settings, r = cfg.restaurant, d = s.delivery;
    app.innerHTML = '<div class="notice notice-info"><b>Step 3 — your business.</b> Name, colour, hours, tax and delivery. ' +
      'The customer page uses exactly these numbers.</div>' +
      '<div class="card" style="margin-bottom:16px"><h3 style="margin-bottom:14px">Restaurant</h3>' +
      '<div class="field"><label for="sName">Restaurant name</label><input class="input" id="sName" value="' + esc(r.name) + '"></div>' +
      '<div class="field"><label for="sTag">Tagline</label><input class="input" id="sTag" value="' + esc(r.tagline) + '" placeholder="North Indian · Halifax"></div>' +
      '<div class="field"><label for="sColor">Brand colour</label>' +
      '<div style="display:flex;gap:10px;align-items:center"><input type="color" id="sColor" value="' + esc(r.color) + '" style="width:64px;height:50px;border:1px solid var(--line);border-radius:10px;background:var(--surface)">' +
      '<span class="small muted">Buttons and highlights use this colour. Match your website.</span></div></div>' +
      '<div class="field"><label>Header photo</label><div class="photo-grid" id="sPhotos">' +
      CD.PHOTOS.map(p => '<button type="button" data-logo-photo="' + p + '" aria-pressed="' + (r.logoPhoto === p) + '"><img src="' + photoSrc(p) + '" alt=""></button>').join('') +
      '</div></div></div>' +
      '<div class="card" style="margin-bottom:16px"><h3 style="margin-bottom:14px">Hours, tax, orders</h3>' +
      '<div class="row2"><div class="field"><label for="sOpen">Opens</label><input class="input" id="sOpen" type="time" value="' + s.hours.open + '"></div>' +
      '<div class="field"><label for="sClose">Closes</label><input class="input" id="sClose" type="time" value="' + s.hours.close + '"></div></div>' +
      '<div class="row2"><div class="field"><label for="sTax">Tax %</label><input class="input" id="sTax" type="number" min="0" step="0.1" inputmode="decimal" value="' + s.taxRate + '"></div>' +
      '<div class="field"><label for="sTaxLabel">Tax name</label><input class="input" id="sTaxLabel" value="' + esc(s.taxLabel) + '"></div></div>' +
      '<div class="row2"><div class="field"><label for="sMin">Minimum order ($)</label><input class="input" id="sMin" type="number" min="0" step="1" inputmode="decimal" value="' + s.minOrder + '"></div>' +
      '<div class="field"><label for="sPrep">Prep time (minutes)</label><input class="input" id="sPrep" type="number" min="5" step="5" inputmode="numeric" value="' + s.prepMins + '"></div></div>' +
      '<p class="tiny">Closed hours never lock customers out — they can browse and schedule for opening time. Tax is calculated at the end of checkout, after the address.</p></div>' +
      '<div class="card"><h3 style="margin-bottom:14px">Delivery</h3>' +
      '<div class="row2"><div class="field"><label for="sBaseFee">Base fee ($)</label><input class="input" id="sBaseFee" type="number" min="0" step="0.5" inputmode="decimal" value="' + d.baseFee + '"></div>' +
      '<div class="field"><label for="sBaseKm">Covers up to (km)</label><input class="input" id="sBaseKm" type="number" min="0" step="0.5" inputmode="decimal" value="' + d.baseKm + '"></div></div>' +
      '<div class="row2"><div class="field"><label for="sPerKm">Extra per km ($)</label><input class="input" id="sPerKm" type="number" min="0" step="0.25" inputmode="decimal" value="' + d.perKm + '"></div>' +
      '<div class="field"><label for="sMaxKm">Max distance (km)</label><input class="input" id="sMaxKm" type="number" min="1" step="1" inputmode="decimal" value="' + d.maxKm + '"></div></div>' +
      '<div class="field"><label for="sAreas">Delivery area — postal code prefixes, comma separated</label>' +
      '<input class="input" id="sAreas" value="' + esc(d.areas.join(', ')) + '" placeholder="B3K, B3L, B3H">' +
      '<p class="tiny" style="margin:6px 0 0">Example fee: ' + money(d.baseFee) + ' up to ' + d.baseKm + ' km, then +' + money(d.perKm) + ' per km. Customers see the exact fee before paying — never a fake fixed fee.</p></div></div>';
    const bind = (id, fn) => {
      const el = document.getElementById(id);
      el.addEventListener('input', () => { fn(el.value); save(); });
    };
    bind('sName', v => cfg.restaurant.name = v);
    bind('sTag', v => cfg.restaurant.tagline = v);
    bind('sColor', v => cfg.restaurant.color = v);
    bind('sOpen', v => cfg.settings.hours.open = v);
    bind('sClose', v => cfg.settings.hours.close = v);
    bind('sTax', v => cfg.settings.taxRate = parseFloat(v) || 0);
    bind('sTaxLabel', v => cfg.settings.taxLabel = v);
    bind('sMin', v => cfg.settings.minOrder = parseFloat(v) || 0);
    bind('sPrep', v => cfg.settings.prepMins = parseInt(v) || 25);
    bind('sBaseFee', v => cfg.settings.delivery.baseFee = parseFloat(v) || 0);
    bind('sBaseKm', v => cfg.settings.delivery.baseKm = parseFloat(v) || 0);
    bind('sPerKm', v => cfg.settings.delivery.perKm = parseFloat(v) || 0);
    bind('sMaxKm', v => cfg.settings.delivery.maxKm = parseFloat(v) || 12);
    bind('sAreas', v => cfg.settings.delivery.areas =
      v.split(',').map(x => x.trim().toUpperCase()).filter(Boolean));
    document.querySelectorAll('[data-logo-photo]').forEach(b =>
      b.addEventListener('click', () => {
        cfg.restaurant.logoPhoto = b.dataset.logoPhoto; save('Header photo saved.'); render();
      }));
  }

  function toast(msg) {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  function render() {
    document.querySelectorAll('.step-tab').forEach(t =>
      t.setAttribute('aria-selected', t.dataset.step === step));
    if (step === 'menu') renderMenu();
    else if (step === 'shelf') renderShelf();
    else renderSettings();
  }
  document.querySelectorAll('.step-tab').forEach(t =>
    t.addEventListener('click', () => { step = t.dataset.step; editingId = null; render(); window.scrollTo(0, 0); }));
  document.getElementById('resetBtn').addEventListener('click', () => {
    cfg = CD.reset(); editingId = null; step = 'menu';
    saveState.textContent = 'Sample menu restored.';
    document.getElementById('setupName').textContent = cfg.restaurant.name + ' — setup';
    render();
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-edit],[data-add-item],[data-toggle-included],[data-toggle-stock],[data-toggle-block],[data-move],[data-style],[data-placement],[data-cart-side],[data-hero],[data-toggle-filters],[data-delete-filter],[data-delete-group],[data-item-move]');
    if (!t) return;
    if (t.dataset.edit) { editingId = t.dataset.edit; render(); }
    else if (t.dataset.addItem) { editingId = 'new:' + t.dataset.addItem; render(); }
    else if (t.dataset.toggleIncluded) {
      const it = cfg.items.find(i => i.id === t.dataset.toggleIncluded);
      it.included = !it.included; save(it.name + (it.included ? ' is on the menu.' : ' hidden from the menu.')); render();
    } else if (t.dataset.toggleStock) {
      const it = cfg.items.find(i => i.id === t.dataset.toggleStock);
      it.inStock = !it.inStock; save(it.name + (it.inStock ? ' back in stock.' : ' marked sold out.')); render();
    } else if (t.dataset.toggleBlock) {
      const b = cfg.shelf.blocks.find(x => x.id === t.dataset.toggleBlock);
      b.enabled = !b.enabled; save(blockTitle(b) + (b.enabled ? ' shown.' : ' hidden.')); render();
    } else if (t.dataset.move) {
      const [id, dir] = t.dataset.move.split(':'); moveBlock(id, +dir);
    } else if (t.dataset.style) {
      const [id, style] = t.dataset.style.split(':');
      cfg.shelf.blocks.find(x => x.id === id).style = style;
      save('Display style saved — check the preview.'); render();
    } else if (t.dataset.cartSide) {
      cfg.shelf.cartSide = t.dataset.cartSide; save('Cart placement saved.'); render();
    } else if (t.dataset.hero) {
      cfg.shelf.blocks.find(x => x.type === 'header').hero = t.dataset.hero === 'true';
      save('Hero setting saved.'); render();
    } else if (t.hasAttribute('data-toggle-filters')) {
      cfg.shelf.filtersEnabled = !cfg.shelf.filtersEnabled;
      save('Filter tabs ' + (cfg.shelf.filtersEnabled ? 'shown.' : 'hidden.')); render();
    } else if (t.dataset.deleteFilter) {
      cfg.shelf.filters = cfg.shelf.filters.filter(f => f.id !== t.dataset.deleteFilter);
      save('Filter tab deleted.'); render();
    } else if (t.dataset.deleteGroup) {
      const gid = t.dataset.deleteGroup;
      if (cfg.items.some(i => i.catId === gid)) { toast('Move or delete its items first — group is not empty.'); return; }
      cfg.categories = cfg.categories.filter(c => c.id !== gid);
      cfg.shelf.blocks = cfg.shelf.blocks.filter(b => b.catId !== gid);
      save('Group deleted.'); render();
    } else if (t.dataset.itemMove) {
      const [id, dir] = t.dataset.itemMove.split(':');
      const it = cfg.items.find(i => i.id === id);
      const sibs = cfg.items.filter(i => i.catId === it.catId);
      const j = sibs.indexOf(it) + (+dir);
      if (j < 0 || j >= sibs.length) return;
      const a = cfg.items.indexOf(it), bIdx = cfg.items.indexOf(sibs[j]);
      [cfg.items[a], cfg.items[bIdx]] = [cfg.items[bIdx], cfg.items[a]];
      save(it.name + ' moved.'); render();
    } else if (t.dataset.placement) {
      cfg.shelf.blocks.find(x => x.type === 'fulfilment').placement = t.dataset.placement;
      save('Delivery / Pickup placement saved.'); render();
    }
  });
  document.getElementById('setupName').textContent = cfg.restaurant.name + ' — setup';
  CD.applyBrand(cfg); CD.applyFont(cfg);
  render();
})();
