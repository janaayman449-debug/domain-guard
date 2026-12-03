const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');
const { serialize } = require('../utils/serialize');
const { pagination, paginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { AUDIT_ACTIONS } = require('../utils/constants');

function requestContext(req) {
  return {
    ip: String(req?.ip || req?.headers?.['x-forwarded-for'] || '').slice(0, 80),
    userAgent: String(req?.get?.('user-agent') || '').slice(0, 500),
  };
}

/**
 * Write an audit record without ever breaking the operation being audited.
 * Audit failures are logged and swallowed; the caller's transaction is more
 * important than the log entry.
 */
async function record(req, entry = {}) {
  try {
    const user = req?.user;
    const context = requestContext(req);
    return await AuditLog.create({
      workspaceId: entry.workspaceId || req?.workspaceId || user?.workspaceId || null,
      actorId: user?._id || null,
      actorName: user?.name || '',
      actorEmail: user?.email || '',
      actorRole: user?.role || '',
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId || null,
      entityLabel: entry.entityLabel || '',
      description: entry.description || '',
      metadata: entry.metadata || {},
      ip: context.ip,
      userAgent: context.userAgent,
    });
  } catch (error) {
    logger.error('Audit log write failed', { error: error.message, action: entry.action });
    return null;
  }
}

async function listAuditLogs({ workspaceId = null, query = {} } = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 25, maxLimit: 200 });
  const filter = {};
  if (workspaceId) {
    // Tenant callers are locked to their own workspace; a workspaceId query
    // parameter must never widen or redirect that scope.
    filter.workspaceId = workspaceId;
  } else if (query.workspaceId) {
    if (!mongoose.isValidObjectId(query.workspaceId)) {
      return { logs: [], meta: paginationMeta(0, page, limit) };
    }
    filter.workspaceId = query.workspaceId;
  }
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.actorId) {
    if (mongoose.isValidObjectId(query.actorId)) filter.actorId = query.actorId;
  }
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [
      { actorName: regex },
      { actorEmail: regex },
      { entityLabel: regex },
      { description: regex },
    ];
  }
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) {
      const from = new Date(query.from);
      if (!Number.isNaN(from.getTime())) filter.createdAt.$gte = from;
    }
    if (query.to) {
      const to = new Date(query.to);
      if (!Number.isNaN(to.getTime())) filter.createdAt.$lte = to;
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }

  const [total, logs] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter)
      .populate('workspaceId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    logs: logs.map((log) => {
      const raw = log.toObject();
      const workspace = raw.workspaceId && typeof raw.workspaceId === 'object' ? raw.workspaceId : null;
      return {
        ...serialize(raw),
        workspaceId: workspace ? String(workspace._id) : raw.workspaceId ? String(raw.workspaceId) : null,
        workspaceName: workspace?.name || '',
      };
    }),
    meta: paginationMeta(total, page, limit),
  };
}

async function actions() {
  return AUDIT_ACTIONS;
}

module.exports = { record, listAuditLogs, actions, requestContext };
