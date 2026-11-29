const express = require('express');
const { param, query } = require('express-validator');
const controller = require('../controllers/notification.controller');
const validate = require('../middleware/validate');
const { protect, resolveWorkspace, authorize } = require('../middleware/auth');
const { deliveryLimiter } = require('../middleware/rateLimit');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get(
  '/',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('unread').optional().isBoolean(),
  validate,
  controller.list,
);

router.post(
  '/test',
  deliveryLimiter,
  authorize(ROLES.AGENCY_OWNER, ROLES.SUPER_ADMIN),
  controller.testDelivery,
);

router.put(
  '/:id/read',
  param('id').isMongoId().withMessage('Invalid notification id'),
  validate,
  controller.markRead,
);

router.put('/read-all', controller.markAllRead);

router.delete(
  '/:id',
  param('id').isMongoId().withMessage('Invalid notification id'),
  validate,
  controller.remove,
);

module.exports = router;
