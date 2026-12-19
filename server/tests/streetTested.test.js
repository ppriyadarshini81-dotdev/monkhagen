const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
process.env.R2_PUBLIC_URL = 'https://media.example';
process.env.JWT_SECRET = require('node:crypto').randomBytes(64).toString('hex');
process.env.ADMIN_GOOGLE_EMAIL = 'administrator@example.com';
const { createFeed } = require('../services/streetTestedService');
const media = require('../services/streetTestedService');
const links = require('../services/streetTestedLinks');
const { pool } = require('../config/db');
const original = { query: pool.query, images: media.getImages };
afterEach(() => { pool.query = original.query; media.getImages = original.images; });
const src = 'https://media.example/STREET%20TESTED/look.webp';
const productId = '11111111-1111-4111-8111-111111111111';

test('feed follows every page, lists only STREET TESTED images and encodes public URLs', async () => {
  const calls = [];
  const feed = createFeed({ listPage: async input => {
    calls.push(input);
    return input.ContinuationToken ? { Contents: [{ Key: 'STREET TESTED/nested/blue #1.PNG' }] }
      : { Contents: [{ Key: 'STREET TESTED/' }, { Key: 'STREET TESTED/look.webp' },
          { Key: 'STREET TESTED/clip.mp4' }, { Key: 'private/file.jpg' }],
        IsTruncated: true, NextContinuationToken: 'page-two' };
  } });
  const result = await feed();
  assert.equal(result.images.length, 2);
  assert.ok(result.images.some(image => image.src.endsWith('/nested/blue%20%231.PNG')));
  assert.deepEqual(calls.map(call => call.Prefix), ['STREET TESTED/', 'STREET TESTED/']);
  assert.equal(calls[1].ContinuationToken, 'page-two');
  assert.equal(calls[0].Delimiter, undefined);
});

test('refresh discovers future uploads, deduplicates simultaneous reads and retries failed listings', async () => {
  let clock = 0, calls = 0;
  const feed = createFeed({ now: () => clock, listPage: async () => {
    calls++; return { Contents: Array.from({ length: calls }, (_, i) => ({ Key: `STREET TESTED/${i}.jpg` })) };
  } });
  const [first, second] = await Promise.all([feed(), feed()]);
  assert.deepEqual(first, second); assert.equal(calls, 1);
  clock = 59999; await feed(); assert.equal(calls, 1);
  clock = 60000; assert.equal((await feed()).images.length, 2);
  let attempts = 0;
  const retry = createFeed({ listPage: async () => { if (++attempts === 1) throw new Error('secret provider details'); return {}; } });
  await assert.rejects(retry(), error => error.status === 503 && !error.message.includes('secret'));
  assert.deepEqual(await retry(), { images: [] });
});

test('repeated or missing pagination cursors fail safely instead of looping', async () => {
  for (const cursor of [undefined, 'repeated']) {
    const feed = createFeed({ listPage: async () => ({ IsTruncated: true, NextContinuationToken: cursor }) });
    await assert.rejects(feed(), error => error.status === 503);
  }
});

test('gallery uses saved product links and current discounted prices; unassigned images remain visible', async () => {
  media.getImages = async () => ({ images: [{ src, alt: 'Street style' }, { src: src + '2', alt: 'Another look' }] });
  pool.query = async sql => {
    assert.match(sql, /p.is_active = TRUE AND c.is_active = TRUE/);
    return { rows: [{ src, id: productId, name: 'Test Tee', slug: 'test-tee', base_price: '1499', variant_price: null, discount_percent: '30', image: 'https://media.example/tee.jpg' }] };
  };
  const feed = await links.getFeed();
  assert.equal(feed.images[0].product.slug, 'test-tee');
  assert.equal(feed.images[0].product.price, 1049.3);
  assert.equal(feed.images[1].product, null);
});

test('link writes validate folder membership and products, and update only one mapping', async () => {
  media.getImages = async () => ({ images: [{ src }] });
  const queries = [];
  pool.query = async (sql, params) => { queries.push({ sql, params }); return { rows: [{ id: productId }], rowCount: 1 }; };
  for (const body of [{ src: 'https://foreign.example/image.jpg', productId }, { src, productId: 'invalid' }, { src }]) {
    await assert.rejects(links.saveLink(body), error => error.status === 400);
  }
  assert.equal(queries.length, 0);
  await links.saveLink({ src, productId });
  assert.match(queries.at(-1).sql, /jsonb_set/);
  assert.deepEqual(queries.at(-1).params, [src, productId]);
  await links.saveLink({ src, productId: null });
  assert.match(queries.at(-1).sql, /street_tested_links - \$1/);
  pool.query = async () => ({ rows: [] });
  await assert.rejects(links.saveLink({ src, productId }), error => error.status === 400);
});

test('street style reads are public; link management requires verified admin authorization', async () => {
  const express = require('express');
  const app = express(); app.use(express.json()); app.use('/media', require('../routes/homepageMedia'));
  app.use(require('../middleware/error').errorHandler);
  media.getImages = async () => ({ images: [] }); pool.query = async () => ({ rows: [] });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/media/street-tested`;
  try {
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url + '/admin')).status, 401);
    assert.equal((await fetch(url + '/link', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src, productId }) })).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
