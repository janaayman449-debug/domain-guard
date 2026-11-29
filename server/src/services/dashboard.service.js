const mongoose = require('mongoose');
const Domain = require('../models/Domain');
const Client = require('../models/Client');
const MonitoringCheck = require('../models/MonitoringCheck');
const Notification = require('../models/Notification');
const { daysUntil } = require('../utils/status');
const { serialize } = require('../utils/serialize');
const { RENEWAL_STATUSES } = require('../utils/constants');

async function getDashboard(workspaceId) {
  const now = new Date();
  const inThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);

  const [
    totalDomains,
    totalClients,
    expiringDomains,
    expiredDomains,
    unknownExpiry,
    healthyDomains,
    monitoringFailed,
    sslExpiring,
    sslExpired,
    sslInvalid,
    sslUnreachable,
    sslHealthy,
    sslChecked,
    unreadNotifications,
    renewalGroups,
    recentChecks,
    upcomingDomains,
  ] = await Promise.all([
    Domain.countDocuments({ workspaceId }),
    Client.countDocuments({ workspaceId }),
    Domain.countDocuments({ workspaceId, expirationDate: { $gte: now, $lte: inThirtyDays } }),
    Domain.countDocuments({ workspaceId, expirationDate: { $lt: now } }),
    Domain.countDocuments({ workspaceId, expirationDate: null }),
    Domain.countDocuments({ workspaceId, monitoringStatus: 'Healthy' }),
    Domain.countDocuments({ workspaceId, monitoringStatus: 'Failed' }),
    Domain.countDocuments({ workspaceId, sslStatus: 'Expiring Soon' }),
    Domain.countDocuments({ workspaceId, sslStatus: 'Expired' }),
    Domain.countDocuments({ workspaceId, sslStatus: 'Invalid' }),
    Domain.countDocuments({ workspaceId, sslStatus: 'Unreachable' }),
    Domain.countDocuments({ workspaceId, sslStatus: 'Valid' }),
    Domain.countDocuments({ workspaceId, lastSslCheckedAt: { $ne: null } }),
    Notification.countDocuments({ workspaceId, readAt: null }),
    Domain.aggregate([
      { $match: { workspaceId: workspaceObjectId } },
      { $group: { _id: '$renewalStatus', count: { $sum: 1 } } },
    ]),
    MonitoringCheck.aggregate([
      { $match: { workspaceId: workspaceObjectId } },
      { $sort: { checkedAt: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'domains',
          localField: 'domainId',
          foreignField: '_id',
          as: 'domain',
        },
      },
      { $unwind: { path: '$domain', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          outcome: 1,
          checkedAt: 1,
          httpStatus: 1,
          message: 1,
          errorCode: 1,
          trigger: 1,
          durationMs: 1,
          domainId: 1,
          domainName: '$domain.name',
        },
      },
    ]),
    Domain.find({ workspaceId, expirationDate: { $ne: null } })
      .populate('clientId', 'name company')
      .sort({ expirationDate: 1 })
      .limit(8),
  ]);

  const renewals = Object.fromEntries(RENEWAL_STATUSES.map((status) => [status, 0]));
  for (const group of renewalGroups) renewals[group._id] = group.count;

  return {
    stats: {
      totalDomains,
      totalClients,
      expiringDomains,
      expiredDomains,
      unknownExpiry,
      activeDomains: Math.max(totalDomains - expiringDomains - expiredDomains - unknownExpiry, 0),
      healthyDomains,
      monitoringFailed,
      sslExpiring,
      sslExpired,
      sslInvalid,
      sslUnreachable,
      sslHealthy,
      sslChecked,
      unreadNotifications,
    },
    renewals,
    recentMonitoring: recentChecks.map((check) => ({
      ...serialize(check),
      domainName: check.domainName || null,
    })),
    upcomingExpirations: upcomingDomains.map((domain) => ({
      id: String(domain._id),
      name: domain.name,
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      domainStatus: domain.domainStatus,
      renewalStatus: domain.renewalStatus,
      client: domain.clientId
        ? {
            id: String(domain.clientId._id),
            name: domain.clientId.name,
            company: domain.clientId.company,
          }
        : null,
    })),
    generatedAt: new Date(),
  };
}

module.exports = { getDashboard };
