const PREPAID_CODE = 'MONKHAGEN5';
const PREPAID_PERCENT = 5;

function validPaise(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function prepaidOffer(subtotalPaise) {
  if (!validPaise(subtotalPaise)) throw new Error('Offer subtotal is invalid.');
  const discountPaise = Math.min(subtotalPaise, Math.round(subtotalPaise * PREPAID_PERCENT / 100));
  return {
    code: PREPAID_CODE,
    discountPercent: PREPAID_PERCENT,
    eligible: true,
    discountPaise,
    totalPaise: subtotalPaise - discountPaise
  };
}

function publicOffer(offer) {
  return {
    code: offer.code,
    discountPercent: offer.discountPercent,
    eligible: offer.eligible,
    eligibilityVerified: true,
    discountAmount: offer.discountPaise / 100,
    totalAmount: offer.totalPaise / 100
  };
}

module.exports = { prepaidOffer, publicOffer, PREPAID_CODE, PREPAID_PERCENT };
