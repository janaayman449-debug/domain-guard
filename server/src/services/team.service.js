const mongoose = require('mongoose');
const User = require('../models/User');
const Workspace = require('../models/Workspace');
const AppError = require('../utils/AppError');
const { pagination, paginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { ROLES } = require('../utils/constants');

function isActiveOwner(user) {
  return user && user.role === ROLES.AGENCY_OWNER && user.status === 'Active';
}

async function assertActiveOwnerRemains(workspaceId, member, nextRole, nextStatus) {
  if (!isActiveOwner(member)) return;
  if (nextRole === ROLES.AGENCY_OWNER && nextStatus === 'Active') return;

  const remainingOwners = await User.countDocuments({
    workspaceId,
    role: ROLES.AGENCY_OWNER,
    status: 'Active',
    _id: { $ne: member._id },
  });
  if (remainingOwners === 0) {
    throw new AppError(
      409,
      'The workspace must retain at least one active Agency Owner',
      { code: 'LAST_OWNER_PROTECTED' },
    );
  }
}

async function ensureWorkspaceOwnerMetadata(workspaceId) {
  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) return;

  const currentOwner = workspace.ownerUserId
    ? await User.findOne({
        _id: workspace.ownerUserId,
        workspaceId,
        role: ROLES.AGENCY_OWNER,
        status: 'Active',
      }).select('_id')
    : null;
  if (currentOwner) return;

  const replacement = await User.findOne({
    workspaceId,
    role: ROLES.AGENCY_OWNER,
    status: 'Active',
  })
    .sort({ createdAt: 1, _id: 1 })
    .select('_id');

  const nextOwnerId = replacement ? replacement._id : null;
  if (String(workspace.ownerUserId || '') !== String(nextOwnerId || '')) {
    workspace.ownerUserId = nextOwnerId;
    await workspace.save();
  }
}

async function listTeam(workspaceId, query = {}) {
  const { page, limit, skip } = pagination({ query }, { defaultLimit: 25, maxLimit: 100 });
  const filter = { workspaceId };
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  if (query.status) filter.status = query.status;
  if (query.role) filter.role = query.role;

  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return {
    team: users.map((user) => user.toPublicJSON()),
    meta: paginationMeta(total, page, limit),
  };
}

async function addTeamMember(workspaceId, payload) {
  if (![ROLES.AGENCY_OWNER, ROLES.STAFF].includes(payload.role)) {
    throw new AppError(422, 'role must be agency_owner or staff', { code: 'INVALID_ROLE' });
  }
  const email = String(payload.email).trim().toLowerCase();
  const existing = await User.findOne({ email }).select('_id');
  if (existing) {
    throw new AppError(409, 'An account already exists for this email address', {
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }

  const user = await User.create({
    name: payload.name,
    email,
    password: payload.password,
    role: payload.role,
    workspaceId,
    status: payload.status || 'Active',
    mustChangePassword: true,
  });
  if (user.role === ROLES.AGENCY_OWNER && user.status === 'Active') {
    await ensureWorkspaceOwnerMetadata(workspaceId);
  }
  return user.toPublicJSON();
}

async function updateTeamMember(workspaceId, memberId, payload, actor) {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  }
  const member = await User.findOne({ _id: memberId, workspaceId });
  if (!member) throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  if (member.role === ROLES.SUPER_ADMIN) {
    throw new AppError(403, 'Super admin accounts cannot be edited here', { code: 'FORBIDDEN' });
  }
  if (payload.role !== undefined && ![ROLES.AGENCY_OWNER, ROLES.STAFF].includes(payload.role)) {
    throw new AppError(422, 'role must be agency_owner or staff', { code: 'INVALID_ROLE' });
  }

  const nextRole = payload.role !== undefined ? payload.role : member.role;
  const nextStatus = payload.status !== undefined ? payload.status : member.status;
  await assertActiveOwnerRemains(workspaceId, member, nextRole, nextStatus);

  if (payload.status === 'Inactive' && String(member._id) === String(actor._id)) {
    throw new AppError(409, 'You cannot deactivate your own account', { code: 'CANNOT_DEACTIVATE_SELF' });
  }

  if (payload.name !== undefined) member.name = payload.name;
  if (payload.role !== undefined) member.role = payload.role;
  if (payload.status !== undefined) member.status = payload.status;
  await member.save();
  await ensureWorkspaceOwnerMetadata(workspaceId);
  return member.toPublicJSON();
}

async function deactivateTeamMember(workspaceId, memberId, actor) {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  }
  const member = await User.findOne({ _id: memberId, workspaceId });
  if (!member) throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  await assertActiveOwnerRemains(workspaceId, member, member.role, 'Inactive');

  if (String(member._id) === String(actor._id)) {
    throw new AppError(409, 'You cannot deactivate your own account', { code: 'CANNOT_DEACTIVATE_SELF' });
  }
  member.status = 'Inactive';
  await member.save();
  await ensureWorkspaceOwnerMetadata(workspaceId);
  return member.toPublicJSON();
}

module.exports = { listTeam, addTeamMember, updateTeamMember, deactivateTeamMember };
