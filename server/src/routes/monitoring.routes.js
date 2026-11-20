const express = require('express');
const { param, query } = require('express-validator');
const controller = require('../controllers/monitoring.controller');
const validate = require('../middleware/validate');
const { protect, resolveWorkspace } = require('../middleware/auth');
const { monitoringLimiter } = require('../middleware/rateLimit');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get(
  '/checks',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 200 }),
  query('domainId').optional().isMongoId(),
  query('outcome').optional().isIn(['success', 'failed', 'no_expiry']),
  validate,
  controller.checks,
);

router.post(
  '/check/:domainId',
  monitoringLimiter,
  param('domainId').isMongoId().withMessage('Invalid domain id'),
  validate,
  controller.checkDomain,
);

module.exports = router;
