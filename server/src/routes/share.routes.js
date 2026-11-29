const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/share.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

const writeRoles = [ROLES.AGENCY_OWNER, ROLES.STAFF];

router.get(
  '/clients/:clientId',
  param('clientId').isMongoId().withMessage('Invalid client id'),
  validate,
  controller.list,
);
router.post(
  '/clients/:clientId',
  authorize(...writeRoles),
  param('clientId').isMongoId().withMessage('Invalid client id'),
  body('expiresInDays').optional().isInt({ min: 1, max: 365 }),
  validate,
  controller.create,
);
router.delete(
  '/:id',
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('Invalid share id'),
  validate,
  controller.revoke,
);

module.exports = router;
