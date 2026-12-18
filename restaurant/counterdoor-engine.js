"use strict";
/* CounterDoor shared platform engine — customer page + restaurant app.
   One data layer, same sync API for every caller.

   Modes:
   - LOCAL DEMO (localStorage counterdoor-demo-mode-v1=1, or
     window.CounterDoorConfig.localOnly): same-browser localStorage +
     BroadcastChannel preview sync, clearly labelled, never remote.
   - REMOTE (default; anon key filled below): Supabase RPCs from
     database/04-order-rpcs.sql. Server
     recomputes all money; anon customers order/track by tracking token;
     restaurant writes need a signed-in member session (Engine.signIn).
     Polling every 5s merges shelf (stock/config) + orders into the same
     cache shape, so screens never change. Mutations are optimistic with
     visible syncError on failure — never silent.
   No card data ever stored or sent: payments are test-mode records. */
(function (global) {
  const OVERRIDE = global.CounterDoorConfig || {};
  const CONFIG = {
    supabaseUrl: OVERRIDE.supabaseUrl || "https://rdvoqnplljmwikmqquuw.supabase.co",
    // Publishable anon key (filled Dec 17, 2026 night; 04 RPCs applied
    // live + verified). Safe in browser code ONLY because RLS + RPCs
    // guard every table. NEVER put a service_role/secret key here.
    anonKey: OVERRIDE.anonKey || "sb_publishable_XHR2eTewZrJ3ONryrGi00w_aO3GtTvi",
    slug: OVERRIDE.slug || "punjabi-kitchen-sample",
    pollMs: OVERRIDE.pollMs || 5000,
  };
  const DEMO_KEY = "counterdoor-demo-mode-v1";
  let demoMode = !!OVERRIDE.localOnly;
  try { if (localStorage.getItem(DEMO_KEY) === "1") demoMode = true; } catch (e) {}
  const REMOTE = !demoMode && CONFIG.anonKey.length > 20 &&
                 !CONFIG.anonKey.startsWith("PASTE_");
  const KEY = "counterdoor-platform-v1";
  const SESSION_KEY = "counterdoor-session-v1";
  const listeners = new Set();
  let channel = null;
  try { channel = new BroadcastChannel("counterdoor-platform"); } catch (e) {}
  let lastError = "";
  let lastSyncAt = 0;
  let membership = null; // {role, restaurantId, email} after sign-in
  let inflight = Promise.resolve();
  const pending = new Map(); // local order id -> remote promise (awaitable)
  const ROLE_RANK = { staff: 1, manager: 2, owner: 3 };
  /* Server messages -> plain words a customer/staff member understands. */
  function plainError(msg) {
    const m = String(msg || "");
    if (/sold out|out of stock/i.test(m)) return "Something in the order just sold out. Remove it or pick a substitute, then try again.";
    if (/paused/i.test(m)) return "The restaurant is temporarily not taking orders right now. Schedule for later, or check back soon.";
    if (/minimum/i.test(m)) return "The order is under the delivery minimum. Add a little more, or switch to pickup.";
    if (/closed|outside.*hours|not open/i.test(m)) return "The restaurant is closed for that time. Pick a scheduled time when it is open.";
    if (/zone|delivery area|too far|distance/i.test(m)) return "That address is outside the delivery area. Check the address, or switch to pickup.";
    if (/rate|too many/i.test(m)) return "Too many orders from this phone in the last hour. Wait a bit, or call the restaurant.";
    if (/phone/i.test(m)) return "Check the phone number and try again.";
    if (/invalid login|invalid.*credentials/i.test(m)) return "Email or password is wrong. Check both and try again.";
    if (/failed to fetch|network|abort/i.test(m)) return "No connection to the restaurant system. Check the internet and try again — nothing was sent.";
    return m || "Something went wrong. Nothing was sent — try again.";
  }

  function blank() {
    return {
      version: 2,
      restaurantId: CONFIG.slug,
      restaurantUuid: null,
      config: { pausedUntil: 0, prepMinutes: 25, autoSend: true, pickupTipEnabled: false,
                deliveryEnabled: true, pickupEnabled: true, minimumCents: 2000 },
      stock: {},          // client_key -> bool (false = out of stock)
      orders: [],         // full order records, newest last
      seq: 240,
      aliases: {},        // temp local id -> real QFC id (remote place)
      tokens: {},         // QFC id -> tracking token (this device only)
      uuids: {},          // QFC id -> orders.id uuid (member RPCs)
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const d = JSON.parse(raw);
      const b = blank();
      return { ...b, ...d, config: { ...b.config, ...(d.config || {}) },
               stock: d.stock || {}, orders: Array.isArray(d.orders) ? d.orders : [],
               aliases: d.aliases || {}, tokens: d.tokens || {}, uuids: d.uuids || {} };
    } catch (e) { return blank(); }
  }
  function save(state, quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    if (channel) { try { channel.postMessage({ type: "change" }); } catch (e) {} }
    if (!quiet) listeners.forEach((fn) => { try { fn(load()); } catch (e) {} });
  }
  function mutate(fn) { const s = load(); const out = fn(s); save(s); return out; }
  function nowIso() { return new Date().toISOString(); }
  function resolveId(s, id) { return s.aliases[id] || id; }
  function findOrder(s, id) {
    const rid = resolveId(s, id);
    return s.orders.find((o) => o.id === rid) || null;
  }
  function event(order, status, note, by) {
    order.events = order.events || [];
    order.events.push({ status, note: note || "", at: nowIso(), by: by || "system" });
    order.updatedAt = nowIso();
  }
  function clone(o) { return o ? JSON.parse(JSON.stringify(o)) : null; }

  /* ---------- Supabase transport ---------- */
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); }
    catch (e) { return null; }
  }
  function setSession(sess) {
    try {
      if (sess) localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }
  async function authHeader() {
    let sess = getSession();
    if (sess && sess.refresh_token && sess.expires_at * 1000 < Date.now() + 60000) {
      try {
        const res = await fetch(CONFIG.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", {
          method: "POST",
          headers: { apikey: CONFIG.anonKey, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: sess.refresh_token }),
        });
        if (res.ok) { sess = await res.json(); setSession(sess); }
        else setSession(null);
      } catch (e) { /* keep old token; request below surfaces the error */ }
    }
    return "Bearer " + ((sess && sess.access_token) || CONFIG.anonKey);
  }
  async function request(path, options) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
    try {
      const res = await fetch(CONFIG.supabaseUrl + path, {
        ...options,
        signal: ctrl ? ctrl.signal : undefined,
        headers: { apikey: CONFIG.anonKey, Authorization: await authHeader(),
                   "Content-Type": "application/json", ...(options.headers || {}) },
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) {}
      if (!res.ok) {
        const msg = (data && (data.message || data.hint || data.error)) ||
                    ("Server error " + res.status);
        const err = new Error(msg); err.status = res.status; throw err;
      }
      return data;
    } finally { if (timer) clearTimeout(timer); }
  }
  function rpc(name, args) {
    return request("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(args || {}) });
  }
  /* Track async sync so failures are visible and tests can await settle. */
  function track(promise, orderId) {
    const guarded = Promise.resolve(promise).then(
      (v) => { lastSyncAt = Date.now(); lastError = ""; return v; },
      (e) => {
        lastError = plainError(e && e.message || e);
        if (orderId) mutate((s) => {
          const o = findOrder(s, orderId);
          if (o) { o.syncError = lastError; o.synced = false; }
        });
        else save(load());
        throw e;
      });
    if (orderId) pending.set(orderId, guarded);
    inflight = inflight.then(() => guarded).catch(() => {});
    return guarded;
  }

  /* ---------- remote order mapping ---------- */
  function mapRemoteOrder(r) {
    let status = r.status;
    if (status === "picked_up" || status === "delivering") status = "delivery";
    else if (status === "handed_over") status = "delivered";
    else if (status === "no_show") status = "noshow";
    else if (status === "new" && r.scheduled_for &&
             new Date(r.scheduled_for).getTime() > Date.now()) status = "scheduled";
    return {
      id: r.id, uuid: r.uuid, restaurantId: r.restaurant_slug || CONFIG.slug,
      source: r.source, fulfilment: r.fulfilment, status,
      customer: r.customer, phone: r.phone, address: r.address || "",
      notes: r.notes || "", allergy: r.allergy || "",
      items: (r.items || []).map((i) => ({
        itemId: i.client_key || "", name: i.name, qty: i.qty,
        priceCents: i.price_cents, opt: i.opt || "" })),
      foodCents: r.food_cents, discountCents: r.discount_cents,
      feeCents: r.fee_cents, tipCents: r.tip_cents, taxCents: r.tax_cents,
      totalCents: r.total_cents,
      payment: { mode: "test", status: status === "awaiting_payment" ? "awaiting_payment" : "test_paid" },
      scheduledFor: r.scheduled_for || null,
      prepMinutes: r.prep_minutes || null, forwarded: false, driver: "",
      messages: (r.messages || []).map((m) => ({ from: m.from, text: m.text, at: m.at })),
      events: r.events || [],
      refund: r.refund_cents > 0 ? { amountCents: r.refund_cents, reason: "", by: "", at: r.updated_at } : null,
      rating: r.rating || null, ratingComment: r.rating_comment || "",
      placedAt: r.placed_at, updatedAt: r.updated_at, synced: true,
    };
  }
  function mergeRemoteOrders(s, remoteOrders) {
    for (const ro of remoteOrders) {
      if (ro.uuid) s.uuids[ro.id] = ro.uuid;
      const idx = s.orders.findIndex((o) => o.id === ro.id);
      if (idx >= 0) {
        // keep local-only fields the server does not carry yet
        ro.forwarded = s.orders[idx].forwarded; ro.driver = s.orders[idx].driver;
        s.orders[idx] = ro;
      } else s.orders.push(ro);
    }
    s.orders.sort((a, b) => String(a.placedAt).localeCompare(String(b.placedAt)));
  }

  async function refresh() {
    if (!REMOTE) return load();
    const before = JSON.stringify(load());
    const shelf = await rpc("get_public_shelf", { p_slug: CONFIG.slug });
    let remoteOrders = [];
    if (getSession()) {
      const rows = await request(
        "/rest/v1/orders?select=*&order=placed_at.desc&limit=100", { method: "GET" });
      // member list needs items/messages: fetch per order via cd shape is
      // not exposed; use embedded selects instead
      remoteOrders = await memberOrders(rows);
    } else {
      const s0 = load();
      const ids = Object.keys(s0.tokens).slice(-5);
      for (const id of ids) {
        try { remoteOrders.push(mapRemoteOrder(
          await rpc("get_order_by_token", { p_token: s0.tokens[id] }))); }
        catch (e) { /* expired/unknown token: keep local copy */ }
      }
    }
    const s = load();
    s.restaurantUuid = shelf.restaurant.id;
    const c = shelf.config;
    s.config = { ...s.config,
      pausedUntil: c.paused_until ? new Date(c.paused_until).getTime() : 0,
      prepMinutes: c.prep_default_min, autoSend: c.auto_send,
      pickupTipEnabled: c.pickup_tip_enabled,
      deliveryEnabled: c.delivery_enabled, pickupEnabled: c.pickup_enabled,
      minimumCents: c.minimum_order_cents };
    for (const item of shelf.items) {
      if (item.client_key) s.stock[item.client_key] = !!item.in_stock;
    }
    mergeRemoteOrders(s, remoteOrders);
    lastError = ""; lastSyncAt = Date.now();
    if (getSession() && !membership) { try { await fetchMembership(); } catch (e) {} }
    if (JSON.stringify(s) !== before) save(s); else save(s, true);
    return load();
  }
  async function memberOrders(rows) {
    if (!rows || !rows.length) return [];
    const ids = rows.map((r) => r.id).join(",");
    const [items, messages, refunds] = await Promise.all([
      request("/rest/v1/order_items?select=*&order_id=in.(" + ids + ")", { method: "GET" }),
      request("/rest/v1/messages?select=*&order_id=in.(" + ids + ")&order=created_at", { method: "GET" }),
      request("/rest/v1/refunds?select=*&order_id=in.(" + ids + ")", { method: "GET" }),
    ]);
    const menuKeys = {};
    try {
      const shelfItems = await request(
        "/rest/v1/menu_items?select=id,client_key", { method: "GET" });
      for (const m of shelfItems) menuKeys[m.id] = m.client_key;
    } catch (e) {}
    return rows.map((r) => mapRemoteOrder({
      id: r.order_number, uuid: r.id, restaurant_slug: CONFIG.slug,
      source: r.source, fulfilment: r.fulfilment, status: r.status,
      customer: r.customer_name, phone: r.customer_phone,
      address: (r.delivery_address || {}).text || "",
      notes: (r.delivery_address || {}).notes || "",
      allergy: r.allergy_note || "", scheduled_for: r.scheduled_for,
      prep_minutes: r.prep_minutes, food_cents: r.food_cents,
      discount_cents: r.discount_cents, fee_cents: r.delivery_fee_cents,
      tip_cents: r.tip_cents, tax_cents: r.tax_cents, total_cents: r.total_cents,
      rating: r.rating, rating_comment: r.rating_comment,
      placed_at: r.placed_at, updated_at: r.updated_at,
      items: items.filter((i) => i.order_id === r.id).map((i) => ({
        client_key: menuKeys[i.item_id] || "", name: i.name_snapshot,
        qty: i.qty, price_cents: i.price_cents,
        opt: (i.options || {}).detail || "" })),
      messages: messages.filter((m) => m.order_id === r.id)
        .map((m) => ({ from: m.sender, text: m.body, at: m.created_at })),
      events: [],
      refund_cents: refunds.filter((x) => x.order_id === r.id)
        .reduce((sum, x) => sum + x.amount_cents, 0),
    }));
  }

  function remotePlace(localOrder, input) {
    const fee = localOrder.feeCents;
    const distanceKm = input.distanceKm != null ? input.distanceKm
      : localOrder.fulfilment === "delivery"
        ? 3 + Math.max(0, (fee - 500) / 100)  // derive from fee formula seam
        : null;
    return rpc("place_order", { p: {
      slug: CONFIG.slug, source: localOrder.source,
      status: localOrder.status === "awaiting_payment" ? "awaiting_payment" : "new",
      fulfilment: localOrder.fulfilment, customer: localOrder.customer,
      phone: localOrder.phone, address: localOrder.address,
      notes: localOrder.notes, allergy: localOrder.allergy,
      scheduled_for: localOrder.scheduledFor, distance_km: distanceKm,
      tip_cents: localOrder.tipCents, discount_cents: 0,
      idempotency_key: localOrder.idem,
      items: localOrder.items.map((i) => ({ client_key: i.itemId, qty: i.qty, opt: i.opt })),
    }}).then((res) => {
      const ro = mapRemoteOrder(res.order);
      mutate((s) => {
        s.aliases[localOrder.id] = ro.id;
        if (res.tracking_token) s.tokens[ro.id] = res.tracking_token;
        s.orders = s.orders.filter((o) => o.id !== localOrder.id);
        mergeRemoteOrders(s, [ro]);
      });
    });
  }

  async function fetchMembership() {
    const sess = getSession();
    if (!sess || !sess.user) { membership = null; return null; }
    const rows = await request(
      "/rest/v1/restaurant_members?select=role,restaurant_id&user_id=eq." +
      encodeURIComponent(sess.user.id), { method: "GET" });
    const row = (rows || [])[0];
    membership = row ? { role: row.role, restaurantId: row.restaurant_id,
                         email: sess.user.email || "" }
                     : { role: null, restaurantId: null, email: sess.user.email || "" };
    return membership;
  }

  const Engine = {
    KEY,
    config: CONFIG,
    mode: REMOTE ? "remote" : "local-demo",
    plainError,
    setDemoMode(on) {
      try {
        if (on) localStorage.setItem(DEMO_KEY, "1");
        else localStorage.removeItem(DEMO_KEY);
      } catch (e) {}
    },
    isDemoMode() { return demoMode; },
    /* Highest PIN tab this device may open. Remote + signed in: the
       membership role caps it. Remote + no session: null (sign in
       first). Local demo: owner (demo PINs, labelled). */
    maxRole() {
      if (!REMOTE) return "owner";
      if (!getSession()) return null;
      return (membership && membership.role) || null;
    },
    roleAllowed(role) {
      const max = Engine.maxRole();
      return !!max && (ROLE_RANK[role] || 99) <= (ROLE_RANK[max] || 0);
    },
    membership() { return membership; },
    /* Await the remote write for one order (place/transition/message).
       Resolves when the server accepted it; rejects with plain words. */
    whenSynced(orderId) {
      const p = pending.get(orderId);
      if (!REMOTE || !p) return Promise.resolve(true);
      return p.then(() => true, (e) => { throw new Error(plainError(e && e.message || e)); });
    },
    whenSettled() { return inflight.then(() => {
      if (lastError) throw new Error(lastError); return true; }); },
    status() {
      const sess = getSession();
      return { mode: Engine.mode, lastError, lastSyncAt,
               signedIn: !!sess,
               email: (membership && membership.email) ||
                      (sess && sess.user && sess.user.email) || "",
               memberRole: membership && membership.role || null,
               label: REMOTE
                 ? (lastError ? "Connection problem"
                    : sess ? "Connected — signed in" : "Connected")
                 : "Local demo mode — same browser only, not connected" };
    },
    load,
    subscribe(fn) {
      listeners.add(fn);
      const onStorage = (e) => { if (e.key === KEY) fn(load()); };
      global.addEventListener("storage", onStorage);
      const onMsg = () => fn(load());
      if (channel) channel.addEventListener("message", onMsg);
      return () => { listeners.delete(fn); global.removeEventListener("storage", onStorage);
                     if (channel) channel.removeEventListener("message", onMsg); };
    },
    /* Restaurant member sign-in (Supabase Auth). PIN screen stays the UI
       gate; this session is what authorizes member RPCs server-side. */
    async signIn(email, password) {
      const res = await fetch(CONFIG.supabaseUrl + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: CONFIG.anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(plainError(
        (data && (data.error_description || data.msg || data.message)) || "Sign-in failed"));
      setSession(data); // session token only — password is never stored
      membership = null;
      await fetchMembership();
      if (!membership || !membership.role) {
        setSession(null); membership = null;
        throw new Error("This account is not linked to the restaurant yet. The owner must add it first (see database/05-demo-member.sql).");
      }
      await refresh();
      save(load());
      return data.user;
    },
    signOut() { setSession(null); membership = null; save(load()); },
    syncNow() { return track(refresh()); },
    _flush() { return inflight; },
    getConfig() { return load().config; },
    setConfig(patch) {
      const out = mutate((s) => { Object.assign(s.config, patch); return s.config; });
      if (REMOTE) {
        const s = load();
        if (!s.restaurantUuid) track(refresh());
        const rpcPatch = {};
        if ("pausedUntil" in patch)
          rpcPatch.paused_until = patch.pausedUntil ? new Date(patch.pausedUntil).toISOString() : null;
        if ("autoSend" in patch) rpcPatch.auto_send = !!patch.autoSend;
        if ("prepMinutes" in patch) rpcPatch.prep_default_min = patch.prepMinutes;
        if ("pickupTipEnabled" in patch) rpcPatch.pickup_tip_enabled = !!patch.pickupTipEnabled;
        track((async () => {
          const st = load();
          if (!st.restaurantUuid) await refresh();
          await rpc("member_set_config", {
            p_restaurant_id: load().restaurantUuid, p_patch: rpcPatch });
        })());
      }
      return out;
    },
    isPaused() { return load().config.pausedUntil > Date.now(); },
    getStock() { return load().stock; },
    setStock(itemId, on) {
      const out = mutate((s) => { s.stock[itemId] = !!on; return s.stock; });
      if (REMOTE) track((async () => {
        if (!load().restaurantUuid) await refresh();
        await rpc("member_set_stock", {
          p_restaurant_id: load().restaurantUuid,
          p_client_key: itemId, p_in_stock: !!on });
      })());
      return out;
    },
    listOrders() { return load().orders.slice(); },
    getOrder(id) { const s = load(); return clone(findOrder(s, id)); },
    /* Place an order. Local: caller money (preview). Remote: optimistic
       local copy, server recomputes and the real QFC id replaces the temp
       id via alias, so getOrder(tempId) keeps working. No card fields. */
    placeOrder(input) {
      const order = mutate((s) => {
        s.seq += 1;
        const o = {
          id: "QFC" + s.seq,
          idem: "cd-" + Date.now().toString(36) + "-" +
                Math.random().toString(36).slice(2, 10),
          restaurantId: s.restaurantId,
          source: input.source || "web",
          fulfilment: input.fulfilment,
          status: input.status || (input.scheduledFor ? "scheduled" : "new"),
          customer: String(input.customer || "").slice(0, 80),
          phone: String(input.phone || "").slice(0, 24),
          address: String(input.address || "").slice(0, 200),
          notes: String(input.notes || "").slice(0, 300),
          allergy: String(input.allergy || "").slice(0, 200),
          items: (input.items || []).map((l) => ({
            itemId: String(l.itemId || ""), name: String(l.name || "").slice(0, 120),
            qty: Math.max(1, Math.min(20, Number(l.qty) || 1)),
            priceCents: Math.max(0, Math.round(Number(l.priceCents) || 0)),
            opt: String(l.opt || l.detail || "").slice(0, 160),
          })),
          foodCents: Math.max(0, Math.round(input.foodCents || 0)),
          discountCents: Math.max(0, Math.round(input.discountCents || 0)),
          feeCents: Math.max(0, Math.round(input.feeCents || 0)),
          tipCents: Math.max(0, Math.round(input.tipCents || 0)),
          taxCents: Math.max(0, Math.round(input.taxCents || 0)),
          totalCents: Math.max(0, Math.round(input.totalCents || 0)),
          payment: { mode: "test", status: input.paymentStatus || "test_paid" },
          scheduledFor: input.scheduledFor || null,
          prepMinutes: null, forwarded: false, driver: "",
          messages: [], events: [], refund: null, rating: null,
          placedAt: nowIso(), updatedAt: nowIso(),
          synced: !REMOTE,
        };
        event(o, o.status, o.source === "phone" ? "Phone order placed" : "Order placed", "customer");
        s.orders.push(o);
        return clone(o);
      });
      if (REMOTE) track(remotePlace(order, input).catch((e) => {
        mutate((s) => { const o = findOrder(s, order.id);
          if (o) o.status = "sync_failed"; });
        throw e;
      }), order.id);
      return order;
    },
    transition(id, status, note, by, patch) {
      const out = mutate((s) => {
        const o = findOrder(s, id); if (!o) return null;
        o.status = status;
        if (patch) Object.assign(o, patch);
        event(o, status, note, by);
        return clone(o);
      });
      if (REMOTE && out) {
        const s = load(); const rid = resolveId(s, id);
        track((async () => {
          if (getSession() && s.uuids[rid]) {
            const ro = mapRemoteOrder(await rpc("member_transition", {
              p_order_id: s.uuids[rid], p_status: status,
              p_note: note || "",
              p_prep_minutes: (patch && patch.prepMinutes) || null,
              p_patch: patch || {} }));
            mutate((st) => mergeRemoteOrders(st, [ro]));
          } else if (status === "cancelled" && s.tokens[rid]) {
            const ro = mapRemoteOrder(await rpc("cancel_order_by_token",
              { p_token: s.tokens[rid] }));
            mutate((st) => mergeRemoteOrders(st, [ro]));
          } else if (status !== out.status) {
            throw new Error("Restaurant sign-in needed to sync this change");
          }
        })(), id);
      }
      return out;
    },
    addMessage(id, from, text) {
      const out = mutate((s) => {
        const o = findOrder(s, id); if (!o) return null;
        o.messages.push({ from, text: String(text || "").slice(0, 500), at: nowIso() });
        o.updatedAt = nowIso();
        return clone(o);
      });
      if (REMOTE && out) {
        const s = load(); const rid = resolveId(s, id);
        track((async () => {
          let ro;
          if (from === "restaurant" && getSession() && s.uuids[rid])
            ro = mapRemoteOrder(await rpc("member_message",
              { p_order_id: s.uuids[rid], p_body: text }));
          else if (from === "customer" && s.tokens[rid])
            ro = mapRemoteOrder(await rpc("message_order_by_token",
              { p_token: s.tokens[rid], p_body: text }));
          else throw new Error("Sign-in needed to sync this message");
          mutate((st) => mergeRemoteOrders(st, [ro]));
        })(), id);
      }
      return out;
    },
    /* Incremental refund; local record is cumulative, server ledger appends. */
    refund(id, amountCents, reason, byName) {
      const out = mutate((s) => {
        const o = findOrder(s, id); if (!o) return null;
        const prev = o.refund ? o.refund.amountCents : 0;
        o.refund = { amountCents: prev + Math.max(0, Math.round(amountCents || 0)),
                     reason: String(reason || "").slice(0, 200),
                     by: String(byName || ""), at: nowIso() };
        event(o, o.status, "Refund issued", byName || "manager");
        return clone(o);
      });
      if (REMOTE && out && byName !== "system") {
        const s = load(); const rid = resolveId(s, id);
        track((async () => {
          if (!getSession() || !s.uuids[rid])
            throw new Error("Manager sign-in needed to sync this refund");
          const ro = mapRemoteOrder(await rpc("member_refund", {
            p_order_id: s.uuids[rid],
            p_amount_cents: Math.round(amountCents || 0),
            p_reason: reason || "" }));
          mutate((st) => mergeRemoteOrders(st, [ro]));
        })(), id);
      }
      return out;
    },
    rate(id, stars, comment) {
      const out = mutate((s) => {
        const o = findOrder(s, id); if (!o) return null;
        o.rating = Math.min(5, Math.max(1, Number(stars) || 0));
        o.ratingComment = String(comment || "").slice(0, 300);
        return clone(o);
      });
      if (REMOTE && out) {
        const s = load(); const rid = resolveId(s, id);
        track((async () => {
          if (!s.tokens[rid]) throw new Error("Tracking token missing on this device");
          const ro = mapRemoteOrder(await rpc("rate_order_by_token", {
            p_token: s.tokens[rid], p_stars: Math.round(stars),
            p_comment: comment || "" }));
          mutate((st) => mergeRemoteOrders(st, [ro]));
        })(), id);
      }
      return out;
    },
    /* Local cache reset only. Remote server data is NEVER deleted here. */
    reset() { try { localStorage.removeItem(KEY); } catch (e) {}
              if (channel) { try { channel.postMessage({ type: "change" }); } catch (e) {} } },
  };

  if (REMOTE) {
    track(refresh());
    setInterval(() => { track(refresh()); }, CONFIG.pollMs);
    if (global.addEventListener)
      global.addEventListener("online", () => track(refresh()));
  }
  global.CounterDoorEngine = Engine;
})(window);
