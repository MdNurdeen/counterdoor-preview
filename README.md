# CounterDoor customer ordering — Restaurant

Real ordering page **v1.18.4**, local build. It is not published yet:
the parent agent publishes through the browser route and live-verifies
the footer version after. WhatsApp not-connected and Stripe test-mode
states are labelled upfront in checkout.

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
