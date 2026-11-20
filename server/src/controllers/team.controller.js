const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const teamService = require('../services/team.service');

exports.list = asyncHandler(async (req, res) => {
  const result = await teamService.listTeam(req.workspaceId, req.query);
  return success(res, { team: result.team }, 200, result.meta);
});

exports.create = asyncHandler(async (req, res) => {
  const member = await teamService.addTeamMember(req.workspaceId, req.body);
  return success(res, { member }, 201);
});

exports.update = asyncHandler(async (req, res) => {
  const member = await teamService.updateTeamMember(req.workspaceId, req.params.id, req.body, req.user);
  return success(res, { member });
});

exports.remove = asyncHandler(async (req, res) => {
  const member = await teamService.deactivateTeamMember(req.workspaceId, req.params.id, req.user);
  return success(res, { member, message: 'Team member deactivated' });
});
