const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const config = require('../config/env');
const shareService = require('../services/share.service');
const audit = require('../services/audit.service');

exports.create = asyncHandler(async (req, res) => {
  const result = await shareService.createShare(
    req.workspaceId,
    req.params.clientId,
    req.user,
    req.body,
    config.email.appBaseUrl,
  );
  await audit.record(req, {
    action: 'client.share_created',
    entityType: 'client',
    entityId: result.client.id,
    entityLabel: result.client.company || result.client.name,
    description: `Read-only share link created for client ${result.client.company || result.client.name}.`,
    metadata: { shareId: result.share.id, expiresAt: result.share.expiresAt },
  });
  return success(res, { share: result.share }, 201);
});

exports.list = asyncHandler(async (req, res) => {
  const shares = await shareService.listShares(
    req.workspaceId,
    req.params.clientId,
    config.email.appBaseUrl,
  );
  return success(res, { shares });
});

exports.revoke = asyncHandler(async (req, res) => {
  const share = await shareService.revokeShare(req.workspaceId, req.params.id);
  await audit.record(req, {
    action: 'client.share_revoked',
    entityType: 'client',
    entityId: share.clientId,
    entityLabel: 'Client share link',
    description: 'Read-only client share link revoked.',
    metadata: { shareId: share.id },
  });
  return success(res, { share });
});

exports.publicView = asyncHandler(async (req, res) => {
  const data = await shareService.publicView(req.params.token);
  res.setHeader('Cache-Control', 'no-store');
  return success(res, data);
});
