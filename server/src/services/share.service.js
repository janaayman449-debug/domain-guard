const mongoose = require('mongoose');
const ClientShare = require('../models/ClientShare');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const AppError = require('../utils/AppError');
const { serialize } = require('../utils/serialize');
const { daysUntil } = require('../utils/status');

const DEFAULT_DAYS = 30;
const MAX_DAYS = 365;

function shareDto(share, baseUrl = '') {
  const raw = serialize(share.toObject ? share.toObject() : share);
  const active = !raw.revokedAt && new Date(raw.expiresAt).getTime() > Date.now();
  return {
    ...raw,
    url: baseUrl ? `${baseUrl.replace(/\/$/, '')}/share/${raw.token}` : '',
    active,
  };
}

async function getClientOrThrow(workspaceId, clientId) {
  if (!mongoose.isValidObjectId(clientId)) {
    throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });
  }
  const client = await Client.findOne({ _id: clientId, workspaceId });
  if (!client) throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });
  return client;
}

async function createShare(workspaceId, clientId, user, payload = {}, baseUrl = '') {
  const client = await getClientOrThrow(workspaceId, clientId);
  const requestedDays = Number(payload.expiresInDays) || DEFAULT_DAYS;
  const days = Math.min(Math.max(requestedDays, 1), MAX_DAYS);
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const share = await ClientShare.create({
    workspaceId,
    clientId: client._id,
    createdBy: user._id,
    expiresAt,
  });
  return { share: shareDto(share, baseUrl), client: serialize(client.toObject()) };
}

async function listShares(workspaceId, clientId, baseUrl = '') {
  await getClientOrThrow(workspaceId, clientId);
  const shares = await ClientShare.find({ workspaceId, clientId }).sort({ createdAt: -1 }).limit(50);
  return shares.map((share) => shareDto(share, baseUrl));
}

async function revokeShare(workspaceId, shareId) {
  if (!mongoose.isValidObjectId(shareId)) {
    throw new AppError(404, 'Share link not found', { code: 'SHARE_NOT_FOUND' });
  }
  const share = await ClientShare.findOneAndUpdate(
    { _id: shareId, workspaceId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { new: true },
  );
  if (!share) throw new AppError(404, 'Share link not found', { code: 'SHARE_NOT_FOUND' });
  return shareDto(share);
}

async function publicView(token) {
  const share = await ClientShare.findOne({ token: String(token || '') });
  if (!share || !share.isActive()) {
    throw new AppError(404, 'This share link is invalid, expired, or has been revoked.', {
      code: 'SHARE_UNAVAILABLE',
    });
  }

  const [client, workspace, domains] = await Promise.all([
    Client.findById(share.clientId).lean(),
    require('../models/Workspace').findById(share.workspaceId).select('name ownerName email status').lean(),
    Domain.find({ workspaceId: share.workspaceId, clientId: share.clientId })
      .sort({ expirationDate: 1, name: 1 })
      .lean(),
  ]);
  if (
    !client ||
    !workspace ||
    workspace.status !== 'Active' ||
    String(client.workspaceId) !== String(share.workspaceId)
  ) {
    throw new AppError(404, 'This share link is no longer available.', { code: 'SHARE_UNAVAILABLE' });
  }

  share.lastViewedAt = new Date();
  share.viewCount = (share.viewCount || 0) + 1;
  await share.save();

  return {
    workspace: {
      name: workspace?.name || 'DomainGuard',
      ownerName: workspace?.ownerName || '',
    },
    client: {
      name: client.name,
      company: client.company,
      email: client.email,
      phone: client.phone,
    },
    domains: domains.map((domain) => ({
      name: domain.name,
      registrar: domain.registrar,
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      domainStatus: domain.domainStatus,
      monitoringStatus: domain.monitoringStatus,
      verificationStatus: domain.expiryConfidence === 'verified' ? 'Verified' : 'Unverified',
      sslStatus: domain.sslStatus || 'Unknown',
      sslExpirationDate: domain.sslExpirationDate || null,
    })),
    expiresAt: share.expiresAt,
    generatedAt: new Date(),
  };
}

module.exports = { createShare, listShares, revokeShare, publicView, shareDto };
