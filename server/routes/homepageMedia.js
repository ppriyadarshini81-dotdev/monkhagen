const router = require('express').Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const controller = require('../controllers/homepageMediaController');

router.get('/', controller.get);
router.get('/street-tested', require('../middleware/asyncHandler')(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await require('../services/streetTestedLinks').getFeed());
}));
router.get('/street-tested/admin', authenticate, requireAdmin, require('../middleware/asyncHandler')(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await require('../services/streetTestedLinks').getFeed(true));
}));
router.put('/street-tested/link', authenticate, requireAdmin, require('../middleware/asyncHandler')(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await require('../services/streetTestedLinks').saveLink(req.body));
}));
router.put('/', authenticate, requireAdmin, controller.save);
module.exports = router;
