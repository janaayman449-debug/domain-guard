const User = require('../models/User');
const Workspace = require('../models/Workspace');
const AppError = require('../utils/AppError');
const { signAccessToken } = require('../utils/token');
const { ROLES } = require('../utils/constants');

async function register({ name, email, password, workspaceName, companyEmail }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail }).select('_id');
  if (existing) {
    throw new AppError(409, 'An account already exists for this email address', {
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }

  const workspace = await Workspace.create({
    name: workspaceName,
    ownerName: name,
    email: companyEmail || normalizedEmail,
    status: 'Active',
    plan: 'Starter',
  });

  let user;
  try {
    user = await User.create({
      name,
      email: normalizedEmail,
      password,
      role: ROLES.AGENCY_OWNER,
      workspaceId: workspace._id,
      status: 'Active',
    });
  } catch (error) {
    await Workspace.deleteOne({ _id: workspace._id });
    throw error;
  }

  workspace.ownerUserId = user._id;
  workspace.createdBy = user._id;
  await workspace.save();

  return {
    token: signAccessToken(user),
    user: user.toPublicJSON(),
    workspace: workspace.toJSON(),
  };
}

async function login({ email, password }) {
  const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError(401, 'Invalid email or password', { code: 'INVALID_CREDENTIALS' });
  }
  if (user.status !== 'Active') {
    throw new AppError(403, 'This account is inactive', { code: 'INACTIVE_ACCOUNT' });
  }

  let workspace = null;
  if (user.role !== ROLES.SUPER_ADMIN) {
    if (!user.workspaceId) {
      throw new AppError(403, 'This account is not assigned to a workspace', { code: 'NO_WORKSPACE' });
    }
    workspace = await Workspace.findById(user.workspaceId);
    if (!workspace) {
      throw new AppError(403, 'The workspace for this account no longer exists', { code: 'WORKSPACE_MISSING' });
    }
    if (workspace.status !== 'Active') {
      throw new AppError(403, 'This workspace is suspended', { code: 'WORKSPACE_SUSPENDED' });
    }
  }

  user.lastLoginAt = new Date();
  await user.save();

  return {
    token: signAccessToken(user),
    user: user.toPublicJSON(),
    workspace: workspace ? workspace.toJSON() : null,
  };
}

async function getCurrentUser(user) {
  let workspace = null;
  if (user.workspaceId) workspace = await Workspace.findById(user.workspaceId);
  return {
    user: user.toPublicJSON(),
    workspace: workspace ? workspace.toJSON() : null,
  };
}

async function updateProfile(user, payload) {
  if (payload.name !== undefined) user.name = payload.name;
  if (payload.email !== undefined) {
    const email = String(payload.email).trim().toLowerCase();
    if (email !== user.email) {
      const existing = await User.findOne({ email, _id: { $ne: user._id } }).select('_id');
      if (existing) {
        throw new AppError(409, 'That email address is already in use', { code: 'EMAIL_ALREADY_REGISTERED' });
      }
      user.email = email;
    }
  }
  await user.save();
  return getCurrentUser(user);
}

async function changePassword(user, currentPassword, newPassword) {
  const fullUser = await User.findById(user._id).select('+password');
  if (!fullUser) throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });

  const matches = await fullUser.comparePassword(currentPassword);
  if (!matches) {
    throw new AppError(400, 'Current password is incorrect', { code: 'CURRENT_PASSWORD_INCORRECT' });
  }
  const same = await fullUser.comparePassword(newPassword);
  if (same) {
    throw new AppError(422, 'New password must be different from the current password', {
      code: 'PASSWORD_UNCHANGED',
    });
  }

  fullUser.password = newPassword;
  fullUser.mustChangePassword = false;
  await fullUser.save();
  return { message: 'Password updated successfully' };
}

module.exports = { register, login, getCurrentUser, updateProfile, changePassword };
