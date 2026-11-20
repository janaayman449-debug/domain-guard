const Workspace = require('../models/Workspace');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { serialize } = require('../utils/serialize');

exports.current = asyncHandler(async (req, res) => {
  const [domainCount, clientCount] = await Promise.all([
    Domain.countDocuments({ workspaceId: req.workspaceId }),
    Client.countDocuments({ workspaceId: req.workspaceId }),
  ]);
  return success(res, {
    workspace: { ...serialize(req.workspace.toObject()), domainCount, clientCount },
  });
});

exports.update = asyncHandler(async (req, res) => {
  const workspace = await Workspace.findById(req.workspaceId);
  if (req.body.name !== undefined) workspace.name = req.body.name;
  if (req.body.email !== undefined) workspace.email = req.body.email;
  if (req.body.ownerName !== undefined) workspace.ownerName = req.body.ownerName;
  await workspace.save();
  return success(res, { workspace: workspace.toJSON() });
});
