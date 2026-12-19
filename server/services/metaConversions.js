const { createHash } = require('node:crypto');
const { isIP } = require('node:net');

const PIXEL_ID = '2904268629955209';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRODUCT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_AGE_SECONDS = 24 * 60 * 60;

// No database changes or cart mutations. In-process coalescing avoids duplicate
// sends on concurrent/retried requests; Meta's event ID dedup covers other instances.
function createMetaConversions({ environment = process.env, fetchImpl = globalThis.fetch,
  now = Date.now, log = entry => console.info(JSON.stringify(entry)), maxEntries = 10000 } = {}) {
  const deliveries = new Map();

  function enabled() {
    return environment.META_CAPI_ENABLED === 'true' && environment.META_PIXEL_ID === PIXEL_ID &&
      Boolean(environment.META_CONVERSIONS_API_ACCESS_TOKEN?.trim());
  }

  function eventFor(input, userAgent, context = {}) {
    if (!input || input.consent !== true || !UUID.test(input.eventId || '') ||
        !UUID.test(input.visitorId || '') || !PRODUCT_ID.test(input.productId || '') ||
        !Number.isSafeInteger(input.eventTime) || input.eventTime > Math.floor(now() / 1000) + 60 ||
        input.eventTime < Math.floor(now() / 1000) - MAX_AGE_SECONDS ||
        !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 100 ||
        typeof input.price !== 'number' || !Number.isFinite(input.price) || input.price < 0 ||
        input.price * input.quantity > 1000000 || typeof userAgent !== 'string' || !userAgent.trim()) return null;
    // Only storefront paths; never forward query strings, hashes or account URLs.
    const path = typeof input.path === 'string' ? input.path.split(/[?#]/, 1)[0] : '/';
    const safePath = /^\/(?:product\/[a-zA-Z0-9_-]{1,200}|products|cart)?\/?$/.test(path) ? path : '/';
    const userData = { client_user_agent: userAgent.slice(0, 1024),
      external_id: [createHash('sha256').update(input.visitorId).digest('hex')] };
    if (typeof context.clientIp === 'string' && isIP(context.clientIp)) userData.client_ip_address = context.clientIp;
    // Identity comes from the freshly authenticated database user, never from
    // a tracking request body, typed form fields, or an unverified profile.
    const user = context.user;
    if (user?.role === 'customer' && user.emailVerified === true && typeof user.email === 'string') {
      const email = user.email.trim().toLowerCase();
      if (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        userData.em = [createHash('sha256').update(email).digest('hex')];
      }
    }
    if (user?.role === 'customer' && user.phoneVerified === true && typeof user.phone === 'string') {
      // Verified phone identities must already contain their country code.
      const phone = user.phone.trim().replace(/[+\s().-]/g, '');
      if (/^[1-9]\d{10,14}$/.test(phone)) userData.ph = [createHash('sha256').update(phone).digest('hex')];
    }
    for (const name of ['fbp', 'fbc']) {
      if (typeof input[name] === 'string' && /^fb\.\d+\.\d{10,16}\.[a-zA-Z0-9_.-]{1,400}$/.test(input[name])) userData[name] = input[name];
    }
    return { event_name: 'AddToCart', event_id: input.eventId, event_time: input.eventTime,
      action_source: 'website', event_source_url: `https://www.monkhagen.in${safePath}`,
      user_data: userData, custom_data: {
        content_ids: [input.productId], content_type: 'product',
        contents: [{ id: input.productId, quantity: input.quantity, item_price: input.price }],
        num_items: input.quantity, value: input.price * input.quantity, currency: 'INR'
      } };
  }

  async function deliver(event) {
    const payload = { data: [event], ...(environment.META_CAPI_TEST_EVENT_CODE ?
      { test_event_code: environment.META_CAPI_TEST_EVENT_CODE } : {}) };
    // This fixed endpoint cannot be selected by a caller. Tokens stay in the
    // Authorization header, out of URLs, browser bundles and diagnostic logs.
    for (let attempt = 0; attempt < 2; attempt++) {
      let retryable = true;
      try {
        const response = await fetchImpl(`https://graph.facebook.com/v27.0/${PIXEL_ID}/events`, {
          method: 'POST', headers: { 'Content-Type': 'application/json',
            Authorization: `Bearer ${environment.META_CONVERSIONS_API_ACCESS_TOKEN}` },
          body: JSON.stringify(payload), signal: AbortSignal.timeout(5000), redirect: 'error'
        });
        const result = await response.json();
        if (response.ok && result.events_received === 1 && !result.error) {
          log({ component: 'meta_capi', status: 'accepted', eventId: event.event_id,
            matching: Object.fromEntries(['client_ip_address', 'em', 'ph', 'fbp', 'fbc', 'external_id']
              .map(key => [key, Boolean(event.user_data[key])])) });
          return { status: 'accepted' };
        }
        retryable = response.status === 429 || response.status >= 500 || result.error?.is_transient === true;
        log({ component: 'meta_capi', status: 'rejected', httpStatus: response.status,
          code: Number.isInteger(result.error?.code) ? result.error.code : null, eventId: event.event_id });
      } catch {
        log({ component: 'meta_capi', status: 'transport_error', eventId: event.event_id });
      }
      if (!retryable) return { status: 'rejected' };
    }
    return { status: 'unavailable' };
  }

  async function send(input, userAgent, context = {}) {
    if (!enabled()) {
      log({ component: 'meta_capi', status: 'disabled_or_unconfigured' });
      return { status: 'disabled' };
    }
    if (input?.consent !== true) return { status: 'consent_required' };
    const event = eventFor(input, userAgent, context);
    if (!event) return { status: 'invalid' };
    for (const [key, entry] of deliveries) if (entry.expires <= now()) deliveries.delete(key);
    const existing = deliveries.get(event.event_id);
    if (existing) return existing.promise;
    if (deliveries.size >= maxEntries) return { status: 'unavailable' };
    const entry = { expires: now() + MAX_AGE_SECONDS * 1000, promise: null };
    entry.promise = deliver(event).then(result => {
      if (result.status === 'unavailable') deliveries.delete(event.event_id);
      return result;
    });
    deliveries.set(event.event_id, entry);
    return entry.promise;
  }
  return { send, eventFor };
}

module.exports = { createMetaConversions, metaConversions: createMetaConversions() };
