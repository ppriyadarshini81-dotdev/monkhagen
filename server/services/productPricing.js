// Round each unit to paise before calculating cart and order totals.
function salePrice(price, percent) {
  const originalPaise = Math.round(Number(price) * 100);
  const percentagePoints = Math.round(Number(percent || 0) * 100);
  return Math.round(originalPaise * (10000 - percentagePoints) / 10000) / 100;
}

// JSON extraction keeps reads compatible while the additive migration rolls out.
const discountSql = "COALESCE((to_jsonb(p)->>'discount_percent')::numeric, 0)";
const salePriceSql = `ROUND(COALESCE(pv.price, p.base_price) * (100 - ${discountSql}) / 100, 2)`;

module.exports = { salePrice, salePriceSql, discountSql };
