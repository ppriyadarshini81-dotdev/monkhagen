# Meta AddToCart: configuration and release verification

## Implementation and scope

Read [the pre-change investigation](meta-add-to-cart-investigation.md) for evidence,
original line numbers, and limits of the production diagnosis.

Each existing successful `CartService` addition calls `MetaPixelService.cartChange`.
One UUID is generated after success, sent as browser `eventID` and backend
`event_id`, with the same `AddToCart` name. Both payloads use the same product ID,
unit price, added quantity, added value and INR. `trackSingle` scopes the browser
event to Pixel `2904268629955209`. The backend refuses another Pixel ID.

Guests retain their localStorage cart; authenticated users retain their existing
cart API. `/api/analytics/meta/add-to-cart` is an independent, rate-limited bridge
called after either operation succeeds. It does not write to the cart or orders.
Existing positive quantity changes intentionally count as additions; only added
units are reported. Unchanged quantities, restoration, login merging, failed
additions, checkout reset and page loads do not create AddToCart events.

One browser request retry is allowed for network/5xx failures. The backend allows
two immediate attempts for transport errors, HTTP 429/5xx or Meta transient errors.
All retries preserve the ID, timestamp and payload; browser events are not replayed.
Meta responses must confirm `events_received: 1`. Permanent failures are logged
without retries. No long-lived background tasks are started.

Concurrent/repeated IDs share one result in a bounded in-process cache (24 hours,
10,000 IDs; at capacity new IDs get a retryable 503). Entries expire after 24 hours;
older events are rejected. Cache state is not durable across restarts or shared
between Render instances. Meta's shared dataset/name/ID deduplication is the final
cross-instance safeguard. Delivery retries can mean multiple HTTP attempts, all
representing one event. A durable outbox would require separately reviewed storage
changes; none are included here.

The bridge is browser-reported analytics, including for signed-in carts. It cannot
independently prove a guest localStorage mutation or recover events when the page
closes before the request completes. It is not used for revenue, stock, payments,
or first-party server-authoritative reports. Network failures, rate limiting,
blockers and lack of consent can still reduce coverage; 75% is an observed target,
not a guarantee.

## Consent and customer information

The storefront defaults tracking on and provides a persistent Analytics preferences
control with enable/disable choices. Saved declines and DNT/GPC prevent tracking,
including the base Pixel loader. All explicit Meta events use the same gate. Withdrawal stops
new events and client retries and calls Pixel consent revoke; already transmitted
or in-flight events cannot be recalled. Consent is stored in
`mh_meta_consent_v1`; session memory handles unavailable storage.

While tracking is permitted, a random pseudonymous visitor UUID
(`mh_meta_visitor_v1`) is shared between the Pixel initialization and the CAPI
request. The backend SHA-256 hashes it as `external_id`. A shared session-memory
identity supports storage-restricted browsers. `_fbp` and `_fbc` values are
validated server-side and are not hashed. A genuine `fbclid` on the landing URL
is retained as `_fbc`; no click identifier is fabricated for non-ad traffic.

For authenticated customers only, normalized verified email and phone values
from the fresh database user record are SHA-256 hashed into `em` and `ph`.
Unverified, malformed and browser-submitted contact information is omitted.
Names, addresses, payment details and unrelated user profile data are not sent.
URL queries/fragments are removed from event URLs; only bounded storefront paths
are allowed. The Worker authenticates the original client IP for the AddToCart
endpoint using `META_PROXY_SECRET`; the backend rejects untrusted forwarding
headers and never substitutes Render/Cloudflare socket addresses. Credentials,
IPs, contact identifiers and raw provider error messages are not logged.

## Render configuration (manual)

Use the Meta section in the root local `.env`. It contains an empty token and
defaults CAPI to disabled until you configure it. `.env` and its variants remain
ignored by Git. Local `.env` edits are not published to Render: add the four Meta
keys manually to the backend service's Environment settings there.

| Variable | Value |
| --- | --- |
| `META_PIXEL_ID` | `2904268629955209`; verify this exact dataset in Events Manager |
| `META_CONVERSIONS_API_ACCESS_TOKEN` | Generate a token authorized for that dataset; Render secret only |
| `META_CAPI_ENABLED` | `true` to enable; default/missing/`false` skips CAPI |
| `META_CAPI_TEST_EVENT_CODE` | Optional temporary Test Events code; remove after testing |
| `META_PROXY_SECRET` | Independently generated 32+ character secret, identical on Render and Cloudflare Worker; authenticates original shopper IP forwarding |

No existing Meta aliases were found. Missing credentials, disabled CAPI or a
different dataset skip tracking and leave shopping operational. This intentionally
does not fail backend startup. Check `meta_capi` diagnostics after enabling.
No production variables were changed during implementation.

### Match-quality deployment checks (December 19, 2026)

Deploy the matching frontend, backend and Worker changes together. Set the same
new random `META_PROXY_SECRET` in Render's secret environment settings and in
the Worker using `npx wrangler secret put META_PROXY_SECRET`; do not put it in
`wrangler.jsonc`, frontend variables, browser bundles, logs or source control.
Cloudflare supplies the original `CF-Connecting-IP` at its edge; direct Render
requests and local Angular proxy traffic intentionally have no trusted shopper IP.

Run `npm run meta:check` in the backend environment to inspect configuration
presence without printing secrets or sending an event. Check the token is valid
for dataset `2904268629955209` in Meta's tools; a presence check cannot validate
credentials or the Worker's matching secret. The Worker must use the same secret,
and Cloudflare's visitor-IP header removal must not be enabled for this route.

In Meta Events Manager, choose today's date and open Test Events. With a temporary
backend test code and an approved test identity, confirm one real successful cart
addition produces Browser and Server AddToCart with the same ID. Inspect the
server event's customer-information fields: client user agent, external ID and
available fbp/fbc; a request through the configured Worker should include client
IP. A signed-in verified test customer may also supply em/ph hashes. Do not use
real customer details or fabricate contact information or ad clicks to boost a score.

In browser DevTools, inspect `X-Meta-Delivery` on the tracking request. Only
`accepted` means the provider confirmed receipt; `disabled` or `rejected` still
return 204 so tracking cannot break shopping. Render's `meta_capi` accepted logs
include boolean matching-parameter flags for diagnosis. Investigate rejection
codes or transport failures before assessing coverage. Remove the test event code
when finished, then assess newly received production events rather than the old
November/December screenshot. Match-quality scores and attribution are determined
by Meta; no particular score is guaranteed by these changes.

The pinned endpoint is `POST https://graph.facebook.com/v27.0/2904268629955209/events`
with a server-only bearer token. Meta's [current using-the-API guide](https://developers.facebook.com/documentation/ads-commerce/conversions-api/using-the-api)
shows v27.0. See also [required parameters](https://developers.facebook.com/documentation/ads-commerce/conversions-api/parameters)
and [browser/server deduplication](https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events).

## Files included in this repair

| Path | Change |
| --- | --- |
| `src/app/services/meta-pixel.service.ts` | Shared ID, matching CAPI request, bounded retry and consent gate |
| `src/app/services/meta-consent.service.ts` | Explicit opt-in, privacy signals, storage fallback and visitor ID |
| `src/app/components/meta-consent/meta-consent.component.ts` | Allow/Decline and preference control |
| `src/app/app.component.ts`, `src/app/app.component.html` | Mount preference UI |
| `public/meta-pixel.js` | Consent-gated bootstrap/revoke, disable auto-config conversions |
| `src/index.html` | Remove unconditional noscript tracker |
| `server/services/metaConversions.js` | Validated CAPI sender, hashing, retries, coalescing, sanitized diagnostics |
| `server/controllers/metaConversionsController.js` | Narrow tracking handler and privacy-header checks |
| `server/routes/analytics.js` | Register route behind existing optional authentication/rate limiter |
| `.env` (local, ignored by Git) | Backend Meta configuration placeholders; actual secrets stay local/Render |
| `src/app/services/meta-add-to-cart.spec.ts` | Integrated guest/authenticated browser and bridge tests |
| `src/app/services/meta-pixel.service.spec.ts`, `src/app/pages/cart/cart-meta-tracking.spec.ts` | Consent setup and shared-ID expectations; existing purchase regressions |
| `server/tests/metaConversions.test.js`, `server/tests/metaConversionsRoutes.test.js` | Mocked Meta, bootstrap, validation, retries and actual route tests |
| `docs/meta-pixel.md`, `docs/meta-add-to-cart-investigation.md`, `docs/meta-add-to-cart-operations.md` | Updated event inventory, original findings and release runbook |

Unrelated pre-existing auth/rate-limit/feature-flag edits are outside this repair.
No commits, merges, pushes or deployments were performed.

## Safe automated verification

Verified locally on December 9, 2026: all 72 selected Node/Cloudflare tests passed,
all 37 selected ChromeHeadless tests passed, TypeScript checking passed and the
production Angular build succeeded. The build reports stylesheet budget warnings
in existing, unchanged page styles; there are no build errors. `git diff --check`
passed. Tests use no live Meta credentials or real provider transactions.

Run the following from the repository root (Windows users can invoke the installed
CLI directly if npm/npx launchers stall):

```sh
node --test server/tests/metaConversions.test.js server/tests/metaConversionsRoutes.test.js server/tests/environmentIgnore.test.js server/tests/checkoutIntegrity.test.js server/tests/paymentShipping.test.js cloudflare/worker.test.mjs
node node_modules/@angular/cli/bin/ng.js test --watch=false --browsers=ChromeHeadless --include=src/app/services/meta-add-to-cart.spec.ts --include=src/app/services/meta-pixel.service.spec.ts --include=src/app/services/cart-meta-pixel.spec.ts --include=src/app/services/cart.service.spec.ts --include=src/app/services/meta-pixel.interceptor.spec.ts --include=src/app/pages/cart/cart-meta-tracking.spec.ts --include=src/app/app.component.spec.ts
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json
node node_modules/@angular/cli/bin/ng.js build
```

Meta, payments, shipping and database business operations in these selected tests
use mocks or an isolated in-memory database. No real orders, payments, shipments
or refunds are created. Mocked tests cannot validate production credentials or
guarantee Meta attribution/coverage.

## Deployment and rollback (review first; no automatic deployment)

1. Review this change independently of the existing local auth work and use the
   repository's PR workflow. Do not push directly to main or run migrations.
2. Deploy the reviewed backend revision to Render using its existing service
   workflow/start command (`node server/index.js`). Initially leave CAPI disabled.
   No new dependency or database migration is required.
3. Configure the Render variables manually, verifying dataset permissions and
   temporarily adding a Test Events code. Enable only for the review/verification
   window; avoid leaving unrelated traffic routed to Test Events.
4. Build the reviewed Angular revision using `npm run build`; publish through the
   existing Cloudflare Workers deployment flow described in
   [the Cloudflare guide](cloudflare-frontend.md). `/api/*` already proxies the new
   route; no Worker changes or frontend secrets are needed. Manual publish command
   for an approved release is `npx wrangler deploy`.
5. Verify the deployed endpoint returns an empty 204, rather than SPA HTML, on
   valid events. Clear cache for `/meta-pixel.js` if the site's cache rules retain
   the old unhashed loader. Test acceptance, decline and returning visitors.
6. For rollback set `META_CAPI_ENABLED=false` on Render. The frontend continues
   consented Pixel tracking. Revert the reviewed revision through the normal
   workflow if a broader rollback is needed; no data rollback is required.

## Events Manager verification and monitoring

1. Select dataset `2904268629955209`, open **Test events**, and copy its server test
   code into Render's temporary `META_CAPI_TEST_EVENT_CODE`. Open the website from
   the browser test tool. Use an internal test browser/account and cart-only actions.
2. Allow Meta analytics, add one in-stock variant, and inspect the Pixel call/network
   event and `/api/analytics/meta/add-to-cart` request. Compare browser `eventID`
   with request `eventId` and Render's accepted `eventId`. Check quantity, unit
   price, added value, INR and identical product IDs.
3. Confirm **Browser** and **Server** sources for `AddToCart` in Test Events with
   identical event IDs and inspect the deduplication result. Two source arrivals
   represent one action, not two conversions. Server logs alone show API acceptance,
   not final deduplication. Verify no Event Setup Tool/GTM rules add another
   AddToCart without IDs; repository code cannot inspect those external rules.
4. Repeat for a guest and signed-in customer, an existing line addition, and a
   positive quantity delta. Refresh/restore the cart and leave quantities unchanged:
   no new AddToCart. Try invalid size/out-of-stock operations: no success event.
   Decline/withdraw consent: no new Pixel or CAPI events. Do not place orders or
   submit payments for analytics verification.
5. Remove the temporary test code and redeploy/restart Render configuration through
   its normal workflow. Ensure `META_CAPI_ENABLED=true` and confirm regular traffic
   reaches Overview. Never publish the access token in screenshots or logs.
6. Inspect Render `meta_capi` statuses: `accepted`, `disabled_or_unconfigured`,
   `rejected` (HTTP status/Meta code only) and `transport_error`. Investigate rejected
   tokens/permissions and rate limits. Check the independent analytics route's
   400/429/503 rates too. Accepted counts can include legitimate retry attempts;
   compare by distinct event ID.
7. Track AddToCart coverage and deduplication in Events Manager over new comparable
   date ranges after release and again over a full seven days. Aim for at least
   75% overlap, compare browser/server totals and inspect Diagnostics and Event
   Match Quality. Historical November/December gaps cannot be repaired by this
   change. Consent, client delivery and traffic volume affect the observed result.
