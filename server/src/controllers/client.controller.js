const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const clientService = require('../services/client.service');
const audit = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await clientService.listClients(req.workspaceId, req.query);
  return success(res, { clients: result.clients }, 200, result.meta);
});

exports.get = asyncHandler(async (req, res) => {
  const result = await clientService.getClient(req.workspaceId, req.params.id);
  return success(res, result);
});

exports.create = asyncHandler(async (req, res) => {
  const client = await clientService.createClient(req.workspaceId, req.body, req.user);
  await audit.record(req, {
    action: 'client.created',
    entityType: 'client',
    entityId: client.id,
    entityLabel: client.company || client.name,
    description: `Client ${client.company || client.name} created.`,
  });
  return success(res, { client }, 201);
});

exports.update = asyncHandler(async (req, res) => {
  const client = await clientService.updateClient(req.workspaceId, req.params.id, req.body);
  await audit.record(req, {
    action: 'client.updated',
    entityType: 'client',
    entityId: client.id,
    entityLabel: client.company || client.name,
    description: `Client ${client.company || client.name} updated.`,
    metadata: { fields: Object.keys(req.body || {}) },
  });
  return success(res, { client });
});

exports.remove = asyncHandler(async (req, res) => {
  const before = await clientService.getClient(req.workspaceId, req.params.id);
  const result = await clientService.deleteClient(req.workspaceId, req.params.id, {
    cascade: req.query.cascade === 'true',
  });
  await audit.record(req, {
    action: 'client.deleted',
    entityType: 'client',
    entityId: before.client.id,
    entityLabel: before.client.company || before.client.name,
    description: `Client ${before.client.company || before.client.name} deleted.`,
    metadata: { deletedDomains: result.deletedDomains },
  });
  return success(res, { message: 'Client deleted', ...result });
});
