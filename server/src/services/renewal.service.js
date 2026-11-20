const mongoose = require('mongoose');
const Domain = require('../models/Domain');
const RenewalRecord = require('../models/RenewalRecord');
const AppError = require('../utils/AppError');
const { serialize } = require('../utils/serialize');
const { pagination, paginationMeta } = require('../utils/pagination');
const { RENEWAL_TRANSITIONS, RENEWAL_STATUSES } = require('../utils/constants');
const { applyDerivedState, parseDate, domainDto } = require('./domain.service');

async function listRenewals(workspaceId, query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 20, maxLimit: 100 });
  const filter = { workspaceId };
  if (query.status) filter.renewalStatus = query.status;
  if (query.q) filter.name = { $regex: String(query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

  const [total, domains] = await Promise.all([
    Domain.countDocuments(filter),
    Domain.find(filter)
      .populate('clientId', 'name company email')
      .sort({ expirationDate: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  const domainIds = domains.map((domain) => domain._id);
  const records = await RenewalRecord.find({ workspaceId, domainId: { $in: domainIds } })
    .sort({ createdAt: -1 })
    .lean();
  const latestByDomain = new Map();
  for (const record of records) {
    const key = String(record.domainId);
    if (!latestByDomain.has(key)) latestByDomain.set(key, record);
  }

  return {
    renewals: domains.map((domain) => ({
      ...domainDto(domain),
      latestRenewal: latestByDomain.has(String(domain._id))
        ? serialize(latestByDomain.get(String(domain._id)))
        : null,
    })),
    meta: paginationMeta(total, page, limit),
  };
}

async function renewalStats(workspaceId) {
  const [groups, total] = await Promise.all([
    Domain.aggregate([
      { $match: { workspaceId: new mongoose.Types.ObjectId(workspaceId) } },
      { $group: { _id: '$renewalStatus', count: { $sum: 1 } } },
    ]),
    Domain.countDocuments({ workspaceId }),
  ]);
  const byStatus = Object.fromEntries(RENEWAL_STATUSES.map((status) => [status, 0]));
  for (const group of groups) byStatus[group._id] = group.count;
  return { total, byStatus };
}

async function getRenewalHistory(workspaceId, domainId) {
  if (!mongoose.isValidObjectId(domainId)) {
    throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });
  }
  const domain = await Domain.findOne({ _id: domainId, workspaceId });
  if (!domain) throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });

  const records = await RenewalRecord.find({ workspaceId, domainId: domain._id })
    .sort({ createdAt: -1 })
    .lean();
  return {
    domain: domainDto(domain),
    history: records.map((record) => serialize(record)),
  };
}

async function transitionRenewal(workspaceId, domainId, payload, user) {
  if (!mongoose.isValidObjectId(domainId)) {
    throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });
  }
  const domain = await Domain.findOne({ _id: domainId, workspaceId });
  if (!domain) throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });

  const toStatus = payload.status;
  const allowed = RENEWAL_TRANSITIONS[domain.renewalStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw new AppError(409, `Renewal status cannot move from ${domain.renewalStatus} to ${toStatus}`, {
      code: 'INVALID_RENEWAL_TRANSITION',
      details: [{ field: 'status', message: `Allowed next status: ${allowed.length ? allowed.join(', ') : 'none'}` }],
    });
  }

  let newExpirationDate = null;
  if (toStatus === 'Renewed') {
    if (!payload.newExpirationDate) {
      throw new AppError(422, 'newExpirationDate is required when confirming a renewal', {
        code: 'NEW_EXPIRY_REQUIRED',
      });
    }
    newExpirationDate = parseDate(payload.newExpirationDate, 'newExpirationDate');
    if (!newExpirationDate || newExpirationDate.getTime() <= Date.now()) {
      throw new AppError(422, 'The confirmed renewal expiry date must be in the future', {
        code: 'INVALID_NEW_EXPIRY',
      });
    }
    if (domain.expirationDate && newExpirationDate.getTime() <= domain.expirationDate.getTime()) {
      throw new AppError(422, 'The renewed expiry date must be later than the current expiry date', {
        code: 'INVALID_NEW_EXPIRY',
      });
    }
  }

  const fromStatus = domain.renewalStatus;
  domain.renewalStatus = toStatus;
  if (payload.note !== undefined) domain.renewalNotes = payload.note;
  if (newExpirationDate) {
    domain.expirationDate = newExpirationDate;
    domain.expirationSource = 'renewal';
    domain.expiryConfidence = 'verified';
    domain.expiryUpdatedAt = new Date();
    domain.expiryUpdatedBy = user._id;
  }
  applyDerivedState(domain);
  await domain.save();

  const record = await RenewalRecord.create({
    workspaceId,
    domainId: domain._id,
    fromStatus,
    toStatus,
    note: payload.note || '',
    newExpirationDate,
    actorId: user._id,
    actorName: user.name,
  });

  return {
    domain: await Domain.findById(domain._id).populate('clientId', 'name company email').then((doc) => domainDto(doc)),
    record: serialize(record.toObject()),
  };
}

async function addRenewalNote(workspaceId, domainId, note, user) {
  if (!mongoose.isValidObjectId(domainId)) {
    throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });
  }
  const domain = await Domain.findOne({ _id: domainId, workspaceId });
  if (!domain) throw new AppError(404, 'Domain not found', { code: 'DOMAIN_NOT_FOUND' });

  domain.renewalNotes = note;
  await domain.save();
  const record = await RenewalRecord.create({
    workspaceId,
    domainId: domain._id,
    fromStatus: domain.renewalStatus,
    toStatus: domain.renewalStatus,
    note,
    actorId: user._id,
    actorName: user.name,
  });
  return { domain: domainDto(domain), record: serialize(record.toObject()) };
}

module.exports = {
  listRenewals,
  renewalStats,
  getRenewalHistory,
  transitionRenewal,
  addRenewalNote,
};
