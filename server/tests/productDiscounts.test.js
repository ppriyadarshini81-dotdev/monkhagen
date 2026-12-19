const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { salePrice, salePriceSql } = require('../services/productPricing');
const { pool } = require('../config/db');
const Product = require('../models/Product');
const { body } = require('../middleware/validation');
const originalQuery = pool.query;
afterEach(() => { pool.query = originalQuery; });

test('catalog applies discounts without changing the saved MRP', async () => {
  for (const discount of [null, 0, 10, 55, 12.5]) {
    pool.query = async () => ({ rows: [{ id: 'tee', base_price: '999.00', min_price: '999.00', discount_percent: discount }] });
    const [product] = await Product.findAll();
    assert.equal(product.basePrice, 999);
    assert.equal(product.originalPrice, 999);
    assert.equal(product.price, salePrice(999, discount));
    assert.equal(product.discountPercent, discount);
  }
});

test('discount validation accepts clearing and rejects invalid percentages', () => {
  for (const value of [null, 0, 55, 12.5, 99.99, -1, 100, 10.001, '55', Infinity]) {
    let accepted = false;
    body('product')({ method: 'PUT', body: { discountPercent: value } },
      { status: () => ({ json() {} }) }, () => { accepted = true; });
    assert.equal(accepted, value === null || [0, 55, 12.5, 99.99].includes(value));
  }
});

test('PostgreSQL pricing and migration agree with unit rounding, including variant overrides', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec('CREATE TABLE products (base_price numeric(10,2)); CREATE TABLE product_variants (price numeric(10,2));');
    const migration = readFileSync(path.join(__dirname, '../migrations/030_product_discounts.sql'), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    await db.exec('INSERT INTO products (base_price) VALUES (999); INSERT INTO product_variants VALUES (NULL);');
    for (const percent of [null, 0, 55, 12.5, 99.99]) {
      await db.query('UPDATE products SET discount_percent = $1', [percent]);
      for (const variant of [null, 1499, 0.05]) {
        await db.query('UPDATE product_variants SET price = $1', [variant]);
        const { rows } = await db.query(`SELECT ${salePriceSql} AS price FROM products p CROSS JOIN product_variants pv`);
        assert.equal(Number(rows[0].price), salePrice(variant ?? 999, percent));
      }
    }
    await assert.rejects(db.exec('UPDATE products SET discount_percent = 100'));
    await assert.rejects(db.exec('UPDATE products SET discount_percent = -1'));
  } finally { await db.close(); }
});
