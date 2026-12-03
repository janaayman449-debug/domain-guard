const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('../controllers/intelligence.controller');
const validate = require('../middleware/validate');
const { protect, authorize, resolveWorkspace } = require('../middleware/auth');
const { intelligenceLimiter } = require('../middleware/rateLimit');
const {
  ROLES,
  INTELLIGENCE_SCAN_STATUSES,
} = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

const writeRoles = [ROLES.AGENCY_OWNER, ROLES.STAFF];
const candidateFilters = ['registered', 'unregistered', 'high-similarity', 'high-risk', 'suspicious'];

router.post(
  '/scan',
  intelligenceLimiter,
  authorize(...writeRoles),
  body('domain')
    .trim()
    .notEmpty()
    .withMessage('Enter a domain name to scan')
    .isLength({ max: 253 })
    .withMessage('Domain name is too long'),
  body('maxCandidates').optional().isInt({ min: 1, max: 150 }),
  body('includeTls').optional().isBoolean(),
  validate,
  controller.scan,
);

router.get(
  '/scans',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('status').optional().isIn(INTELLIGENCE_SCAN_STATUSES),
  query('domain').optional().isString().isLength({ max: 253 }),
  query('q').optional().isString().isLength({ max: 253 }),
  validate,
  controller.listScans,
);

router.get(
  '/scans/:id',
  param('id').isMongoId().withMessage('A valid scan id is required'),
  validate,
  controller.getScan,
);

router.post(
  '/scans/:id/rescan',
  intelligenceLimiter,
  authorize(...writeRoles),
  param('id').isMongoId().withMessage('A valid scan id is required'),
  validate,
  controller.rescan,
);

router.get(
  '/scans/:id/candidates',
  param('id').isMongoId().withMessage('A valid scan id is required'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('filter').optional().isIn(candidateFilters),
  query('q').optional().isString().isLength({ max: 253 }),
  validate,
  controller.listCandidates,
);

router.get(
  '/candidates/:id',
  param('id').isMongoId().withMessage('A valid candidate id is required'),
  validate,
  controller.getCandidate,
);

module.exports = router;
