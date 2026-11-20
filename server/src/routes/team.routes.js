const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/team.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get('/', controller.list);

router.post(
  '/',
  authorize(ROLES.AGENCY_OWNER, ROLES.SUPER_ADMIN),
  body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Name is required'),
  body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be 8-128 characters')
    .matches(/[A-Za-z]/)
    .withMessage('Password must contain a letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain a number'),
  body('role').isIn([ROLES.AGENCY_OWNER, ROLES.STAFF]).withMessage('Role must be agency_owner or staff'),
  body('status').optional().isIn(['Active', 'Inactive']),
  validate,
  controller.create,
);

router.put(
  '/:id',
  authorize(ROLES.AGENCY_OWNER, ROLES.SUPER_ADMIN),
  param('id').isMongoId().withMessage('Invalid member id'),
  body('name').optional().trim().isLength({ min: 2, max: 120 }),
  body('role').optional().isIn([ROLES.AGENCY_OWNER, ROLES.STAFF]),
  body('status').optional().isIn(['Active', 'Inactive']),
  validate,
  controller.update,
);

router.delete(
  '/:id',
  authorize(ROLES.AGENCY_OWNER, ROLES.SUPER_ADMIN),
  param('id').isMongoId().withMessage('Invalid member id'),
  validate,
  controller.remove,
);

module.exports = router;
