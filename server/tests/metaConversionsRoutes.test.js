const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
process.env.JWT_SECRET = randomBytes(64).toString('hex');
process.env.ADMIN_GOOGLE_EMAIL = 'admin@example.test';
require('./helpers/rateLimitStore');
const { metaConversions } = require('../services/metaConversions');
const originalSend = metaConversions.send;
const User = require('../models/User');
const originalFind = User.findById;
const { signToken } = require('../middleware/auth');
let server, base, calls = [], outcome = 'accepted';
const customer = { id: 'customer-1', name: 'Test', email: 'test@example.test', role: 'customer', isActive: true, sessionVersion: 0 };
before(async () => {
  metaConversions.send = async (...args) => { calls.push(args); return { status: outcome }; };
  User.findById = async () => customer;
  const app = express(); app.use(express.json());
  app.use('/api/analytics', require('../routes/analytics'));
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}/api/analytics/meta/add-to-cart`;
});
after(async () => { metaConversions.send = originalSend; User.findById = originalFind; await new Promise(resolve => server.close(resolve)); });
const request = (headers = {}) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ consent: true }) });
test('the real analytics route accepts guests and authenticated customers and returns no provider secrets', async () => {
  calls = [];
  for (const headers of [{}, { Authorization: `Bearer ${signToken(customer)}` }]) {
    const response = await request(headers); assert.equal(response.status, 204);
    assert.equal(await response.text(), ''); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-meta-delivery'), 'accepted');
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0][2].user, undefined);
  assert.equal(calls[1][2].user, customer);
});
test('privacy headers suppress delivery even if a caller asserts consent', async () => {
  calls = [];
  for (const headers of [{ DNT: '1' }, { 'Sec-GPC': '1' }]) assert.equal((await request(headers)).status, 204);
  assert.equal(calls.length, 0);
});
test('missing credentials and Meta rejection cannot fail cart/checkout requests; transient tracking errors are retryable', async () => {
  for (const status of ['disabled', 'rejected', 'consent_required']) {
    outcome = status;
    const response = await request();
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('x-meta-delivery'), status);
  }
  outcome = 'invalid'; assert.equal((await request()).status, 400);
  outcome = 'unavailable'; assert.equal((await request()).status, 503);
});
