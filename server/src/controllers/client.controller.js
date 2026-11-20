const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const clientService = require('../services/client.service');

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
  return success(res, { client }, 201);
});

exports.update = asyncHandler(async (req, res) => {
  const client = await clientService.updateClient(req.workspaceId, req.params.id, req.body);
  return success(res, { client });
});

exports.remove = asyncHandler(async (req, res) => {
  const result = await clientService.deleteClient(req.workspaceId, req.params.id, {
    cascade: req.query.cascade === 'true',
  });
  return success(res, { message: 'Client deleted', ...result });
});
