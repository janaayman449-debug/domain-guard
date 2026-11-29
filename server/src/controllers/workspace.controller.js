const Workspace = require('../models/Workspace');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { serialize } = require('../utils/serialize');
const audit = require('../services/audit.service');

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
  if (req.body.whatsappNumber !== undefined) workspace.whatsappNumber = req.body.whatsappNumber;
  if (req.body.emailNotificationsEnabled !== undefined) {
    workspace.emailNotificationsEnabled = req.body.emailNotificationsEnabled === true;
  }
  if (req.body.whatsappNotificationsEnabled !== undefined) {
    workspace.whatsappNotificationsEnabled = req.body.whatsappNotificationsEnabled === true;
  }
  await workspace.save();
  await audit.record(req, {
    action: 'workspace.updated',
    entityType: 'workspace',
    entityId: workspace._id,
    entityLabel: workspace.name,
    description: 'Workspace profile or notification channel settings updated.',
    metadata: { fields: Object.keys(req.body || {}) },
  });
  return success(res, { workspace: workspace.toJSON() });
});
