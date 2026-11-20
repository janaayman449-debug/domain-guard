const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('../controllers/client.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

const writeRoles = [ROLES.AGENCY_OWNER, ROLES.STAFF];

router.get(
  '/',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate,
  controller.list,
);

router.post(
  '/',
  authorize(...writeRoles),
  body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Client name is required'),
  body('company').trim().isLength({ min: 2, max: 160 }).withMessage('Company is required'),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Email must be valid').normalizeEmail(),
  body('phone').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
  body('notes').optional({ checkFalsy: true }).trim().isLength({ max: 4000 }),
  validate,
  controller.create,
);

router.get('/:id', param('id').isMongoId().withMessage('Invalid client id'), validate, controller.get);

router.put(
  '/:id',
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('Invalid client id'),
  body('name').optional().trim().isLength({ min: 2, max: 120 }),
  body('company').optional().trim().isLength({ min: 2, max: 160 }),
  body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Email must be valid').normalizeEmail(),
  body('phone').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
  body('notes').optional({ checkFalsy: true }).trim().isLength({ max: 4000 }),
  validate,
  controller.update,
);

router.delete(
  '/:id',
  authorize(ROLES.AGENCY_OWNER),
  param('id').isMongoId().withMessage('Invalid client id'),
  query('cascade').optional().isBoolean(),
  validate,
  controller.remove,
);

module.exports = router;
