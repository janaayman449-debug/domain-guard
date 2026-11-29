const mongoose = require('mongoose');
const Workspace = require('../models/Workspace');
const User = require('../models/User');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const MonitoringCheck = require('../models/MonitoringCheck');
const SslCheck = require('../models/SslCheck');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const config = require('../config/env');
const { serialize } = require('../utils/serialize');
const { pagination, paginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { WORKSPACE_STATUSES, ROLES } = require('../utils/constants');
const { snapshot: jobsSnapshot } = require('../jobs/jobState');
const { isConfigured: emailConfigured, configurationNote: emailNote } = require('./email.service');
const { isConfigured: whatsappConfigured, configurationNote: whatsappNote } = require('./whatsapp.service');

async function listWorkspaces(query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 20, maxLimit: 100 });
  const match = {};
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    match.$or = [{ name: regex }, { email: regex }, { ownerName: regex }];
  }
  if (query.status) match.status = query.status;

  const [result] = await Workspace.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'domains',
        localField: '_id',
        foreignField: 'workspaceId',
        as: 'domainRecords',
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: 'workspaceId',
        as: 'userRecords',
      },
    },
    {
      $addFields: {
        domainCount: { $size: '$domainRecords' },
        userCount: { $size: '$userRecords' },
      },
    },
    { $project: { domainRecords: 0, userRecords: 0 } },
    {
      $facet: {
        data: [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }],
        total: [{ $count: 'value' }],
      },
    },
  ]);

  const total = result.total[0]?.value || 0;
  return {
    workspaces: result.data.map((workspace) => serialize(workspace)),
    meta: paginationMeta(total, page, limit),
  };
}

async function getWorkspace(workspaceId) {
  if (!mongoose.isValidObjectId(workspaceId)) {
    throw new AppError(404, 'Workspace not found', { code: 'WORKSPACE_NOT_FOUND' });
  }
  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) throw new AppError(404, 'Workspace not found', { code: 'WORKSPACE_NOT_FOUND' });

  const [domainCount, clientCount, userCount] = await Promise.all([
    Domain.countDocuments({ workspaceId }),
    Client.countDocuments({ workspaceId }),
    User.countDocuments({ workspaceId }),
  ]);
  return { workspace: { ...serialize(workspace.toObject()), domainCount, clientCount, userCount } };
}

async function setWorkspaceStatus(workspaceId, status) {
  if (!WORKSPACE_STATUSES.includes(status)) {
    throw new AppError(422, 'status must be Active or Suspended', { code: 'INVALID_STATUS' });
  }
  if (!mongoose.isValidObjectId(workspaceId)) {
    throw new AppError(404, 'Workspace not found', { code: 'WORKSPACE_NOT_FOUND' });
  }
  const workspace = await Workspace.findByIdAndUpdate(workspaceId, { status }, { new: true });
  if (!workspace) throw new AppError(404, 'Workspace not found', { code: 'WORKSPACE_NOT_FOUND' });
  return serialize(workspace.toObject());
}

async function listAllDomains(query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 25, maxLimit: 100 });
  const filter = {};
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: regex }, { registrar: regex }];
  }
  if (query.status) filter.domainStatus = query.status;
  if (query.monitoringStatus) filter.monitoringStatus = query.monitoringStatus;
  if (query.renewalStatus) filter.renewalStatus = query.renewalStatus;
  if (query.workspaceId) {
    if (!mongoose.isValidObjectId(query.workspaceId)) {
      throw new AppError(422, 'workspaceId is invalid', { code: 'INVALID_WORKSPACE_ID' });
    }
    filter.workspaceId = query.workspaceId;
  }

  const [total, domains] = await Promise.all([
    Domain.countDocuments(filter),
    Domain.find(filter)
      .populate('workspaceId', 'name status')
      .populate('clientId', 'name company email')
      .sort({ expirationDate: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    domains: domains.map((domain) => {
      const raw = domain.toObject();
      const workspace = raw.workspaceId && typeof raw.workspaceId === 'object' ? raw.workspaceId : null;
      const client = raw.clientId && typeof raw.clientId === 'object' ? raw.clientId : null;
      return {
        ...serialize(raw),
        workspaceId: workspace ? String(workspace._id) : raw.workspaceId ? String(raw.workspaceId) : null,
        workspace: workspace
          ? { id: String(workspace._id), name: workspace.name, status: workspace.status }
          : null,
        clientId: client ? String(client._id) : raw.clientId ? String(raw.clientId) : null,
        client: client
          ? { id: String(client._id), name: client.name, company: client.company, email: client.email }
          : null,
        lastChecked: domain.lastCheckedAt || null,
        verificationStatus: domain.expiryConfidence === 'verified' ? 'Verified' : 'Unverified',
      };
    }),
    meta: paginationMeta(total, page, limit),
  };
}

async function listUsers(query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 25, maxLimit: 100 });
  const filter = {};
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.workspaceId) {
    if (!mongoose.isValidObjectId(query.workspaceId)) {
      throw new AppError(422, 'workspaceId is invalid', { code: 'INVALID_WORKSPACE_ID' });
    }
    filter.workspaceId = query.workspaceId;
  }

  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).populate('workspaceId', 'name status').sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return {
    users: users.map((user) => ({
      ...user.toPublicJSON(),
      workspace: user.workspaceId && typeof user.workspaceId === 'object'
        ? { id: String(user.workspaceId._id), name: user.workspaceId.name, status: user.workspaceId.status }
        : null,
    })),
    meta: paginationMeta(total, page, limit),
  };
}

async function setUserStatus(userId, status, actor) {
  if (!['Active', 'Inactive'].includes(status)) {
    throw new AppError(422, 'status must be Active or Inactive', { code: 'INVALID_STATUS' });
  }
  if (!mongoose.isValidObjectId(userId)) {
    throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  }
  if (String(userId) === String(actor._id) && status === 'Inactive') {
    throw new AppError(409, 'You cannot deactivate your own account', { code: 'CANNOT_DEACTIVATE_SELF' });
  }
  const user = await User.findByIdAndUpdate(userId, { status }, { new: true });
  if (!user) throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  return user.toPublicJSON();
}

async function overview() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [
    workspaces,
    users,
    clients,
    domains,
    checks24h,
    failedChecks24h,
    unreadNotifications,
    domainGroups,
    recentWorkspaces,
    recentUsers,
  ] = await Promise.all([
    Workspace.countDocuments(),
    User.countDocuments(),
    Client.countDocuments(),
    Domain.countDocuments(),
    MonitoringCheck.countDocuments({ checkedAt: { $gte: since } }),
    MonitoringCheck.countDocuments({ checkedAt: { $gte: since }, outcome: 'failed' }),
    Notification.countDocuments({ readAt: null }),
    Domain.aggregate([{ $group: { _id: '$domainStatus', count: { $sum: 1 } } }]),
    Workspace.find().sort({ createdAt: -1 }).limit(5),
    User.find().populate('workspaceId', 'name').sort({ createdAt: -1 }).limit(5),
  ]);

  const [activeWorkspaces, suspendedWorkspaces, superAdmins, owners, staff] = await Promise.all([
    Workspace.countDocuments({ status: 'Active' }),
    Workspace.countDocuments({ status: 'Suspended' }),
    User.countDocuments({ role: ROLES.SUPER_ADMIN }),
    User.countDocuments({ role: ROLES.AGENCY_OWNER }),
    User.countDocuments({ role: ROLES.STAFF }),
  ]);

  const domainsByStatus = { Active: 0, 'Expiring Soon': 0, Expired: 0, Unknown: 0 };
  for (const group of domainGroups) domainsByStatus[group._id] = group.count;

  return {
    stats: {
      workspaces,
      activeWorkspaces,
      suspendedWorkspaces,
      users,
      superAdmins,
      owners,
      staff,
      clients,
      domains,
      checks24h,
      failedChecks24h,
      unreadNotifications,
    },
    domainsByStatus,
    recentWorkspaces: recentWorkspaces.map((workspace) => serialize(workspace.toObject())),
    recentUsers: recentUsers.map((user) => ({
      ...user.toPublicJSON(),
      workspace: user.workspaceId && typeof user.workspaceId === 'object' ? user.workspaceId.name : null,
    })),
    generatedAt: new Date(),
  };
}

async function systemHealth() {
  const started = Date.now();
  let database = { status: 'Disconnected', latencyMs: null, error: null };
  try {
    await mongoose.connection.db.admin().ping();
    database = { status: 'Connected', latencyMs: Date.now() - started, error: null };
  } catch (error) {
    database = { status: 'Disconnected', latencyMs: null, error: error.message };
  }

  const [workspaces, users, domains, checks, sslChecks, notifications] = await Promise.all([
    Workspace.countDocuments(),
    User.countDocuments(),
    Domain.countDocuments(),
    MonitoringCheck.countDocuments(),
    SslCheck.countDocuments(),
    Notification.countDocuments(),
  ]);
  const jobs = jobsSnapshot();

  return {
    application: { status: 'Operational', uptimeSeconds: Math.round(process.uptime()) },
    database: {
      ...database,
      counts: {
        workspaces,
        users,
        domains,
        monitoringChecks: checks,
        sslChecks,
        notifications,
      },
    },
    rdap: {
      challenge: 'Live external RDAP service',
      bootstrapUrl: process.env.RDAP_BOOTSTRAP_URL || 'https://data.iana.org/rdap/dns.json',
    },
    ssl: {
      enabled: config.ssl.enabled,
      cron: config.ssl.cron,
      challenge: 'Real TLS handshake on port 443',
      note: config.ssl.enabled
        ? 'TLS certificates are checked against the live endpoint. Expiry and trust status are stored, never invented.'
        : 'TLS monitoring is disabled by SSL_MONITORING_ENABLED=false.',
    },
    email: {
      configured: emailConfigured(),
      note: emailConfigured()
        ? emailNote()
        : `${emailNote()} In-app notifications still persist; email delivery is not simulated.`,
    },
    whatsapp: {
      configured: whatsappConfigured(),
      provider: config.whatsapp.provider,
      note: whatsappNote(),
    },
    jobs,
    generatedAt: new Date(),
  };
}

async function platformReport() {
  const [domains, workspaces, users] = await Promise.all([
    Domain.find().lean(),
    Workspace.find().lean(),
    User.find().select('workspaceId').lean(),
  ]);
  const workspaceNames = new Map(workspaces.map((workspace) => [String(workspace._id), workspace.name]));
  const userCounts = new Map();
  for (const user of users) {
    if (!user.workspaceId) continue;
    const key = String(user.workspaceId);
    userCounts.set(key, (userCounts.get(key) || 0) + 1);
  }
  const rows = workspaces.map((workspace) => {
    const scoped = domains.filter((domain) => String(domain.workspaceId) === String(workspace._id));
    return {
      workspaceId: String(workspace._id),
      workspace: workspace.name,
      status: workspace.status,
      plan: workspace.plan,
      domains: scoped.length,
      active: scoped.filter((domain) => domain.domainStatus === 'Active').length,
      expiring: scoped.filter((domain) => domain.domainStatus === 'Expiring Soon').length,
      expired: scoped.filter((domain) => domain.domainStatus === 'Expired').length,
      unknown: scoped.filter((domain) => domain.domainStatus === 'Unknown').length,
      users: userCounts.get(String(workspace._id)) || 0,
    };
  });

  const totals = { domains: domains.length, active: 0, expiring: 0, expired: 0, unknown: 0 };
  for (const domain of domains) {
    if (domain.domainStatus === 'Active') totals.active += 1;
    else if (domain.domainStatus === 'Expiring Soon') totals.expiring += 1;
    else if (domain.domainStatus === 'Expired') totals.expired += 1;
    else totals.unknown += 1;
  }

  return { rows, totals, workspaceNames: Object.fromEntries(workspaceNames), generatedAt: new Date() };
}

module.exports = {
  listWorkspaces,
  getWorkspace,
  setWorkspaceStatus,
  listAllDomains,
  listUsers,
  setUserStatus,
  overview,
  systemHealth,
  platformReport,
};
