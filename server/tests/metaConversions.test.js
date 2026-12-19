const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { createMetaConversions } = require('../services/metaConversions');

const input = () => ({ eventId: randomUUID(), visitorId: randomUUID(), productId: randomUUID(),
  eventTime: Math.floor(Date.now() / 1000), consent: true, price: 999.5, quantity: 2,
  path: '/product/shirt?email=private@example.test#details', fbp: 'fb.1.1730000000000.12345' });
function fixture(overrides = {}) {
  const calls = [], logs = [];
  const service = createMetaConversions({ environment: { META_CAPI_ENABLED: 'true',
    META_PIXEL_ID: '2904268629955209', META_CONVERSIONS_API_ACCESS_TOKEN: 'test-secret', ...overrides.environment },
    log: entry => logs.push(entry), ...overrides,
    fetchImpl: async (...args) => { calls.push(args); return overrides.fetchImpl ? overrides.fetchImpl(...args) :
      { ok: true, status: 200, json: async () => ({ events_received: 1 }) }; } });
  return { ...service, calls, logs };
}

test('CAPI uses the matching ID, dataset, product quantities and INR amount; identifiers are hashed', async () => {
  const f = fixture(), data = input();
  assert.equal((await f.send(data, 'Test Browser')).status, 'accepted');
  assert.equal(f.calls[0][0], 'https://graph.facebook.com/v27.0/2904268629955209/events');
  const event = JSON.parse(f.calls[0][1].body).data[0];
  assert.equal(event.event_name, 'AddToCart'); assert.equal(event.event_id, data.eventId);
  assert.equal(event.event_time, data.eventTime); assert.equal(event.action_source, 'website');
  assert.equal(event.event_source_url, 'https://www.monkhagen.in/product/shirt');
  assert.deepEqual(event.custom_data, { content_ids: [data.productId], content_type: 'product',
    contents: [{ id: data.productId, quantity: 2, item_price: 999.5 }], num_items: 2, value: 1999, currency: 'INR' });
  assert.deepEqual(event.user_data.external_id, [createHash('sha256').update(data.visitorId).digest('hex')]);
  assert.equal(event.user_data.fbp, data.fbp);
  assert.equal(event.user_data.client_user_agent, 'Test Browser');
  assert.equal(event.user_data.client_ip_address, undefined); // Never send Cloudflare/Render's IP.
  assert.equal(f.calls[0][1].headers.Authorization, 'Bearer test-secret');
  assert.ok(!JSON.stringify(f.logs).includes('test-secret'));
  assert.ok(!JSON.stringify(f.logs).includes(data.visitorId));
});

test('concurrent and repeated ingress requests share one Meta request', async () => {
  let release;
  const f = fixture({ fetchImpl: () => new Promise(resolve => { release = resolve; }) }), data = input();
  const first = f.send(data, 'Browser'), second = f.send(data, 'Browser');
  assert.equal(f.calls.length, 1);
  release({ ok: true, json: async () => ({ events_received: 1 }) });
  await Promise.all([first, second]); await f.send(data, 'Browser');
  assert.equal(f.calls.length, 1);
  const next = f.send({ ...data, eventId: randomUUID() }, 'Browser');
  release({ ok: true, json: async () => ({ events_received: 1 }) });
  await next;
});

test('transient failures retry an identical payload; credentials and raw provider messages are never logged', async () => {
  let attempt = 0;
  const f = fixture({ fetchImpl: async () => ++attempt === 1 ?
    { ok: false, status: 503, json: async () => ({ error: { code: 2, message: 'test-secret private provider detail' } }) } :
    { ok: true, status: 200, json: async () => ({ events_received: 1 }) } });
  assert.equal((await f.send(input(), 'Browser')).status, 'accepted');
  assert.equal(f.calls.length, 2); assert.equal(f.calls[0][1].body, f.calls[1][1].body);
  assert.ok(!JSON.stringify(f.logs).includes('test-secret'));
});

test('timeouts stay bounded, preserve IDs across ingress retries, and permanent rejection is not retried', async () => {
  const f = fixture({ fetchImpl: async () => { throw new Error('timeout'); } }), data = input();
  assert.equal((await f.send(data, 'Browser')).status, 'unavailable');
  assert.equal((await f.send(data, 'Browser')).status, 'unavailable');
  assert.equal(f.calls.length, 4);
  assert.ok(f.calls.every(call => call[1].body === f.calls[0][1].body));
  const rejected = fixture({ fetchImpl: async () => ({ ok: false, status: 400,
    json: async () => ({ error: { code: 190 } }) }) });
  assert.equal((await rejected.send(data, 'Browser')).status, 'rejected');
  await rejected.send(data, 'Browser'); assert.equal(rejected.calls.length, 1);
});

test('missing credentials, disabled CAPI or a different dataset skip delivery', async () => {
  for (const environment of [{}, { META_CAPI_ENABLED: 'false' }, { META_CAPI_ENABLED: 'true', META_PIXEL_ID: 'wrong' },
    { META_CAPI_ENABLED: 'true', META_PIXEL_ID: '2904268629955209' }]) {
    const f = fixture({ environment });
    assert.equal((await f.send(input(), 'Browser')).status, 'disabled'); assert.equal(f.calls.length, 0);
  }
});

test('consent and valid bounded event fields are required; arbitrary URLs, cookies and PII are excluded', async () => {
  const f = fixture(), data = input();
  assert.equal((await f.send({ ...data, consent: false }, 'Browser')).status, 'consent_required');
  for (const change of [{ eventId: '' }, { visitorId: '' }, { quantity: 0 }, { quantity: 101 },
    { price: -1 }, { price: Infinity }, { price: '999' }, { productId: 'invalid' },
    { eventTime: data.eventTime - 86401 }, { eventTime: data.eventTime + 120 }]) {
    assert.equal((await f.send({ ...data, ...change }, 'Browser')).status, 'invalid');
  }
  assert.equal(f.calls.length, 0);
  const event = f.eventFor({ ...data, path: '//attacker.test/private', fbc: 'email@example.test', email: 'private@example.test' }, 'Browser');
  assert.equal(event.event_source_url, 'https://www.monkhagen.in/');
  assert.equal(event.user_data.fbc, undefined); assert.equal(event.user_data.email, undefined);
});

test('test code is backend-controlled and successful HTTP responses require events_received confirmation', async () => {
  const environment = { META_CAPI_ENABLED: 'true', META_PIXEL_ID: '2904268629955209',
    META_CONVERSIONS_API_ACCESS_TOKEN: 'test-secret', META_CAPI_TEST_EVENT_CODE: 'TEST123' };
  const f = fixture({ environment, fetchImpl: async () => ({ ok: true, status: 200,
    json: async () => ({ events_received: 0 }) }) });
  assert.equal((await f.send({ ...input(), test_event_code: 'caller-value' }, 'Browser')).status, 'rejected');
  assert.equal(JSON.parse(f.calls[0][1].body).test_event_code, 'TEST123');
});

test('dedup cache stays bounded without evicting recent IDs and rejecting older-than-24h events', async () => {
  const f = fixture({ maxEntries: 1 }), data = input();
  await f.send(data, 'Browser');
  assert.equal((await f.send(input(), 'Browser')).status, 'unavailable');
  await f.send(data, 'Browser'); assert.equal(f.calls.length, 1);
});

test('base loader defaults on, respects opt-outs and privacy signals, and initializes only once', () => {
  const code = readFileSync(require.resolve('../../public/meta-pixel.js'), 'utf8');
  function run(choice, navigator = {}) {
    const events = {}, calls = [];
    const window = { crypto: { randomUUID }, fbq: (...args) => calls.push(args), addEventListener: (name, listener) => { events[name] = listener; } };
    vm.runInNewContext(code, { window, navigator, localStorage: { getItem: key => key === 'mh_meta_consent_v1' ? choice : null, setItem() {} }, document: {} });
    return { calls, events };
  }
  const defaultTracking = run(null);
  assert.equal(defaultTracking.calls.filter(call => call[0] === 'init').length, 1);
  defaultTracking.events['storage']({ key: 'mh_meta_consent_v1', newValue: 'denied' });
  assert.deepEqual(Array.from(defaultTracking.calls.at(-1)), ['consent', 'revoke']);
  defaultTracking.events['storage']({ key: 'mh_meta_consent_v1', newValue: null });
  assert.equal(defaultTracking.calls.filter(call => call[0] === 'init').length, 1);
  const denied = run('denied'); assert.ok(!denied.calls.some(call => call[0] === 'init'));
  denied.events['mh-meta-consent']({ detail: true }); denied.events['mh-meta-consent']({ detail: true });
  assert.equal(denied.calls.filter(call => call[0] === 'init').length, 1);
  assert.equal(denied.calls.filter(call => call[2] === 'PageView').length, 1);
  denied.events['mh-meta-consent']({ detail: false });
  assert.deepEqual(Array.from(denied.calls.at(-1)), ['consent', 'revoke']);
  for (const signal of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
    assert.ok(!run('granted', signal).calls.some(call => call[0] === 'init'));
    assert.ok(!run(null, signal).calls.some(call => call[0] === 'init'));
  }
});

test('CAPI hashes only verified server-side contact details and ignores injected identity in event bodies', async () => {
  const f = fixture();
  const user = { role: 'customer', email: '  Shopper@Example.test ', emailVerified: true,
    phone: '+91 98765 43210', phoneVerified: true };
  await f.send({ ...input(), email: 'attacker@example.test', client_ip_address: '198.51.100.99' }, 'Browser',
    { user, clientIp: '203.0.113.9' });
  const event = JSON.parse(f.calls[0][1].body).data[0];
  assert.deepEqual(event.user_data.em, [createHash('sha256').update('shopper@example.test').digest('hex')]);
  assert.deepEqual(event.user_data.ph, [createHash('sha256').update('919876543210').digest('hex')]);
  assert.equal(event.user_data.client_ip_address, '203.0.113.9');
  assert.ok(!f.calls[0][1].body.includes('Shopper@'));
  assert.ok(!f.calls[0][1].body.includes('98765'));
  const log = f.logs[0];
  assert.equal(log.matching.em, true); assert.equal(log.matching.ph, true);
  assert.ok(!JSON.stringify(f.logs).includes('203.0.113.9'));
  for (const context of [{}, { user: { ...user, emailVerified: false, phoneVerified: false } },
    { user: { ...user, role: 'admin' } }, { user: { ...user, email: 'invalid', phone: '9876543210' }, clientIp: 'not-an-ip' }]) {
    const data = f.eventFor(input(), 'Browser', context).user_data;
    assert.equal(data.em, undefined); assert.equal(data.ph, undefined); assert.equal(data.client_ip_address, undefined);
  }
});

test('base loader shares the visitor ID and retains genuine ad clicks only while tracking is permitted', () => {
  const code = readFileSync(require.resolve('../../public/meta-pixel.js'), 'utf8');
  function run({ search = '', choice = null, signal = {}, blocked = false } = {}) {
    const stored = new Map([['mh_meta_consent_v1', choice]]), calls = [];
    const window = { location: { href: 'https://www.monkhagen.in/' + search }, crypto: { randomUUID },
      fbq: (...args) => calls.push(args), addEventListener() {} };
    const document = { cookie: '' };
    const localStorage = { getItem: key => { if (blocked) throw new Error('blocked'); return stored.get(key) || null; },
      setItem: (key, value) => { if (blocked) throw new Error('blocked'); stored.set(key, value); } };
    vm.runInNewContext(code, { window, navigator: signal, document, localStorage, URL });
    return { window, document, calls, stored };
  }
  const ad = run({ search: '?fbclid=actual_Ad-Click123' });
  assert.match(ad.document.cookie, /^_fbc=fb\.1\.\d{13}\.actual_Ad-Click123;/);
  const identity = ad.calls.find(call => call[0] === 'init')[2].external_id;
  assert.equal(identity, ad.window.mhMetaVisitorId);
  assert.equal(identity, ad.stored.get('mh_meta_visitor_v1'));
  assert.equal(run().document.cookie, '');
  assert.equal(run({ search: '?fbclid=private%40example.test' }).document.cookie, '');
  for (const options of [{ choice: 'denied' }, { signal: { globalPrivacyControl: true } }]) {
    const denied = run({ search: '?fbclid=actual_Ad-Click123', ...options });
    assert.equal(denied.document.cookie, ''); assert.equal(denied.window.mhMetaVisitorId, undefined);
  }
  const blocked = run({ blocked: true });
  assert.equal(blocked.calls.find(call => call[0] === 'init')[2].external_id, blocked.window.mhMetaVisitorId);
});
