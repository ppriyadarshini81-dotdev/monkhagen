const { test } = require('node:test');
const assert = require('node:assert/strict');
const { metaRequestContext } = require('../services/metaRequestContext');
const secret = 'a-test-proxy-secret-with-at-least-32-characters';
const req = (headers = {}, user) => ({ get: name => headers[name], user, ip: '192.0.2.1' });

test('only authenticated edge headers supply the client IP; socket/forwarded/body addresses are never used', () => {
  for (const ip of ['203.0.113.9', '2001:db8::1']) {
    const headers = { 'X-MH-Meta-Proxy-Token': secret, 'X-MH-Meta-Client-IP': ip };
    assert.equal(metaRequestContext(req(headers), { META_PROXY_SECRET: secret }).clientIp, ip);
    for (const environment of [{}, { META_PROXY_SECRET: 'short' }, { META_PROXY_SECRET: secret + 'x' }]) {
      assert.equal(metaRequestContext(req(headers), environment).clientIp, undefined);
    }
    assert.equal(metaRequestContext(req({ ...headers, 'X-MH-Meta-Proxy-Token': 'b'.repeat(secret.length) }), { META_PROXY_SECRET: secret }).clientIp, undefined);
  }
  for (const ip of ['bad-ip', '203.0.113.9, 198.51.100.1', 'https://203.0.113.9']) {
    assert.equal(metaRequestContext(req({ 'X-MH-Meta-Client-IP': ip, 'X-MH-Meta-Proxy-Token': secret }), { META_PROXY_SECRET: secret }).clientIp, undefined);
  }
  assert.equal(metaRequestContext(req({ 'X-Forwarded-For': '203.0.113.9' })).clientIp, undefined);
});

test('identity context includes only the authenticated customer', () => {
  const user = { role: 'customer', emailVerified: true };
  assert.equal(metaRequestContext(req({}, user)).user, user);
  assert.equal(metaRequestContext(req({}, { role: 'admin' })).user, undefined);
  assert.equal(metaRequestContext(req()).user, undefined);
});
