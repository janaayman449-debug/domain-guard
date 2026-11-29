const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const adminService = require('../services/admin.service');
const audit = require('../services/audit.service');
const { runMonitoringJob } = require('../jobs/monitoring.job');
const { runNotificationJob } = require('../jobs/notification.job');
const { runSslJob } = require('../jobs/ssl.job');

exports.overview = asyncHandler(async (_req, res) => success(res, await adminService.overview()));

exports.workspaces = asyncHandler(async (req, res) => {
  const result = await adminService.listWorkspaces(req.query);
  return success(res, { workspaces: result.workspaces }, 200, result.meta);
});

exports.workspace = asyncHandler(async (req, res) => success(res, await adminService.getWorkspace(req.params.id)));

exports.setWorkspaceStatus = asyncHandler(async (req, res) => {
  const workspace = await adminService.setWorkspaceStatus(req.params.id, req.body.status);
  await audit.record(req, {
    workspaceId: workspace.id,
    action: 'workspace.status_changed',
    entityType: 'workspace',
    entityId: workspace.id,
    entityLabel: workspace.name,
    description: `Workspace ${workspace.name} status changed to ${workspace.status}.`,
    metadata: { status: workspace.status },
  });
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
  await audit.record(req, {
    workspaceId: user.workspaceId || null,
    action: 'user.status_changed',
    entityType: 'user',
    entityId: user.id,
    entityLabel: user.name,
    description: `User ${user.name} status changed to ${user.status}.`,
    metadata: { status: user.status },
  });
  return success(res, { user });
});

exports.health = asyncHandler(async (_req, res) => success(res, await adminService.systemHealth()));

exports.reports = asyncHandler(async (_req, res) => success(res, await adminService.platformReport()));

exports.runMonitoring = asyncHandler(async (req, res) => {
  const summary = await runMonitoringJob({ limit: req.body.limit ? Number(req.body.limit) : undefined });
  await audit.record(req, {
    action: 'job.monitoring_run',
    entityType: 'job',
    entityLabel: 'Platform RDAP monitoring',
    description: `Platform RDAP monitoring ran for ${summary.checked} domain(s).`,
    metadata: { checked: summary.checked, succeeded: summary.succeeded, failed: summary.failed },
  });
  return success(res, { summary });
});

exports.runNotifications = asyncHandler(async (req, res) => {
  const summary = await runNotificationJob();
  await audit.record(req, {
    action: 'job.notifications_run',
    entityType: 'job',
    entityLabel: 'Notification sweep',
    description: 'Manual notification sweep completed.',
    metadata: summary,
  });
  return success(res, { summary });
});

exports.runSsl = asyncHandler(async (req, res) => {
  const summary = await runSslJob({ limit: req.body.limit ? Number(req.body.limit) : undefined });
  await audit.record(req, {
    action: 'job.ssl_run',
    entityType: 'job',
    entityLabel: 'Platform TLS monitoring',
    description: `Platform TLS monitoring ran for ${summary.checked} domain(s).`,
    metadata: {
      checked: summary.checked,
      valid: summary.valid,
      expiring: summary.expiring,
      expired: summary.expired,
      invalid: summary.invalid,
      unreachable: summary.unreachable,
    },
  });
  return success(res, { summary });
});
