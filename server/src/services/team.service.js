const mongoose = require('mongoose');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { pagination, paginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { ROLES } = require('../utils/constants');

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
  if (payload.status === 'Inactive' && String(member._id) === String(actor._id)) {
    throw new AppError(409, 'You cannot deactivate your own account', { code: 'CANNOT_DEACTIVATE_SELF' });
  }

  if (payload.name !== undefined) member.name = payload.name;
  if (payload.role !== undefined) member.role = payload.role;
  if (payload.status !== undefined) member.status = payload.status;
  await member.save();
  return member.toPublicJSON();
}

async function deactivateTeamMember(workspaceId, memberId, actor) {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  }
  const member = await User.findOne({ _id: memberId, workspaceId });
  if (!member) throw new AppError(404, 'Team member not found', { code: 'MEMBER_NOT_FOUND' });
  if (String(member._id) === String(actor._id)) {
    throw new AppError(409, 'You cannot deactivate your own account', { code: 'CANNOT_DEACTIVATE_SELF' });
  }
  member.status = 'Inactive';
  await member.save();
  return member.toPublicJSON();
}

module.exports = { listTeam, addTeamMember, updateTeamMember, deactivateTeamMember };
