const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/renewal.controller');
const validate = require('../middleware/validate');
const { protect, resolveWorkspace } = require('../middleware/auth');
const { RENEWAL_STATUSES } = require('../utils/constants');

const router = express.Router();
router.use(protect, resolveWorkspace);

router.get('/', controller.list);
router.get('/:domainId/history', param('domainId').isMongoId(), validate, controller.history);

router.put(
  '/:domainId',
  param('domainId').isMongoId().withMessage('Invalid domain id'),
  body('status').isIn(RENEWAL_STATUSES).withMessage('Invalid renewal status'),
  body('note').optional({ checkFalsy: true }).trim().isLength({ max: 4000 }),
  body('newExpirationDate')
    .optional({ nullable: true })
    .custom((value) => value === null || !Number.isNaN(new Date(value).getTime()))
    .withMessage('newExpirationDate must be a valid date'),
  validate,
  controller.transition,
);

router.patch(
  '/:domainId/note',
  param('domainId').isMongoId().withMessage('Invalid domain id'),
  body('note').trim().isLength({ min: 1, max: 4000 }).withMessage('Note is required'),
  validate,
  controller.addNote,
);

module.exports = router;
