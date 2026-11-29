const express = require('express');
const { param } = require('express-validator');
const controller = require('../controllers/report.controller');
const validate = require('../middleware/validate');
const { protect, resolveWorkspace } = require('../middleware/auth');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get('/domains', controller.allDomains);
router.get('/expiring', controller.expiringDomains);
router.get('/expired', controller.expiredDomains);
router.get('/unknown', controller.unknownDomains);
router.get('/ssl', controller.sslDomains);
router.get('/renewals', controller.renewals);
router.get(
  '/export/:type',
  param('type').isIn(['domains', 'all', 'expiring', 'expired', 'unknown', 'ssl', 'renewals']),
  validate,
  controller.exportCsv,
);

module.exports = router;
