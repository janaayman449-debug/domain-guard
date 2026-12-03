const Domain = require('../models/Domain');
const RenewalRecord = require('../models/RenewalRecord');
const { pagination, paginationMeta } = require('../utils/pagination');
const { daysUntil } = require('../utils/status');
const { RENEWAL_STATUSES } = require('../utils/constants');
const { serialize } = require('../utils/serialize');

function typeFilter(type, now = new Date()) {
  const inThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  if (type === 'expiring') {
    return { expirationDate: { $gte: now, $lte: inThirtyDays } };
  }
  if (type === 'expired') {
    return { expirationDate: { $lt: now } };
  }
  if (type === 'unknown') {
    return { expirationDate: null };
  }
  if (type === 'ssl') {
    return { sslStatus: { $in: ['Expiring Soon', 'Expired', 'Invalid', 'Unreachable'] } };
  }
  return {};
}

async function domainReport(workspaceId, type = 'all', query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 50, maxLimit: 500 });
  const filter = {
    workspaceId,
    ...typeFilter(type),
  };
  if (query.q) filter.name = { $regex: String(query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (query.clientId) filter.clientId = query.clientId;

  const [total, domains, summaryGroups] = await Promise.all([
    Domain.countDocuments(filter),
    Domain.find(filter)
      .populate('clientId', 'name company email')
      .sort({ expirationDate: 1, name: 1 })
      .skip(skip)
      .limit(limit),
    Domain.aggregate([
      { $match: { workspaceId: new (require('mongoose').Types.ObjectId)(workspaceId) } },
      { $group: { _id: '$domainStatus', count: { $sum: 1 } } },
    ]),
  ]);

  const rows = domains.map((domain) => {
    const raw = domain.toObject();
    const client = raw.clientId && typeof raw.clientId === 'object' ? raw.clientId : null;
    return {
      id: String(domain._id),
      domain: domain.name,
      client: client?.company || '',
      clientName: client?.name || '',
      clientEmail: client?.email || '',
      registrar: domain.registrar,
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      domainStatus: domain.domainStatus,
      monitoringStatus: domain.monitoringStatus,
      renewalStatus: domain.renewalStatus,
      expiryConfidence: domain.expiryConfidence,
      lastCheckedAt: domain.lastCheckedAt,
      sslStatus: domain.sslStatus || 'Unknown',
      sslExpirationDate: domain.sslExpirationDate,
      sslIssuer: domain.sslIssuer,
      lastSslCheckedAt: domain.lastSslCheckedAt,
    };
  });

  const summary = { totalDomains: 0, Active: 0, 'Expiring Soon': 0, Expired: 0, Unknown: 0 };
  for (const group of summaryGroups) {
    summary[group._id] = group.count;
    summary.totalDomains += group.count;
  }

  return { rows, summary, meta: paginationMeta(total, page, limit) };
}

async function renewalReport(workspaceId, query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 50, maxLimit: 500 });
  const filter = { workspaceId };
  if (query.status) filter.renewalStatus = query.status;

  const [total, domains, groups] = await Promise.all([
    Domain.countDocuments(filter),
    Domain.find(filter)
      .populate('clientId', 'name company email')
      .sort({ expirationDate: 1 })
      .skip(skip)
      .limit(limit),
    Domain.aggregate([
      { $match: { workspaceId: new (require('mongoose').Types.ObjectId)(workspaceId) } },
      { $group: { _id: '$renewalStatus', count: { $sum: 1 } } },
    ]),
  ]);

  const records = await RenewalRecord.find({
    workspaceId,
    domainId: { $in: domains.map((domain) => domain._id) },
  })
    .sort({ createdAt: -1 })
    .lean();
  const latestByDomain = new Map();
  for (const record of records) {
    const key = String(record.domainId);
    if (!latestByDomain.has(key)) latestByDomain.set(key, record);
  }

  const summary = Object.fromEntries(RENEWAL_STATUSES.map((status) => [status, 0]));
  for (const group of groups) summary[group._id] = group.count;

  const rows = domains.map((domain) => {
    const raw = domain.toObject();
    const client = raw.clientId && typeof raw.clientId === 'object' ? raw.clientId : null;
    const latest = latestByDomain.get(String(domain._id));
    return {
      id: String(domain._id),
      domain: domain.name,
      client: client?.company || '',
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      renewalStatus: domain.renewalStatus,
      renewalNotes: domain.renewalNotes,
      latestRenewalAt: latest?.createdAt || null,
      latestRenewalActor: latest?.actorName || '',
    };
  });

  return { rows, summary, meta: paginationMeta(total, page, limit) };
}

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  // Neutralize spreadsheet formula payloads while keeping signed numbers intact.
  const isPlainNumber = /^[+-]?\d+(\.\d+)?$/.test(text);
  if (!isPlainNumber && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  const lines = [headers.map((header) => csvEscape(header)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((header) => csvEscape(row[header])).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

async function exportCsv(workspaceId, type = 'domains') {
  if (type === 'renewals') {
    const { rows } = await renewalReport(workspaceId, { page: 1, limit: 500 });
    const headers = ['domain', 'client', 'expirationDate', 'daysRemaining', 'renewalStatus', 'renewalNotes', 'latestRenewalAt', 'latestRenewalActor'];
    const all = await collectAllRenewalRows(workspaceId);
    return {
      filename: `domainguard-renewals-${new Date().toISOString().slice(0, 10)}.csv`,
      contentType: 'text/csv; charset=utf-8',
      csv: toCsv(headers, all.length ? all : rows),
    };
  }

  const reportType = ['all', 'expiring', 'expired', 'unknown', 'ssl'].includes(type) ? type : 'all';
  const rows = await collectAllDomainRows(workspaceId, reportType);
  const headers = [
    'domain',
    'client',
    'clientName',
    'clientEmail',
    'registrar',
    'expirationDate',
    'daysRemaining',
    'domainStatus',
    'monitoringStatus',
    'renewalStatus',
    'expiryConfidence',
    'lastCheckedAt',
    'sslStatus',
    'sslExpirationDate',
    'sslIssuer',
    'lastSslCheckedAt',
  ];
  return {
    filename: `domainguard-${reportType}-domains-${new Date().toISOString().slice(0, 10)}.csv`,
    contentType: 'text/csv; charset=utf-8',
    csv: toCsv(headers, rows),
  };
}

async function collectAllDomainRows(workspaceId, type) {
  const filter = { workspaceId, ...typeFilter(type) };
  const domains = await Domain.find(filter).populate('clientId', 'name company email').sort({ expirationDate: 1, name: 1 });
  return domains.map((domain) => {
    const client = domain.clientId && typeof domain.clientId === 'object' ? domain.clientId : null;
    return {
      domain: domain.name,
      client: client?.company || '',
      clientName: client?.name || '',
      clientEmail: client?.email || '',
      registrar: domain.registrar,
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      domainStatus: domain.domainStatus,
      monitoringStatus: domain.monitoringStatus,
      renewalStatus: domain.renewalStatus,
      expiryConfidence: domain.expiryConfidence,
      lastCheckedAt: domain.lastCheckedAt,
      sslStatus: domain.sslStatus || 'Unknown',
      sslExpirationDate: domain.sslExpirationDate,
      sslIssuer: domain.sslIssuer,
      lastSslCheckedAt: domain.lastSslCheckedAt,
    };
  });
}

async function collectAllRenewalRows(workspaceId) {
  const domains = await Domain.find({ workspaceId })
    .populate('clientId', 'name company email')
    .sort({ expirationDate: 1 });
  const records = await RenewalRecord.find({ workspaceId }).sort({ createdAt: -1 }).lean();
  const latestByDomain = new Map();
  for (const record of records) {
    const key = String(record.domainId);
    if (!latestByDomain.has(key)) latestByDomain.set(key, record);
  }
  return domains.map((domain) => {
    const client = domain.clientId && typeof domain.clientId === 'object' ? domain.clientId : null;
    const latest = latestByDomain.get(String(domain._id));
    return {
      domain: domain.name,
      client: client?.company || '',
      expirationDate: domain.expirationDate,
      daysRemaining: daysUntil(domain.expirationDate),
      renewalStatus: domain.renewalStatus,
      renewalNotes: domain.renewalNotes,
      latestRenewalAt: latest?.createdAt || null,
      latestRenewalActor: latest?.actorName || '',
    };
  });
}

module.exports = { domainReport, renewalReport, exportCsv, toCsv };
