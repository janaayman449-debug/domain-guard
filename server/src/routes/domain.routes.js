const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('../controllers/domain.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { monitoringLimiter } = require('../middleware/rateLimit');
const { ROLES, RENEWAL_STATUSES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

const writeRoles = [ROLES.AGENCY_OWNER, ROLES.STAFF];
const dateRule = (field) =>
  body(field)
    .optional({ nullable: true })
    .custom((value) => value === null || value === '' || !Number.isNaN(new Date(value).getTime()))
    .withMessage(`${field} must be a valid date`);

router.get(
  '/',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('domainStatus').optional().isString(),
  query('monitoringStatus').optional().isIn(['Healthy', 'Warning', 'Failed', 'Pending']),
  query('renewalStatus').optional().isIn(RENEWAL_STATUSES),
  query('clientId').optional().isMongoId(),
  query('expiringWithinDays').optional().isInt({ min: 0, max: 3650 }),
  validate,
  controller.list,
);

router.post(
  '/',
  authorize(...writeRoles),
  body('name').trim().notEmpty().withMessage('Domain name is required').isLength({ max: 253 }),
  body('clientId').isMongoId().withMessage('A valid clientId is required'),
  body('registrar').optional({ checkFalsy: true }).trim().isLength({ max: 200 }),
  dateRule('expirationDate'),
  body('renewalStatus').optional().isIn(RENEWAL_STATUSES),
  body('renewalNotes').optional({ checkFalsy: true }).trim().isLength({ max: 4000 }),
  validate,
  controller.create,
);

router.post('/check-all', monitoringLimiter, authorize(...writeRoles), controller.checkAll);

router.get('/:id', param('id').isMongoId().withMessage('Invalid domain id'), validate, controller.get);

router.put(
  '/:id',
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('Invalid domain id'),
  body('name').optional().trim().notEmpty().isLength({ max: 253 }),
  body('clientId').optional().isMongoId(),
  body('registrar').optional({ checkFalsy: true }).trim().isLength({ max: 200 }),
  dateRule('expirationDate'),
  body('renewalNotes').optional({ checkFalsy: true }).trim().isLength({ max: 4000 }),
  validate,
  controller.update,
);

router.patch(
  '/:id/expiry',
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('Invalid domain id'),
  body('expirationDate')
    .custom((value) => value === null || value === '' || !Number.isNaN(new Date(value).getTime()))
    .withMessage('expirationDate must be a valid date or null'),
  validate,
  controller.updateExpiry,
);

router.get(
  '/:id/checks',
  param('id').isMongoId().withMessage('Invalid domain id'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 200 }),
  validate,
  controller.checks,
);

router.post(
  '/:id/check',
  monitoringLimiter,
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('Invalid domain id'),
  validate,
  controller.checkOne,
);

router.delete(
  '/:id',
  authorize(ROLES.AGENCY_OWNER),
  param('id').isMongoId().withMessage('Invalid domain id'),
  validate,
  controller.remove,
);

module.exports = router;
