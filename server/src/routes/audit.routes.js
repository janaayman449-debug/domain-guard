const express = require('express');
const { query } = require('express-validator');
const controller = require('../controllers/audit.controller');
const validate = require('../middleware/validate');
const { protect, resolveWorkspace } = require('../middleware/auth');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get(
  '/',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 200 }),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
  validate,
  controller.list,
);
router.get('/actions', controller.actions);

module.exports = router;
