const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const publicIntelligence = require('../services/public-intelligence.service');

exports.domainLookup = asyncHandler(async (req, res) => {
  const lookup = await publicIntelligence.lookupPublicDomain(req.query.domain);
  return success(res, { lookup });
});

exports.startIntelligenceScan = asyncHandler(async (req, res) => {
  const scan = publicIntelligence.startPublicScan(req.body);
  return success(res, { scan }, 202);
});

exports.getIntelligenceScan = asyncHandler(async (req, res) => {
  const result = publicIntelligence.getPublicScan(req.params.id);
  res.set('Cache-Control', 'no-store');
  return success(res, result);
});
