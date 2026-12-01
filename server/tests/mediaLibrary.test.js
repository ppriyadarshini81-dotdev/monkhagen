const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
process.env.JWT_SECRET = require('node:crypto').randomBytes(64).toString('hex');
process.env.ADMIN_GOOGLE_EMAIL = 'administrator@example.com';
process.env.R2_PUBLIC_URL = 'https://media.example';
require('./helpers/rateLimitStore');
const r2 = require('../config/r2');
const library = require('../services/mediaLibraryService');
const User = require('../models/User');
const { signToken } = require('../middleware/auth');
const { errorHandler } = require('../middleware/error');
const router = require('../routes/adminMedia');
const original = { send: r2.s3.send, find: User.findById };
afterEach(() => { r2.s3.send = original.send; User.findById = original.find; });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLfkAAAAASUVORK5CYII=', 'base64');

test('library lists real prefixes and paginated objects with correctly escaped public URLs', async () => {
  let command;
  r2.s3.send = async value => { command = value; return {
    CommonPrefixes: [{ Prefix: 'Banner/New collection/' }],
    Contents: [{ Key: 'Banner/' }, { Key: 'Banner/Blue shirt #1.webp', Size: 2000, LastModified: new Date('2026-01-01') }],
    IsTruncated: true, NextContinuationToken: 'next-page'
  }; };
  const result = await library.list({ prefix: 'Banner/', cursor: 'page-one' });
  assert.equal(command.constructor.name, 'ListObjectsV2Command');
  assert.equal(command.input.Prefix, 'Banner/'); assert.equal(command.input.Delimiter, '/');
  assert.equal(command.input.MaxKeys, 100); assert.equal(command.input.ContinuationToken, 'page-one');
  assert.deepEqual(result.folders, [{ name: 'New collection', prefix: 'Banner/New collection/' }]);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].url, 'https://media.example/Banner/Blue%20shirt%20%231.webp');
  assert.equal(result.nextCursor, 'next-page');
});

test('invalid folders and cursors never reach R2; storage errors do not expose provider details', async () => {
  let calls = 0; r2.s3.send = async () => { calls++; return {}; };
  for (const prefix of ['../', '/Banner/', 'Banner//', 'Banner/../', 'Banner\\/', ['Banner/'], 'Banner']) {
    await assert.rejects(library.list({ prefix }), error => error.status === 400);
  }
  await assert.rejects(library.list({ cursor: ['bad'] }), error => error.status === 400);
  await assert.rejects(library.list({ cursor: 'x'.repeat(4097) }), error => error.status === 400);
  for (const name of ['../secrets', '..', '.', '', ' folder ', 'a\\b']) await assert.rejects(library.createFolder({ name }));
  assert.equal(calls, 0);
  r2.s3.send = async () => { throw Object.assign(new Error('private provider response and credentials'), { name: 'AccessDenied' }); };
  await assert.rejects(library.list(), error => error.status === 403 && !error.message.includes('credentials'));
});

test('creating a nested folder writes only a directory marker', async () => {
  let command; r2.s3.send = async value => { command = value; return {}; };
  assert.deepEqual(await library.createFolder({ prefix: 'Banner/', name: 'Summer 2026' }), { prefix: 'Banner/Summer 2026/' });
  assert.equal(command.constructor.name, 'PutObjectCommand');
  assert.equal(command.input.Key, 'Banner/Summer 2026/'); assert.equal(command.input.Body, '');
});

test('library routes require admin for reads, folder creation and byte-validated uploads', async () => {
  const users = {
    admin: { id: 'admin', role: 'admin', email: process.env.ADMIN_GOOGLE_EMAIL, firebaseUid: 'admin-google', isActive: true },
    customer: { id: 'customer', role: 'customer', firebaseUid: 'customer-google', isActive: true }
  };
  User.findById = async id => users[id];
  const commands = []; r2.s3.send = async value => { commands.push(value); return {}; };
  const app = express(); app.use(express.json()); app.use('/api', require('../middleware/validation').requestShape); app.use('/api/admin/media', router); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/admin/media`;
  const headers = role => role ? { Authorization: `Bearer ${signToken(users[role], { provider: 'google.com' })}` } : {};
  const upload = (bytes, type = 'image/png') => { const form = new FormData(); form.append('images', new Blob([bytes], { type }), '../../original.png'); return form; };
  try {
    for (const role of [null, 'customer']) {
      const status = role ? 403 : 401;
      assert.equal((await fetch(base, { headers: headers(role) })).status, status);
      assert.equal((await fetch(base + '/folders', { method: 'POST', headers: { ...headers(role), 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'New' }) })).status, status);
      assert.equal((await fetch(base + '/upload?folder=Banner&type=image', { method: 'POST', headers: headers(role), body: upload(PNG) })).status, status);
    }
    assert.equal(commands.length, 0);
    const read = await fetch(base, { headers: headers('admin') });
    assert.equal(read.status, 200); assert.equal(read.headers.get('cache-control'), 'no-store');
    const longCursor = 'x'.repeat(300);
    assert.equal((await fetch(base + '?cursor=' + longCursor, { headers: headers('admin') })).status, 200);
    assert.equal(commands.at(-1).input.ContinuationToken, longCursor);
    const created = await fetch(base + '/folders', { method: 'POST', headers: { ...headers('admin'), 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'New folder' }) });
    assert.equal(created.status, 201);
    const successful = await fetch(base + '/upload?folder=Banner%2FSummer&type=image', { method: 'POST', headers: headers('admin'), body: upload(PNG) });
    assert.equal(successful.status, 201);
    const saved = await successful.json();
    assert.match(saved.keys[0], /^Banner\/Summer\/[0-9a-f-]{36}\.png$/);
    assert.equal(saved.urls[0], 'https://media.example/' + saved.keys[0]);
    const count = commands.length;
    const rejected = await fetch(base + '/upload?folder=Banner&type=image', { method: 'POST', headers: headers('admin'), body: upload(Buffer.from('<html>not an image</html>')) });
    assert.equal(rejected.status, 400); assert.equal(commands.length, count);
    assert.equal((await fetch(base + '/upload?folder=..%2FBanner&type=image', { method: 'POST', headers: headers('admin'), body: upload(PNG) })).status, 400);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
