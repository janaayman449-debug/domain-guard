const MonitoringCheck = require('../models/MonitoringCheck');
const SslCheck = require('../models/SslCheck');
const RenewalRecord = require('../models/RenewalRecord');
const asyncHandler = require('../utils/asyncHandler');
const { success, failure } = require('../utils/apiResponse');
const { serialize } = require('../utils/serialize');
const domainService = require('../services/domain.service');
const monitoringService = require('../services/monitoring.service');
const sslMonitoringService = require('../services/ssl-monitoring.service');
const importService = require('../services/import.service');
const audit = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await domainService.listDomains(req.workspaceId, req.query);
  return success(res, { domains: result.domains }, 200, result.meta);
});

exports.create = asyncHandler(async (req, res) => {
  const domain = await domainService.createDomain(req.workspaceId, req.body, req.user);
  await audit.record(req, {
    action: 'domain.created',
    entityType: 'domain',
    entityId: domain.id,
    entityLabel: domain.name,
    description: `Domain ${domain.name} added to the portfolio.`,
    metadata: { clientId: domain.clientId, expirationDate: domain.expirationDate },
  });
  return success(res, { domain }, 201);
});

exports.get = asyncHandler(async (req, res) => {
  const domain = await domainService.getDomain(req.workspaceId, req.params.id);
  const [checks, sslChecks, renewals] = await Promise.all([
    MonitoringCheck.find({ workspaceId: req.workspaceId, domainId: domain._id }).sort({ checkedAt: -1 }).limit(10),
    SslCheck.find({ workspaceId: req.workspaceId, domainId: domain._id }).sort({ checkedAt: -1 }).limit(10),
    RenewalRecord.find({ workspaceId: req.workspaceId, domainId: domain._id }).sort({ createdAt: -1 }).limit(10),
  ]);
  return success(res, {
    domain: domainService.domainDto(domain),
    recentMonitoring: checks.map((check) => serialize(check.toObject())),
    recentSslChecks: sslChecks.map((check) => serialize(check.toObject())),
    renewalHistory: renewals.map((record) => serialize(record.toObject())),
  });
});

exports.importDomains = asyncHandler(async (req, res) => {
  const result = await importService.importDomains(req.workspaceId, req.body, req.user);
  await audit.record(req, {
    action: 'domain.imported',
    entityType: 'domain',
    entityLabel: 'Bulk domain import',
    description: `Bulk import processed ${result.summary.total} row(s).`,
    metadata: result.summary,
  });
  return success(res, result, 201);
});

exports.update = asyncHandler(async (req, res) => {
  const domain = await domainService.updateDomain(req.workspaceId, req.params.id, req.body, req.user);
  const dto = domainService.domainDto(domain);
  await audit.record(req, {
    action: 'domain.updated',
    entityType: 'domain',
    entityId: dto.id,
    entityLabel: dto.name,
    description: `Domain ${dto.name} updated.`,
    metadata: { fields: Object.keys(req.body || {}) },
  });
  return success(res, { domain: dto });
});

exports.updateExpiry = asyncHandler(async (req, res) => {
  const domain = await domainService.updateManualExpiry(
    req.workspaceId,
    req.params.id,
    req.body.expirationDate,
    req.user,
  );
  const dto = domainService.domainDto(domain);
  await audit.record(req, {
    action: 'domain.expiry_updated',
    entityType: 'domain',
    entityId: dto.id,
    entityLabel: dto.name,
    description: `Expiry date for ${dto.name} set manually.`,
    metadata: { expirationDate: dto.expirationDate, source: dto.expirationSource },
  });
  return success(res, {
    domain: dto,
    message: 'Expiry date saved. Manual dates remain unverified until a successful RDAP check confirms them.',
  });
});

exports.remove = asyncHandler(async (req, res) => {
  const domain = await domainService.deleteDomain(req.workspaceId, req.params.id);
  await audit.record(req, {
    action: 'domain.deleted',
    entityType: 'domain',
    entityId: domain._id,
    entityLabel: domain.name,
    description: `Domain ${domain.name} and its history were deleted.`,
  });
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

  await audit.record(req, {
    action: 'domain.checked',
    entityType: 'domain',
    entityId: payload.domain.id,
    entityLabel: payload.domain.name,
    description: `Live RDAP check for ${payload.domain.name}: ${result.outcome}.`,
    metadata: { outcome: result.outcome, errorCode: result.errorCode || '' },
  });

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
  await audit.record(req, {
    action: 'domain.bulk_checked',
    entityType: 'domain',
    entityLabel: 'Bulk RDAP check',
    description: `Bulk RDAP check completed for ${summary.checked} domain(s).`,
    metadata: {
      checked: summary.checked,
      succeeded: summary.succeeded,
      failed: summary.failed,
      noExpiry: summary.noExpiry,
    },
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

exports.checkSslOne = asyncHandler(async (req, res) => {
  const result = await sslMonitoringService.checkSslByDomainId(req.workspaceId, req.params.id, {
    userId: req.user._id,
    trigger: 'manual',
  });
  const dto = domainService.domainDto(result.domain);
  await audit.record(req, {
    action: 'domain.ssl_checked',
    entityType: 'domain',
    entityId: dto.id,
    entityLabel: dto.name,
    description: `TLS certificate check for ${dto.name}: ${result.status}.`,
    metadata: { status: result.status, outcome: result.outcome, errorCode: result.errorCode },
  });
  return success(res, {
    domain: dto,
    check: serialize(result.check.toObject()),
    status: result.status,
    outcome: result.outcome,
    message: result.message,
  });
});

exports.checkSslAll = asyncHandler(async (req, res) => {
  const summary = await sslMonitoringService.checkAllSsl(req.workspaceId, {
    userId: req.user._id,
    trigger: 'bulk',
    includeResults: true,
    limit: 500,
  });
  await audit.record(req, {
    action: 'domain.ssl_bulk_checked',
    entityType: 'domain',
    entityLabel: 'Bulk TLS check',
    description: `Bulk TLS check completed for ${summary.checked} domain(s).`,
    metadata: {
      checked: summary.checked,
      valid: summary.valid,
      expiring: summary.expiring,
      expired: summary.expired,
      invalid: summary.invalid,
      unreachable: summary.unreachable,
    },
  });
  return success(res, {
    ...summary,
    message:
      'Bulk TLS checks completed. Each certificate status is based on a real handshake; unreachable hosts are reported individually.',
  });
});

exports.sslChecks = asyncHandler(async (req, res) => {
  const result = await domainService.listSslChecks(req.workspaceId, {
    ...req.query,
    domainId: req.params.id,
  });
  return success(res, { checks: result.checks }, 200, result.meta);
});
