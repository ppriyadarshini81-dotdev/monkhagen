const { pool } = require('../config/db');
const media = require('./streetTestedService');
const { salePrice, discountPercentage } = require('./productPricing');

async function getFeed(admin = false) {
  const [{ images }, { rows }] = await Promise.all([media.getImages(), pool.query(`
    SELECT links.key AS src, p.id, p.name, p.slug, p.base_price, p.discount_percent,
      (to_jsonb(p)->>'sale_price')::numeric AS sale_price,
      (SELECT MIN(COALESCE(v.price, p.base_price)) FROM product_variants v
        WHERE v.product_id = p.id AND v.is_active = TRUE) AS variant_price,
      (SELECT image_url FROM product_images WHERE product_id = p.id
        ORDER BY is_primary DESC, display_order, created_at LIMIT 1) AS image
    FROM homepage_media h CROSS JOIN LATERAL jsonb_each_text(h.street_tested_links) links
    JOIN products p ON p.id::text = links.value JOIN categories c ON c.id = p.category_id
    WHERE h.id = TRUE ${admin ? '' : 'AND p.is_active = TRUE AND c.is_active = TRUE'}`)]);
  const products = new Map(rows.map(row => {
    const originalPrice = Number(row.variant_price ?? row.base_price);
    const price = salePrice(originalPrice, row.discount_percent, row.sale_price, row.base_price);
    return [row.src, { id: row.id, name: row.name, slug: row.slug, image: row.image,
      originalPrice, price,
      discountPercent: row.sale_price == null && row.discount_percent == null ? null : discountPercentage(originalPrice, price) }];
  }));
  return { images: images.map(image => ({ ...image, product: products.get(image.src) || null })) };
}

async function saveLink(body) {
  if (!body || typeof body.src !== 'string' || body.src.length > 2048 ||
      (body.productId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.productId || ''))) {
    throw Object.assign(new Error('Select a street style image and product.'), { status: 400 });
  }
  const { images } = await media.getImages();
  if (!images.some(image => image.src === body.src)) throw Object.assign(new Error('This image is no longer in STREET TESTED. Refresh the images.'), { status: 400 });
  if (body.productId !== null) {
    const { rows } = await pool.query('SELECT id FROM products WHERE id = $1 AND is_active = TRUE', [body.productId]);
    if (!rows.length) throw Object.assign(new Error('Select an active product.'), { status: 400 });
  }
  const { rowCount } = body.productId === null
    ? await pool.query('UPDATE homepage_media SET street_tested_links = street_tested_links - $1::text WHERE id = TRUE', [body.src])
    : await pool.query(`UPDATE homepage_media SET street_tested_links = jsonb_set(street_tested_links, ARRAY[$1]::text[], to_jsonb($2::text), TRUE)
        WHERE id = TRUE`, [body.src, body.productId]);
  if (!rowCount) throw Object.assign(new Error('Initialize homepage media before saving image links.'), { status: 503 });
  return { saved: true };
}

module.exports = { getFeed, saveLink };
