// Round each unit to paise before calculating cart and order totals.
function salePrice(price, percent, sellingPrice = null, basePrice = price) {
  const originalPaise = Math.round(Number(price) * 100);
  if (sellingPrice != null) {
    const basePaise = Math.round(Number(basePrice) * 100);
    const sellingPaise = Math.round(Number(sellingPrice) * 100);
    if (basePaise > 0) {
      // Apply the exact sale/MRP ratio to variant price overrides. Integer
      // arithmetic preserves paise even at the maximum supported price.
      const denominator = BigInt(basePaise);
      return Number((BigInt(originalPaise) * BigInt(sellingPaise) + denominator / 2n) / denominator) / 100;
    }
  }
  const percentagePoints = Math.round(Number(percent || 0) * 100);
  return Math.round(originalPaise * (10000 - percentagePoints) / 10000) / 100;
}

function discountPercentage(originalPrice, sellingPrice) {
  const original = Math.round(Number(originalPrice) * 100);
  const selling = Math.round(Number(sellingPrice) * 100);
  return original > 0 ? Math.max(0, Math.min(100, Math.round((original - selling) * 10000 / original) / 100)) : 0;
}

function pricingWrite(data) {
  if (data.salePrice !== undefined) {
    if (data.salePrice != null && data.discountPercent != null) {
      throw Object.assign(new Error('Enter a selling price or a discount percentage, not both.'), { status: 400 });
    }
    return { ...data, discountPercent: null };
  }
  return data.discountPercent !== undefined ? { ...data, salePrice: null } : data;
}

// JSON extraction keeps reads compatible while the additive migration rolls out.
const legacyDiscountSql = "COALESCE((to_jsonb(p)->>'discount_percent')::numeric, 0)";
const explicitSaleSql = "(to_jsonb(p)->>'sale_price')::numeric";
const originalPriceSql = 'COALESCE(pv.price, p.base_price)';
const salePriceSql = `CASE WHEN ${explicitSaleSql} IS NOT NULL AND p.base_price > 0
  THEN ROUND(${originalPriceSql} * ${explicitSaleSql} / p.base_price, 2)
  ELSE ROUND(${originalPriceSql} * (100 - ${legacyDiscountSql}) / 100, 2) END`;
const discountSql = `CASE WHEN ${originalPriceSql} > 0
  THEN GREATEST(0, LEAST(100, ROUND((${originalPriceSql} - (${salePriceSql})) * 100 / ${originalPriceSql}, 2))) ELSE 0 END`;

module.exports = { salePrice, salePriceSql, discountSql, discountPercentage, pricingWrite };
