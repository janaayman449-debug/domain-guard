const MonitoringCheck = require('../models/MonitoringCheck');
const RenewalRecord = require('../models/RenewalRecord');
const asyncHandler = require('../utils/asyncHandler');
const { success, failure } = require('../utils/apiResponse');
const { serialize } = require('../utils/serialize');
const domainService = require('../services/domain.service');
const monitoringService = require('../services/monitoring.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await domainService.listDomains(req.workspaceId, req.query);
  return success(res, { domains: result.domains }, 200, result.meta);
});

exports.create = asyncHandler(async (req, res) => {
  const domain = await domainService.createDomain(req.workspaceId, req.body, req.user);
  return success(res, { domain }, 201);
});

exports.get = asyncHandler(async (req, res) => {
  const domain = await domainService.getDomain(req.workspaceId, req.params.id);
  const [checks, renewals] = await Promise.all([
    MonitoringCheck.find({ workspaceId: req.workspaceId, domainId: domain._id }).sort({ checkedAt: -1 }).limit(10),
    RenewalRecord.find({ workspaceId: req.workspaceId, domainId: domain._id }).sort({ createdAt: -1 }).limit(10),
  ]);
  return success(res, {
    domain: domainService.domainDto(domain),
    recentMonitoring: checks.map((check) => serialize(check.toObject())),
    renewalHistory: renewals.map((record) => serialize(record.toObject())),
  });
});

exports.update = asyncHandler(async (req, res) => {
  const domain = await domainService.updateDomain(req.workspaceId, req.params.id, req.body, req.user);
  return success(res, { domain: domainService.domainDto(domain) });
});

exports.updateExpiry = asyncHandler(async (req, res) => {
  const domain = await domainService.updateManualExpiry(
    req.workspaceId,
    req.params.id,
    req.body.expirationDate,
    req.user,
  );
  return success(res, {
    domain: domainService.domainDto(domain),
    message: 'Expiry date saved. Manual dates remain unverified until a successful RDAP check confirms them.',
  });
});

exports.remove = asyncHandler(async (req, res) => {
  await domainService.deleteDomain(req.workspaceId, req.params.id);
  return success(res, { message: 'Domain deleted' });
});

exports.checkOne = asyncHandler(async (req, res) => {
  const result = await monitoringService.checkDomainById(req.workspaceId, req.params.id, {
    userId: req.user._id,
    trigger: 'manual',
  });
  const payload = {
    domain: domainService.domainDto(result.domain),
    check: serialize(result.check.toObject()),
    outcome: result.outcome,
    message: result.message,
  };

  if (!result.ok) {
    return failure(res, result.errorCode === 'RDAP_RATE_LIMITED' ? 503 : 502, result.message, {
      code: result.errorCode || 'MONITORING_CHECK_FAILED',
      data: payload,
      requestId: req.id,
    });
  }
  return success(res, payload);
});

exports.checkAll = asyncHandler(async (req, res) => {
  const summary = await monitoringService.checkAllDomains(req.workspaceId, {
    userId: req.user._id,
    trigger: 'bulk',
    includeResults: true,
    limit: 500,
  });
  return success(res, {
    ...summary,
    message: 'Bulk RDAP checks completed. Failures are reported individually and no expiry dates were invented.',
  });
});

exports.checks = asyncHandler(async (req, res) => {
  const result = await domainService.listChecks(req.workspaceId, {
    ...req.query,
    domainId: req.params.id,
  });
  return success(res, { checks: result.checks }, 200, result.meta);
});
