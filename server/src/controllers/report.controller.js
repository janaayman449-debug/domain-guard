const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const reportService = require('../services/report.service');
const audit = require('../services/audit.service');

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
exports.sslDomains = domainHandler('ssl');

exports.renewals = asyncHandler(async (req, res) => {
  const report = await reportService.renewalReport(req.workspaceId, req.query);
  return success(res, { report }, 200, report.meta);
});

exports.exportCsv = asyncHandler(async (req, res) => {
  const type = req.params.type || 'domains';
  const file = await reportService.exportCsv(req.workspaceId, type);
  await audit.record(req, {
    action: 'report.exported',
    entityType: 'report',
    entityLabel: file.filename,
    description: `CSV report exported (${type}).`,
    metadata: { type, filename: file.filename },
  });
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(file.csv);
});
