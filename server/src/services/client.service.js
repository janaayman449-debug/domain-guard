const mongoose = require('mongoose');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const MonitoringCheck = require('../models/MonitoringCheck');
const SslCheck = require('../models/SslCheck');
const ClientShare = require('../models/ClientShare');
const RenewalRecord = require('../models/RenewalRecord');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const { serialize } = require('../utils/serialize');
const { pagination, paginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { domainDto } = require('./domain.service');

async function listClients(workspaceId, query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 20, maxLimit: 100 });
  const match = { workspaceId: new mongoose.Types.ObjectId(workspaceId) };
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    match.$or = [{ name: regex }, { company: regex }, { email: regex }, { phone: regex }];
  }

  const [result] = await Client.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'domains',
        localField: '_id',
        foreignField: 'clientId',
        as: 'domainRecords',
      },
    },
    { $addFields: { domainCount: { $size: '$domainRecords' } } },
    { $project: { domainRecords: 0 } },
    {
      $facet: {
        data: [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }],
        total: [{ $count: 'value' }],
      },
    },
  ]);

  const total = result.total[0]?.value || 0;
  return {
    clients: result.data.map((client) => serialize(client)),
    meta: paginationMeta(total, page, limit),
  };
}

async function getClient(workspaceId, clientId) {
  if (!mongoose.isValidObjectId(clientId)) {
    throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });
  }
  const client = await Client.findOne({ _id: clientId, workspaceId });
  if (!client) throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });

  const domains = await Domain.find({ workspaceId, clientId: client._id }).sort({ expirationDate: 1 });
  return {
    client: {
      ...serialize(client.toObject()),
      domainCount: domains.length,
    },
    domains: domains.map((domain) => domainDto(domain, client)),
  };
}

async function createClient(workspaceId, payload, user) {
  const client = await Client.create({
    workspaceId,
    name: payload.name,
    company: payload.company,
    email: payload.email || '',
    phone: payload.phone || '',
    notes: payload.notes || '',
    createdBy: user._id,
  });
  return { ...serialize(client.toObject()), domainCount: 0 };
}

async function updateClient(workspaceId, clientId, payload) {
  if (!mongoose.isValidObjectId(clientId)) {
    throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });
  }
  const client = await Client.findOne({ _id: clientId, workspaceId });
  if (!client) throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });

  for (const field of ['name', 'company', 'email', 'phone', 'notes']) {
    if (payload[field] !== undefined) client[field] = payload[field];
  }
  await client.save();

  const domainCount = await Domain.countDocuments({ workspaceId, clientId: client._id });
  return { ...serialize(client.toObject()), domainCount };
}

async function deleteClient(workspaceId, clientId, options = {}) {
  if (!mongoose.isValidObjectId(clientId)) {
    throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });
  }
  const client = await Client.findOne({ _id: clientId, workspaceId });
  if (!client) throw new AppError(404, 'Client not found', { code: 'CLIENT_NOT_FOUND' });

  const domains = await Domain.find({ workspaceId, clientId: client._id }).select('_id');
  if (domains.length > 0 && !options.cascade) {
    throw new AppError(409, 'Client still has domains. Delete or reassign the domains first.', {
      code: 'CLIENT_HAS_DOMAINS',
      details: [{ field: 'domains', message: `${domains.length} domain(s) are linked to this client` }],
    });
  }

  if (domains.length > 0) {
    const domainIds = domains.map((domain) => domain._id);
    await Promise.all([
      MonitoringCheck.deleteMany({ workspaceId, domainId: { $in: domainIds } }),
      SslCheck.deleteMany({ workspaceId, domainId: { $in: domainIds } }),
      RenewalRecord.deleteMany({ workspaceId, domainId: { $in: domainIds } }),
      Notification.deleteMany({ workspaceId, domainId: { $in: domainIds } }),
      Domain.deleteMany({ workspaceId, clientId: client._id }),
    ]);
  }
  await Promise.all([
    ClientShare.deleteMany({ workspaceId, clientId: client._id }),
    client.deleteOne(),
  ]);
  return { deletedDomains: options.cascade ? domains.length : 0 };
}

module.exports = { listClients, getClient, createClient, updateClient, deleteClient };
