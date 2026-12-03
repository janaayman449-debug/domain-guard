const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('../controllers/admin.controller');
const auditController = require('../controllers/audit.controller');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();
router.use(protect, authorize(ROLES.SUPER_ADMIN));

router.get('/overview', controller.overview);
router.get('/system-health', controller.health);
router.get('/reports', controller.reports);

router.get('/workspaces', controller.workspaces);
router.get('/workspaces/:id', param('id').isMongoId(), validate, controller.workspace);
router.patch(
  '/workspaces/:id/status',
  param('id').isMongoId(),
  body('status').isIn(['Active', 'Suspended']).withMessage('status must be Active or Suspended'),
  validate,
  controller.setWorkspaceStatus,
);

router.get('/domains', controller.domains);
router.get(
  '/intelligence/scans',
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('workspaceId').optional().isMongoId(),
  validate,
  controller.intelligenceScans,
);
router.get(
  '/intelligence/scans/:id',
  param('id').isMongoId(),
  validate,
  controller.intelligenceScan,
);
router.get(
  '/intelligence/scans/:id/candidates',
  param('id').isMongoId(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('filter').optional().isIn([
    'registered',
    'unregistered',
    'high-similarity',
    'high-risk',
    'suspicious',
  ]),
  query('q').optional().isString().isLength({ max: 253 }),
  validate,
  controller.intelligenceCandidates,
);
router.get('/users', controller.users);
router.get('/audit-logs', auditController.adminList);
router.get('/audit-actions', auditController.actions);
router.patch(
  '/users/:id/status',
  param('id').isMongoId(),
  body('status').isIn(['Active', 'Inactive']).withMessage('status must be Active or Inactive'),
  validate,
  controller.setUserStatus,
);

router.post(
  '/jobs/monitoring',
  body('limit').optional().isInt({ min: 1, max: 500 }),
  validate,
  controller.runMonitoring,
);
router.post(
  '/jobs/ssl',
  body('limit').optional().isInt({ min: 1, max: 500 }),
  validate,
  controller.runSsl,
);
router.post('/jobs/notifications', controller.runNotifications);

module.exports = router;
