const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const teamService = require('../services/team.service');
const audit = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await teamService.listTeam(req.workspaceId, req.query);
  return success(res, { team: result.team }, 200, result.meta);
});

exports.create = asyncHandler(async (req, res) => {
  const member = await teamService.addTeamMember(req.workspaceId, req.body);
  await audit.record(req, {
    action: 'team.created',
    entityType: 'user',
    entityId: member.id,
    entityLabel: member.email,
    description: `Team member ${member.name} created with role ${member.role}.`,
    metadata: { role: member.role },
  });
  return success(res, { member }, 201);
});

exports.update = asyncHandler(async (req, res) => {
  const member = await teamService.updateTeamMember(req.workspaceId, req.params.id, req.body, req.user);
  await audit.record(req, {
    action: 'team.updated',
    entityType: 'user',
    entityId: member.id,
    entityLabel: member.email,
    description: `Team member ${member.name} updated.`,
    metadata: { fields: Object.keys(req.body || {}) },
  });
  return success(res, { member });
});

exports.remove = asyncHandler(async (req, res) => {
  const member = await teamService.deactivateTeamMember(req.workspaceId, req.params.id, req.user);
  await audit.record(req, {
    action: 'team.deactivated',
    entityType: 'user',
    entityId: member.id,
    entityLabel: member.email,
    description: `Team member ${member.name} deactivated.`,
  });
  return success(res, { member, message: 'Team member deactivated' });
});
