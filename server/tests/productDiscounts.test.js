const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { salePrice, salePriceSql, discountSql, discountPercentage, pricingWrite } = require('../services/productPricing');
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

test('an entered selling price stays exact while the displayed discount is rounded separately', async () => {
  pool.query = async () => ({ rows: [{ id: 'tee', base_price: '1499.00', sale_price: '999.00', discount_percent: null }] });
  const [product] = await Product.findAll();
  assert.equal(product.basePrice, 1499);
  assert.equal(product.originalPrice, 1499);
  assert.equal(product.salePrice, 999);
  assert.equal(product.price, 999);
  assert.equal(product.discountPercent, 33.36);
  assert.notEqual(salePrice(1499, 33.36), product.price);
  assert.equal(salePrice(1499, null, 999, 1499), 999);
  assert.equal(discountPercentage(0, 0), 0);
});

test('selling-price validation accepts clearing and rejects invalid, conflicting or above-MRP inputs', () => {
  for (const [fields, expected] of [
    [{ basePrice: 1499, salePrice: 999 }, true], [{ basePrice: 1499, salePrice: 999.95 }, true],
    [{ basePrice: 1499, salePrice: 1499 }, true], [{ salePrice: null }, true],
    [{ basePrice: 1499, salePrice: 1500 }, false], [{ salePrice: 0 }, false], [{ salePrice: -1 }, false],
    [{ salePrice: 999.999 }, false], [{ salePrice: '999' }, false], [{ salePrice: Infinity }, false],
    [{ salePrice: 999, discountPercent: 20 }, false]
  ]) {
    let accepted = false;
    body('product')({ method: 'PUT', body: fields }, { status: () => ({ json() {} }) }, () => { accepted = true; });
    assert.equal(accepted, expected, JSON.stringify(fields));
  }
  assert.deepEqual(pricingWrite({ salePrice: 999 }), { salePrice: 999, discountPercent: null });
  assert.deepEqual(pricingWrite({ salePrice: null }), { salePrice: null, discountPercent: null });
  assert.deepEqual(pricingWrite({ discountPercent: 20 }), { discountPercent: 20, salePrice: null });
  assert.throws(() => pricingWrite({ salePrice: 999, discountPercent: 20 }), error => error.status === 400);
});

test('selling-price migration, variant SQL, cart discount percentages and unit rounding agree', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec('CREATE TABLE products (base_price numeric(10,2)); CREATE TABLE product_variants (price numeric(10,2));');
    await db.exec(readFileSync(path.join(__dirname, '../migrations/030_product_discounts.sql'), 'utf8'));
    const migration = readFileSync(path.join(__dirname, '../migrations/032_product_sale_prices.sql'), 'utf8');
    await db.exec(migration); await db.exec(migration);
    await db.exec('INSERT INTO products (base_price) VALUES (1499); INSERT INTO product_variants VALUES (NULL);');
    for (const [mrp, selling] of [[1499, 999], [999, 699.95], [1000000, 999999.99], [1499, 1499]]) {
      await db.query('UPDATE products SET base_price = $1, sale_price = $2', [mrp, selling]);
      for (const variant of [null, 1799, 0.05, 1000000]) {
        await db.query('UPDATE product_variants SET price = $1', [variant]);
        const { rows } = await db.query(`SELECT ${salePriceSql} AS price, ${discountSql} AS discount FROM products p CROSS JOIN product_variants pv`);
        const expected = salePrice(variant ?? mrp, null, selling, mrp);
        assert.equal(Number(rows[0].price), expected);
        assert.equal(Number(rows[0].discount), discountPercentage(variant ?? mrp, expected));
      }
    }
    await assert.rejects(db.exec('UPDATE products SET sale_price = 0'));
    await assert.rejects(db.exec('UPDATE products SET sale_price = base_price + 1'));
    await db.exec('UPDATE products SET sale_price = NULL, discount_percent = 30');
    const { rows } = await db.query(`SELECT ${salePriceSql} AS price FROM products p CROSS JOIN product_variants pv`);
    assert.equal(Number(rows[0].price), 700000);
  } finally { await db.close(); }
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
