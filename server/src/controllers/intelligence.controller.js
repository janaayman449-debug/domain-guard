const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const scanService = require('../services/intelligence/scan.service');
const audit = require('../services/audit.service');

exports.scan = asyncHandler(async (req, res) => {
  const result = await scanService.createScan(req.workspaceId, req.user._id, {
    domain: req.body.domain,
    maxCandidates: req.body.maxCandidates,
    includeTls: req.body.includeTls,
  });
  await audit.record(req, {
    action: 'intelligence.scan_started',
    entityType: 'intelligence_scan',
    entityId: result.scan.id,
    entityLabel: result.scan.domain,
    description: result.duplicate
      ? `Returned the existing running intelligence scan for ${result.scan.domain}.`
      : `Started a domain intelligence scan for ${result.scan.domain}.`,
    metadata: {
      duplicate: result.duplicate,
      candidateCount: result.scan.counts?.candidates || 0,
      includeTls: result.scan.options?.includeTls,
    },
  });
  return success(res, result, result.duplicate ? 200 : 202);
});

exports.listScans = asyncHandler(async (req, res) => {
  const result = await scanService.listScans(req.workspaceId, req.query);
  return success(res, { scans: result.scans }, 200, result.meta);
});

exports.getScan = asyncHandler(async (req, res) => {
  const scan = await scanService.getScan(req.workspaceId, req.params.id);
  return success(res, { scan: scanService.scanDto(scan) });
});

exports.rescan = asyncHandler(async (req, res) => {
  const result = await scanService.rescan(req.workspaceId, req.user._id, req.params.id);
  await audit.record(req, {
    action: 'intelligence.rescan_requested',
    entityType: 'intelligence_scan',
    entityId: result.scan.id,
    entityLabel: result.scan.domain,
    description: result.duplicate
      ? `Returned the existing running intelligence scan for ${result.scan.domain}.`
      : `Re-ran the domain intelligence scan for ${result.scan.domain}.`,
    metadata: { previousScanId: req.params.id, duplicate: result.duplicate },
  });
  return success(res, result, result.duplicate ? 200 : 202);
});

exports.listCandidates = asyncHandler(async (req, res) => {
  const result = await scanService.listCandidates(req.workspaceId, req.params.id, req.query);
  return success(res, { candidates: result.candidates }, 200, result.meta);
});

exports.getCandidate = asyncHandler(async (req, res) => {
  const candidate = await scanService.getCandidate(req.workspaceId, req.params.id);
  return success(res, { candidate: scanService.candidateDto(candidate) });
});
