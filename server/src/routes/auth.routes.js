const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const passwordRule = body('password')
  .isLength({ min: 8, max: 128 })
  .withMessage('Password must be 8-128 characters')
  .matches(/[A-Za-z]/)
  .withMessage('Password must contain a letter')
  .matches(/[0-9]/)
  .withMessage('Password must contain a number');

router.post(
  '/register',
  authLimiter,
  body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Name is required'),
  body('email').trim().isEmail().withMessage('A valid email is required').normalizeEmail(),
  passwordRule,
  body('workspaceName').trim().isLength({ min: 2, max: 120 }).withMessage('Workspace name is required'),
  body('companyEmail').optional({ checkFalsy: true }).isEmail().withMessage('companyEmail must be valid').normalizeEmail(),
  validate,
  controller.register,
);

router.post(
  '/login',
  authLimiter,
  body('email').trim().isEmail().withMessage('A valid email is required').normalizeEmail(),
  body('password').isString().notEmpty().withMessage('Password is required'),
  validate,
  controller.login,
);

router.post('/refresh', authLimiter, controller.refresh);

router.post('/logout', authLimiter, controller.logout);

router.post('/csrf-bootstrap', authLimiter, controller.csrfBootstrap);

router.get('/me', protect, controller.me);

router.put(
  '/me',
  protect,
  body('name').optional().trim().isLength({ min: 2, max: 120 }),
  body('email').optional().trim().isEmail().withMessage('A valid email is required').normalizeEmail(),
  validate,
  controller.updateProfile,
);

router.put(
  '/password',
  protect,
  body('currentPassword').isString().notEmpty().withMessage('Current password is required'),
  body('newPassword')
    .isLength({ min: 8, max: 128 })
    .withMessage('New password must be 8-128 characters')
    .matches(/[A-Za-z]/)
    .withMessage('New password must contain a letter')
    .matches(/[0-9]/)
    .withMessage('New password must contain a number'),
  validate,
  controller.changePassword,
);

module.exports = router;
