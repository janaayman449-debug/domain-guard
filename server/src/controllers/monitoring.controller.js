const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const domainService = require('../services/domain.service');
const monitoringService = require('../services/monitoring.service');

exports.checks = asyncHandler(async (req, res) => {
  const result = await domainService.listChecks(req.workspaceId, req.query);
  return success(res, { checks: result.checks }, 200, result.meta);
});

exports.checkDomain = asyncHandler(async (req, res) => {
  const result = await monitoringService.checkDomainById(req.workspaceId, req.params.domainId, {
    userId: req.user._id,
    trigger: 'manual',
  });
  const { failure } = require('../utils/apiResponse');
  if (!result.ok) {
    return failure(res, 502, result.message, {
      code: result.errorCode || 'MONITORING_CHECK_FAILED',
      data: { check: result.check, domainId: String(result.domain._id), outcome: result.outcome },
      requestId: req.id,
    });
  }
  return success(res, {
    outcome: result.outcome,
    message: result.message,
    check: result.check,
    domain: domainService.domainDto(result.domain),
  });
});
