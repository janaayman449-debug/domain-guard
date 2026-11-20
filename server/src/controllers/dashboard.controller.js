const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const dashboardService = require('../services/dashboard.service');

exports.summary = asyncHandler(async (req, res) => {
  const dashboard = await dashboardService.getDashboard(req.workspaceId);
  return success(res, { dashboard, workspace: req.workspace.toJSON() });
});
