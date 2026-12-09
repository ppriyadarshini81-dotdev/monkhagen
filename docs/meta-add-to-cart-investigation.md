# AddToCart investigation (read-only findings, December 9, 2026)

These references describe the code before this repair.

- `public/meta-pixel.js:2-11` initializes browser Pixel `2904268629955209` and PageView; `src/index.html:12` loads it. The noscript image at lines 25-27 also sends PageView. No consent gate existed.
- `src/app/services/meta-pixel.service.ts:42-49` emits browser `AddToCart` through `trackSingle`, without an event ID. No CAPI call exists. `:52-56` deduplicates InitiateCheckout by checkout token; `:68-82` deduplicates verified Purchase with stable `purchase:<orderId>` IDs. Preserve both.
- `src/app/services/cart.service.ts:143-148` tracks after guest localStorage persistence, `:152-159` after authenticated cart API success. `:163-190` intentionally treats positive quantity deltas as AddToCart. Restoration and login cart merging do not call Meta tracking. The interceptor does not emit AddToCart, so there is no second explicit browser sender.
- `server/controllers/cartController.js:29-32` records `ADD_TO_CART` in first-party analytics. `server/services/analyticsService.js:1-16` writes PostgreSQL analytics; this is not Meta delivery. `server/routes/analytics.js:6-9` exposes only first-party session/event collection.
- Searches across `src`, `public`, `server`, `api`, `cloudflare`, and deployment/docs found no Conversions API client, graph.facebook.com endpoint, access token configuration or consent manager. `docs/meta-pixel.md:3-4` explicitly describes browser-only tracking.
- Local `.env` key names (values never printed) contain no Meta/Facebook/CAPI configuration. `.env.example` has none either. Render configuration and Meta Events Manager are not connected: actual production credentials, dataset selection, delivery failures, external tag-manager rules and historical events cannot be verified here.
- `cloudflare/worker.mjs:43-52` strips cookies and forwarded/client IP headers. Pass permitted Meta cookies explicitly after consent; do not forward the whole Cookie header or report the proxy IP as the shopper IP.

Root cause supported by this checkout: no server AddToCart sender exists, so browser actions have no CAPI counterpart. Browser AddToCart also lacks IDs needed for reliable pairing. No existing Meta server names/IDs or rejected requests exist to compare in this code. This explains the supplied 0% coverage; live configuration needs separate verification.

Implementation choice: send a narrow analytics request after successful cart operations for both guests and authenticated customers, leaving cart persistence and payment logic intact. Keep the established quantity-increase semantics. Add explicit Meta opt-in, including the base loader. No production environment edits, migrations or deployment.
