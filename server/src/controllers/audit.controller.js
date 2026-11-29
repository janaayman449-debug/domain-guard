const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const auditService = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await auditService.listAuditLogs({
    workspaceId: req.workspaceId,
    query: req.query,
  });
  return success(res, { logs: result.logs }, 200, result.meta);
});

exports.adminList = asyncHandler(async (req, res) => {
  const result = await auditService.listAuditLogs({ query: req.query });
  return success(res, { logs: result.logs }, 200, result.meta);
});

exports.actions = asyncHandler(async (_req, res) => {
  return success(res, { actions: await auditService.actions() });
});
