const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/workspace.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get('/', controller.current);
router.patch(
  '/',
  authorize(ROLES.AGENCY_OWNER),
  body('name').optional().trim().isLength({ min: 2, max: 120 }),
  body('ownerName').optional().trim().isLength({ min: 2, max: 120 }),
  body('email').optional({ checkFalsy: true }).trim().isEmail().normalizeEmail(),
  body('whatsappNumber')
    .optional({ nullable: true })
    .custom((value) => {
      if (value === null || value === '') return true;
      const digits = String(value).replace(/[\s().-]/g, '');
      return /^\+?[1-9]\d{7,14}$/.test(digits);
    })
    .withMessage('whatsappNumber must be an international number, for example +201234567890'),
  body('emailNotificationsEnabled').optional().isBoolean(),
  body('whatsappNotificationsEnabled').optional().isBoolean(),
  validate,
  controller.update,
);

module.exports = router;
