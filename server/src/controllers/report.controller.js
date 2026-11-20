const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const reportService = require('../services/report.service');

function domainHandler(type) {
  return asyncHandler(async (req, res) => {
    const report = await reportService.domainReport(req.workspaceId, type, req.query);
    return success(res, { report }, 200, report.meta);
  });
}

exports.allDomains = domainHandler('all');
exports.expiringDomains = domainHandler('expiring');
exports.expiredDomains = domainHandler('expired');
exports.unknownDomains = domainHandler('unknown');

exports.renewals = asyncHandler(async (req, res) => {
  const report = await reportService.renewalReport(req.workspaceId, req.query);
  return success(res, { report }, 200, report.meta);
});

exports.exportCsv = asyncHandler(async (req, res) => {
  const type = req.params.type || 'domains';
  const file = await reportService.exportCsv(req.workspaceId, type);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(file.csv);
});
