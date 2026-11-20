const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const adminService = require('../services/admin.service');
const { runMonitoringJob } = require('../jobs/monitoring.job');
const { runNotificationJob } = require('../jobs/notification.job');

exports.overview = asyncHandler(async (_req, res) => success(res, await adminService.overview()));

exports.workspaces = asyncHandler(async (req, res) => {
  const result = await adminService.listWorkspaces(req.query);
  return success(res, { workspaces: result.workspaces }, 200, result.meta);
});

exports.workspace = asyncHandler(async (req, res) => success(res, await adminService.getWorkspace(req.params.id)));

exports.setWorkspaceStatus = asyncHandler(async (req, res) => {
  const workspace = await adminService.setWorkspaceStatus(req.params.id, req.body.status);
  return success(res, { workspace });
});

exports.users = asyncHandler(async (req, res) => {
  const result = await adminService.listUsers(req.query);
  return success(res, { users: result.users }, 200, result.meta);
});

exports.domains = asyncHandler(async (req, res) => {
  const result = await adminService.listAllDomains(req.query);
  return success(res, { domains: result.domains }, 200, result.meta);
});

exports.setUserStatus = asyncHandler(async (req, res) => {
  const user = await adminService.setUserStatus(req.params.id, req.body.status, req.user);
  return success(res, { user });
});

exports.health = asyncHandler(async (_req, res) => success(res, await adminService.systemHealth()));

exports.reports = asyncHandler(async (_req, res) => success(res, await adminService.platformReport()));

exports.runMonitoring = asyncHandler(async (req, res) => {
  const summary = await runMonitoringJob({ limit: req.body.limit ? Number(req.body.limit) : undefined });
  return success(res, { summary });
});

exports.runNotifications = asyncHandler(async (_req, res) => {
  const summary = await runNotificationJob();
  return success(res, { summary });
});
