const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('../controllers/public.controller');
const validate = require('../middleware/validate');
const { publicLookupLimiter, publicScanLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const domainRule = (source) =>
  source('domain')
    .trim()
    .notEmpty()
    .withMessage('Enter a domain name')
    .isLength({ max: 253 })
    .withMessage('Domain name is too long');

router.get(
  '/domain-lookup',
  publicLookupLimiter,
  domainRule(query),
  validate,
  controller.domainLookup,
);

router.post(
  '/intelligence/scan',
  publicScanLimiter,
  domainRule(body),
  body('maxCandidates').optional().isInt({ min: 1, max: 20 }),
  body('includeTls').optional().isBoolean(),
  validate,
  controller.startIntelligenceScan,
);

router.get(
  '/intelligence/scans/:id',
  param('id').isUUID().withMessage('A valid public scan id is required'),
  validate,
  controller.getIntelligenceScan,
);

module.exports = router;
