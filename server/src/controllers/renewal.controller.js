const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const renewalService = require('../services/renewal.service');
const audit = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await renewalService.listRenewals(req.workspaceId, req.query);
  const stats = await renewalService.renewalStats(req.workspaceId);
  return success(res, { renewals: result.renewals, stats: stats.byStatus }, 200, result.meta);
});

exports.history = asyncHandler(async (req, res) => {
  const result = await renewalService.getRenewalHistory(req.workspaceId, req.params.domainId);
  return success(res, result);
});

exports.transition = asyncHandler(async (req, res) => {
  const result = await renewalService.transitionRenewal(
    req.workspaceId,
    req.params.domainId,
    req.body,
    req.user,
  );
  await audit.record(req, {
    action: 'renewal.updated',
    entityType: 'domain',
    entityId: result.domain.id,
    entityLabel: result.domain.name,
    description: `Renewal workflow for ${result.domain.name} moved to ${req.body.status}.`,
    metadata: {
      status: req.body.status,
      newExpirationDate: req.body.newExpirationDate || null,
    },
  });
  return success(res, result);
});

exports.addNote = asyncHandler(async (req, res) => {
  const result = await renewalService.addRenewalNote(
    req.workspaceId,
    req.params.domainId,
    req.body.note,
    req.user,
  );
  await audit.record(req, {
    action: 'renewal.updated',
    entityType: 'domain',
    entityId: result.domain.id,
    entityLabel: result.domain.name,
    description: `Renewal note added to ${result.domain.name}.`,
    metadata: { noteAdded: true },
  });
  return success(res, result);
});
