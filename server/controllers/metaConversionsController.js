const { metaConversions } = require('../services/metaConversions');
const asyncHandler = require('../middleware/asyncHandler');
const { metaRequestContext } = require('../services/metaRequestContext');

exports.addToCart = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.user && req.user.role !== 'customer') return res.set('X-Meta-Delivery', 'excluded').sendStatus(204);
  if (req.get('DNT') === '1' || req.get('Sec-GPC') === '1') return res.set('X-Meta-Delivery', 'privacy_blocked').sendStatus(204);
  const result = await metaConversions.send(req.body, req.get('User-Agent'), metaRequestContext(req));
  // Distinguish delivery outcomes in DevTools without returning provider details.
  res.set('X-Meta-Delivery', result.status);
  if (result.status === 'invalid') return res.status(400).json({ message: 'Invalid analytics event.' });
  if (result.status === 'unavailable') return res.status(503).json({ message: 'Analytics temporarily unavailable.' });
  // Disabled, rejected and nonconsenting events never interfere with shopping.
  return res.sendStatus(204);
});
