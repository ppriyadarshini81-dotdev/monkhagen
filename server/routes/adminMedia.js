const router = require('express').Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');
const { createLimiter } = require('../middleware/rateLimit');
const library = require('../services/mediaLibraryService');
const uploads = require('../controllers/uploadController');
router.use(authenticate, requireAdmin);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', asyncHandler(async (req, res) => res.json(await library.list(req.query))));
router.post('/folders', asyncHandler(async (req, res) => res.status(201).json(await library.createFolder(req.body))));
router.post('/upload', createLimiter('uploads', { limit: 5, windowMs: 15 * 60000, authenticated: true }),
  (req, _res, next) => { req.libraryUpload = true; next(); }, uploads.receiveUploads, uploads.uploadImages);
module.exports = router;
