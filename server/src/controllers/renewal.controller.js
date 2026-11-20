const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const renewalService = require('../services/renewal.service');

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
  return success(res, result);
});

exports.addNote = asyncHandler(async (req, res) => {
  const result = await renewalService.addRenewalNote(
    req.workspaceId,
    req.params.domainId,
    req.body.note,
    req.user,
  );
  return success(res, result);
});
