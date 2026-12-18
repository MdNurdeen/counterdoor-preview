# CounterDoor customer ordering — Punjabi Kitchen

Real ordering page **v1.17.1**, local build. It is not published yet:
publishing waits until the database, WhatsApp, and Stripe switch-on
steps are deployed and live-verified together with restaurant v1.2.1.

- `index.html` + `app.js` + `styles.css` — menu, cart, guided 3-step
  checkout, tracking.
- Phone verification is WhatsApp reverse verification: the customer
  agrees to essential WhatsApp order updates, taps **Verify on
  WhatsApp**, opens the ready-made `wa.me` message, and sends it from
  their mobile to the CounterDoor WhatsApp Business number. They do
  not receive an SMS first. Checkout polls the server and marks the
  phone verified only after Meta's signed webhook confirms the
  one-time challenge from that sender number. Replies and updates
  come from that same CounterDoor number and name the restaurant.
  Later, a restaurant can connect its own WhatsApp Business number by
  configuration; verification/updates then use that restaurant number.
- Essential customer updates go by WhatsApp: verification success,
  order received/tracking, ready or on its way, delivered, and
  phone-order payment links. Replying STOP opts out.
- Card / Apple Pay / Google Pay run through Stripe's hosted Payment
  Element. Orders are created `awaiting_payment` and reach the kitchen
  only when payment confirms server-side.
- `counterdoor-engine.js` is the shared remote-only data layer,
  identical to the restaurant app copy.
- If WhatsApp or card payment is not connected yet, checkout says so in
  plain words and blocks. Nothing is faked.
- Payment links from phone orders land here as `?pay=QFC…&token=…`
  and finish payment on the tracking screen.
