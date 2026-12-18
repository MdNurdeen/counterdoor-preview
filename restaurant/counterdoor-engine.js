"use strict";
/* CounterDoor shared platform engine — preview adapter.
   One data layer for customer page + restaurant app.
   PREVIEW SEAM (labelled in UI): same-browser localStorage + storage/
   BroadcastChannel sync. Production swap = replace load/save/subscribe
   with Supabase queries + realtime (database/01-03); every caller uses
   this API only, so the swap is one adapter. No card data ever stored:
   payments are test-mode records (amount/status only). */
(function (global) {
  const KEY = "counterdoor-platform-v1";
  const listeners = new Set();
  let channel = null;
  try { channel = new BroadcastChannel("counterdoor-platform"); } catch (e) {}

  function blank() {
    return {
      version: 1,
      restaurantId: "punjabi-kitchen-sample",
      config: { pausedUntil: 0, prepMinutes: 25, autoSend: true, pickupTipEnabled: false,
                deliveryEnabled: true, pickupEnabled: true, minimumCents: 2000 },
      stock: {},          // itemId -> bool (false = out of stock)
      orders: [],         // full order records, newest last
      seq: 240,
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const d = JSON.parse(raw);
      const b = blank();
      return { ...b, ...d, config: { ...b.config, ...(d.config || {}) },
               stock: d.stock || {}, orders: Array.isArray(d.orders) ? d.orders : [] };
    } catch (e) { return blank(); }
  }
  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    if (channel) { try { channel.postMessage({ type: "change" }); } catch (e) {} }
    listeners.forEach((fn) => { try { fn(load()); } catch (e) {} });
  }
  function mutate(fn) { const s = load(); const out = fn(s); save(s); return out; }
  function nowIso() { return new Date().toISOString(); }
  function event(order, status, note, by) {
    order.events = order.events || [];
    order.events.push({ status, note: note || "", at: nowIso(), by: by || "system" });
    order.updatedAt = nowIso();
  }

  const Engine = {
    KEY,
    load,
    subscribe(fn) {
      listeners.add(fn);
      const onStorage = (e) => { if (e.key === KEY) fn(load()); };
      window.addEventListener("storage", onStorage);
      const onMsg = () => fn(load());
      if (channel) channel.addEventListener("message", onMsg);
      return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage);
                     if (channel) channel.removeEventListener("message", onMsg); };
    },
    getConfig() { return load().config; },
    setConfig(patch) { return mutate((s) => { Object.assign(s.config, patch); return s.config; }); },
    isPaused() { return load().config.pausedUntil > Date.now(); },
    getStock() { return load().stock; },
    setStock(itemId, on) { return mutate((s) => { s.stock[itemId] = !!on; return s.stock; }); },
    listOrders() { return load().orders.slice(); },
    getOrder(id) { return load().orders.find((o) => o.id === id) || null; },
    /* Place an order. Money in integer cents, computed by caller from
       menu prices; server recomputes in production. No card fields. */
    placeOrder(input) {
      return mutate((s) => {
        s.seq += 1;
        const order = {
          id: "QFC" + s.seq,
          restaurantId: s.restaurantId,
          source: input.source || "web",               // web | phone
          fulfilment: input.fulfilment,                // delivery | pickup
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
        };
        event(order, order.status, order.source === "phone" ? "Phone order placed" : "Order placed", "customer");
        s.orders.push(order);
        return JSON.parse(JSON.stringify(order));
      });
    },
    transition(id, status, note, by, patch) {
      return mutate((s) => {
        const o = s.orders.find((x) => x.id === id); if (!o) return null;
        o.status = status;
        if (patch) Object.assign(o, patch);
        event(o, status, note, by);
        return JSON.parse(JSON.stringify(o));
      });
    },
    addMessage(id, from, text) {
      return mutate((s) => {
        const o = s.orders.find((x) => x.id === id); if (!o) return null;
        o.messages.push({ from, text: String(text || "").slice(0, 500), at: nowIso() });
        o.updatedAt = nowIso();
        return JSON.parse(JSON.stringify(o));
      });
    },
    refund(id, amountCents, reason, byName) {
      return mutate((s) => {
        const o = s.orders.find((x) => x.id === id); if (!o) return null;
        o.refund = { amountCents: Math.max(0, Math.round(amountCents || 0)),
                     reason: String(reason || "").slice(0, 200), by: String(byName || ""), at: nowIso() };
        event(o, o.status, "Refund issued", byName || "manager");
        return JSON.parse(JSON.stringify(o));
      });
    },
    rate(id, stars, comment) {
      return mutate((s) => {
        const o = s.orders.find((x) => x.id === id); if (!o) return null;
        o.rating = Math.min(5, Math.max(1, Number(stars) || 0));
        o.ratingComment = String(comment || "").slice(0, 300);
        return JSON.parse(JSON.stringify(o));
      });
    },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {}
              if (channel) { try { channel.postMessage({ type: "change" }); } catch (e) {} } },
  };
  global.CounterDoorEngine = Engine;
})(window);
