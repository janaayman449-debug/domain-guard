const mongoose = require('mongoose');
const { domainToASCII } = require('node:url');
const Domain = require('../models/Domain');
const Client = require('../models/Client');
const MonitoringCheck = require('../models/MonitoringCheck');
const SslCheck = require('../models/SslCheck');
const RenewalRecord = require('../models/RenewalRecord');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const { serialize } = require('../utils/serialize');
const { deriveDomainStatus, deriveMonitoringStatus } = require('../utils/status');
const { pagination, paginationMeta, sortOptions } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

function normalizeDomainName(value) {
  const raw = String(value || '').trim().toLowerCase().replace(/\.$/, '');
  const ascii = domainToASCII(raw);
  if (!ascii || !DOMAIN_RE.test(ascii)) {
    throw new AppError(422, 'Enter a valid registered domain name (for example example.com)', {
      code: 'INVALID_DOMAIN_NAME',
    });
  }
  const tld = ascii.split('.').pop();
  if (/^\d+$/.test(tld)) {
    throw new AppError(422, 'IP addresses are not supported as domains', { code: 'INVALID_DOMAIN_NAME' });
  }
  return ascii;
}

function parseDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(422, `${field} must be a valid ISO date`, { code: 'INVALID_DATE' });
  }
  return date;
}

function domainDto(doc, client = null) {
  const raw = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
  if (!raw) return null;

  const populatedClient = raw.clientId && typeof raw.clientId === 'object' ? raw.clientId : null;
  const object = serialize(raw);

  if (populatedClient) {
    object.clientId = String(populatedClient._id);
    object.client = {
      id: String(populatedClient._id),
      name: populatedClient.name,
      company: populatedClient.company,
      email: populatedClient.email,
    };
  } else if (client) {
    object.client = {
      id: String(client._id),
      name: client.name,
      company: client.company,
      email: client.email,
    };
  }

  object.lastChecked = object.lastCheckedAt || null;
  object.verificationStatus = object.expiryConfidence === 'verified' ? 'Verified' : 'Unverified';
  object.sslStatus = object.sslStatus || 'Unknown';
  object.sslExpirationDate = object.sslExpirationDate || null;
  object.sslIssuer = object.sslIssuer || '';
  object.sslSubject = object.sslSubject || '';
  object.sslProtocol = object.sslProtocol || '';
  object.sslFingerprintSha256 = object.sslFingerprintSha256 || '';
  object.lastSslCheckedAt = object.lastSslCheckedAt || null;
  object.lastSslMessage = object.lastSslMessage || '';
  object.lastSslErrorCode = object.lastSslErrorCode || '';
  // Internal notification deduplication marker; keep the public domain contract
  // unchanged.
  delete object.sslUnreachableSince;
  return object;
}

function applyDerivedState(domain, now = new Date()) {
  domain.domainStatus = deriveDomainStatus(domain.expirationDate, now);
  domain.monitoringStatus = deriveMonitoringStatus({
    domainStatus: domain.domainStatus,
    expiryConfidence: domain.expiryConfidence,
    lastCheckStatus: domain.lastCheckStatus,
  });
  return domain;
}

function buildFilter(workspaceId, query = {}) {
  const filter = { workspaceId };
  if (query.q) {
    filter.name = { $regex: escapeRegex(query.q), $options: 'i' };
  }

  const domainStatuses = String(query.domainStatus || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (domainStatuses.length > 0) {
    filter.domainStatus = domainStatuses.length === 1 ? domainStatuses[0] : { $in: domainStatuses };
  }
  if (query.monitoringStatus) filter.monitoringStatus = String(query.monitoringStatus);
  if (query.renewalStatus) filter.renewalStatus = String(query.renewalStatus);
  const sslStatuses = String(query.sslStatus || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (sslStatuses.length > 0) {
    filter.sslStatus = sslStatuses.length === 1 ? sslStatuses[0] : { $in: sslStatuses };
  }
  if (query.sslExpiringWithinDays !== undefined && query.sslExpiringWithinDays !== '') {
    const days = Number(query.sslExpiringWithinDays);
    if (!Number.isFinite(days) || days < 0 || days > 3650) {
      throw new AppError(422, 'sslExpiringWithinDays must be between 0 and 3650', { code: 'INVALID_QUERY' });
    }
    const now = new Date();
    filter.sslExpirationDate = {
      $gte: now,
      $lte: new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
    };
  }
  if (query.clientId) {
    if (!mongoose.isValidObjectId(query.clientId)) {
      throw new AppError(422, 'clientId is invalid', { code: 'INVALID_CLIENT_ID' });
    }
    filter.clientId = query.clientId;
  }
  if (query.hasExpiry === 'true') filter.expirationDate = { $ne: null };
  if (query.hasExpiry === 'false') filter.expirationDate = null;
  if (query.expired === 'true') {
    filter.expirationDate = { ...(filter.expirationDate || {}), $lt: new Date() };
  }
  if (query.unknownExpiry === 'true') filter.expirationDate = null;

  if (query.expiringWithinDays !== undefined && query.expiringWithinDays !== '') {
    const days = Number(query.expiringWithinDays);
    if (!Number.isFinite(days) || days < 0 || days > 3650) {
      throw new AppError(422, 'expiringWithinDays must be between 0 and 3650', { code: 'INVALID_QUERY' });
    }
    const now = new Date();
    filter.expirationDate = {
      $gte: now,
      $lte: new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
    };
  }

  return filter;
}

async function listDomains(workspaceId, query = {}) {
  const { page, limit, skip } = pagination(reqLike(query), { defaultLimit: 20, maxLimit: 100 });
  const sort = sortOptions(
    reqLike(query),
    [
      'name',
      'expirationDate',
      'createdAt',
      'updatedAt',
      'lastCheckedAt',
      'domainStatus',
      'renewalStatus',
      'registrar',
      'sslStatus',
      'sslExpirationDate',
      'lastSslCheckedAt',
    ],
    '-createdAt',
  );
  const filter = buildFilter(workspaceId, query);

  const [total, domains] = await Promise.all([
    Domain.countDocuments(filter),
    Domain.find(filter).populate('clientId', 'name company email').sort(sort).skip(skip).limit(limit),
  ]);

  return {
    domains: domains.map((domain) => domainDto(domain)),
    meta: paginationMeta(total, page, limit),
  };
}

// Query objects are already sanitized by middleware; this adapter lets the shared helpers read both req.query and plain objects.
function reqLike(source) {
  return { query: source };
}

async function getDomain(workspaceId, domainId) {
  if (!mongoose.isValidObjectId(domainId)) {
    throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });
  }
  const domain = await Domain.findOne({ _id: domainId, workspaceId }).populate('clientId', 'name company email');
  if (!domain) throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });
  return domain;
}

async function getClientForWorkspace(workspaceId, clientId) {
  if (!mongoose.isValidObjectId(clientId)) {
    throw new AppError(422, 'clientId is invalid', { code: 'INVALID_CLIENT_ID' });
  }
  const client = await Client.findOne({ _id: clientId, workspaceId });
  if (!client) {
    throw new AppError(422, 'Client does not belong to this workspace', { code: 'CLIENT_NOT_FOUND' });
  }
  return client;
}

async function createDomain(workspaceId, payload, user) {
  const name = normalizeDomainName(payload.name);
  const client = await getClientForWorkspace(workspaceId, payload.clientId);
  const expirationDate = parseDate(payload.expirationDate, 'expirationDate');
  const domain = new Domain({
    workspaceId,
    clientId: client._id,
    name,
    registrar: payload.registrar || '',
    expirationDate,
    expirationSource: expirationDate ? 'manual' : 'unknown',
    expiryConfidence: expirationDate ? 'unverified' : 'unknown',
    expiryUpdatedAt: expirationDate ? new Date() : null,
    expiryUpdatedBy: expirationDate ? user._id : null,
    renewalStatus: payload.renewalStatus || 'Upcoming',
    renewalNotes: payload.renewalNotes || '',
    createdBy: user._id,
  });
  applyDerivedState(domain);
  await domain.save();
  return domainDto(domain, client);
}

async function updateDomain(workspaceId, domainId, payload, user) {
  const domain = await getDomain(workspaceId, domainId);

  if (payload.name !== undefined) domain.name = normalizeDomainName(payload.name);
  if (payload.clientId !== undefined) {
    const client = await getClientForWorkspace(workspaceId, payload.clientId);
    domain.clientId = client._id;
  }
  if (payload.registrar !== undefined) domain.registrar = payload.registrar;
  if (payload.renewalNotes !== undefined) domain.renewalNotes = payload.renewalNotes;
  if (payload.expirationDate !== undefined) {
    domain.expirationDate = parseDate(payload.expirationDate, 'expirationDate');
    domain.expirationSource = domain.expirationDate ? 'manual' : 'unknown';
    domain.expiryConfidence = domain.expirationDate ? 'unverified' : 'unknown';
    domain.expiryUpdatedAt = new Date();
    domain.expiryUpdatedBy = user._id;
  }

  applyDerivedState(domain);
  await domain.save();
  return getDomain(workspaceId, domain._id);
}

async function updateManualExpiry(workspaceId, domainId, expirationDateValue, user) {
  const domain = await getDomain(workspaceId, domainId);
  const expirationDate = parseDate(expirationDateValue, 'expirationDate');

  domain.expirationDate = expirationDate;
  domain.expirationSource = expirationDate ? 'manual' : 'unknown';
  domain.expiryConfidence = expirationDate ? 'unverified' : 'unknown';
  domain.expiryUpdatedAt = new Date();
  domain.expiryUpdatedBy = user._id;
  applyDerivedState(domain);
  await domain.save();

  return getDomain(workspaceId, domain._id);
}

async function deleteDomain(workspaceId, domainId) {
  const domain = await getDomain(workspaceId, domainId);
  await Promise.all([
    MonitoringCheck.deleteMany({ workspaceId, domainId: domain._id }),
    SslCheck.deleteMany({ workspaceId, domainId: domain._id }),
    RenewalRecord.deleteMany({ workspaceId, domainId: domain._id }),
    Notification.deleteMany({ workspaceId, domainId: domain._id }),
  ]);
  await domain.deleteOne();
  return domain;
}

async function listChecks(workspaceId, query = {}) {
  const { page, limit, skip } = pagination(reqLike(query), { defaultLimit: 25, maxLimit: 200 });
  const filter = { workspaceId };
  if (query.domainId) {
    if (!mongoose.isValidObjectId(query.domainId)) {
      throw new AppError(422, 'domainId is invalid', { code: 'INVALID_DOMAIN_ID' });
    }
    filter.domainId = query.domainId;
  }
  if (query.outcome) filter.outcome = query.outcome;

  const [total, checks] = await Promise.all([
    MonitoringCheck.countDocuments(filter),
    MonitoringCheck.find(filter)
      .populate('domainId', 'name expirationDate domainStatus')
      .sort({ checkedAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    checks: checks.map((check) => {
      const raw = check.toObject();
      const domain = raw.domainId && typeof raw.domainId === 'object' ? raw.domainId : null;
      return {
        ...serialize(raw),
        domainId: domain ? String(domain._id) : String(raw.domainId),
        domainName: domain?.name || null,
      };
    }),
    meta: paginationMeta(total, page, limit),
  };
}

async function listSslChecks(workspaceId, query = {}) {
  const { page, limit, skip } = pagination(reqLike(query), { defaultLimit: 25, maxLimit: 200 });
  const filter = { workspaceId };
  if (query.domainId) {
    if (!mongoose.isValidObjectId(query.domainId)) {
      throw new AppError(422, 'domainId is invalid', { code: 'INVALID_DOMAIN_ID' });
    }
    filter.domainId = query.domainId;
  }
  if (query.status) filter.status = query.status;
  if (query.outcome) filter.outcome = query.outcome;

  const [total, checks] = await Promise.all([
    SslCheck.countDocuments(filter),
    SslCheck.find(filter)
      .populate('domainId', 'name sslExpirationDate sslStatus')
      .sort({ checkedAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    checks: checks.map((check) => {
      const raw = check.toObject();
      const domain = raw.domainId && typeof raw.domainId === 'object' ? raw.domainId : null;
      return {
        ...serialize(raw),
        domainId: domain ? String(domain._id) : String(raw.domainId),
        domainName: domain?.name || null,
      };
    }),
    meta: paginationMeta(total, page, limit),
  };
}

module.exports = {
  normalizeDomainName,
  domainDto,
  applyDerivedState,
  buildFilter,
  listDomains,
  getDomain,
  createDomain,
  updateDomain,
  updateManualExpiry,
  deleteDomain,
  listChecks,
  listSslChecks,
  parseDate,
};
