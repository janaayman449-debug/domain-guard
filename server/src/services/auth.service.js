const crypto = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Workspace = require('../models/Workspace');
const RefreshToken = require('../models/RefreshToken');
const AppError = require('../utils/AppError');
const { signAccessToken, sha256Hex, newOpaqueToken } = require('../utils/token');
const { ROLES } = require('../utils/constants');
const config = require('../config/env');

function refreshTtlMs() {
  return (config.auth?.refreshTokenTtlDays || 7) * 24 * 60 * 60 * 1000;
}

function timingSafeEqualString(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyCsrf(doc, csrfCookie, csrfHeader) {
  if (!csrfCookie || !csrfHeader) {
    throw new AppError(403, 'CSRF token is missing', { code: 'CSRF_INVALID' });
  }
  if (!timingSafeEqualString(csrfHeader, csrfCookie)) {
    throw new AppError(403, 'CSRF token does not match the session cookie', {
      code: 'CSRF_INVALID',
    });
  }
  if (!timingSafeEqualString(sha256Hex(csrfHeader), doc.csrfTokenHash)) {
    throw new AppError(403, 'CSRF token does not match this session', {
      code: 'CSRF_INVALID',
    });
  }
}

async function pruneUserSessions(userId, currentFamilyId) {
  const max = config.auth?.maxSessionsPerUser || 5;
  const families = await RefreshToken.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
    },
    { $group: { _id: '$familyId', firstSeen: { $min: '$createdAt' } } },
    { $sort: { firstSeen: 1 } },
  ]);
  const excessCount = families.length - max;
  if (excessCount <= 0) return;
  const victims = families
    .map((entry) => entry._id)
    .filter((familyId) => familyId !== currentFamilyId)
    .slice(0, excessCount);
  for (const familyId of victims) {
    // eslint-disable-next-line no-await-in-loop
    await RefreshToken.revokeFamily(familyId);
  }
}

async function issueSession(user, meta = {}) {
  const created = await RefreshToken.createSession({
    userId: user._id,
    workspaceId: user.workspaceId || null,
    userAgent: meta.userAgent,
    ipAddress: meta.ip,
    refreshTtlMs: refreshTtlMs(),
  });
  await pruneUserSessions(user._id, created.doc.familyId);
  const accessToken = signAccessToken(user);
  return {
    accessToken,
    token: accessToken,
    csrfToken: created.csrfPlain,
    refreshToken: created.refreshPlain,
    user: user.toPublicJSON(),
  };
}

async function register({ name, email, password, workspaceName, companyEmail }, meta = {}) {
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

  const session = await issueSession(user, meta);
  return {
    ...session,
    workspace: workspace.toJSON(),
  };
}

async function login({ email, password }, meta = {}) {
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

  const session = await issueSession(user, meta);
  return {
    ...session,
    workspace: workspace ? workspace.toJSON() : null,
  };
}

async function resolvePresentedToken(plainRefreshToken) {
  if (!plainRefreshToken) {
    throw new AppError(401, 'Refresh token is missing', { code: 'REFRESH_TOKEN_MISSING' });
  }
  const doc = await RefreshToken.findOne({ tokenHash: sha256Hex(plainRefreshToken) });
  if (!doc) {
    throw new AppError(401, 'Refresh token is invalid', { code: 'REFRESH_INVALID' });
  }
  if (doc.revokedAt) {
    const graceMs = config.auth?.rotationGraceMs || 10000;
    const rotatedAt = doc.rotationStartedAt || doc.revokedAt;
    const withinGrace = doc.rotationStartedAt && Date.now() - rotatedAt.getTime() <= graceMs;
    if (withinGrace) {
      throw new AppError(409, 'A refresh is already in progress for this session', {
        code: 'REFRESH_IN_PROGRESS',
      });
    }
    await RefreshToken.revokeFamily(doc.familyId);
    throw new AppError(401, 'Refresh token has already been used', {
      code: 'TOKEN_REUSE_DETECTED',
    });
  }
  if (doc.expiresAt <= new Date()) {
    throw new AppError(401, 'Refresh token has expired', { code: 'REFRESH_EXPIRED' });
  }
  return doc;
}

async function refresh({ refreshCookie, csrfCookie, csrfHeader, userAgent, ip }) {
  const doc = await resolvePresentedToken(refreshCookie);
  verifyCsrf(doc, csrfCookie, csrfHeader);

  const user = await User.findById(doc.userId);
  if (!user || user.status !== 'Active') {
    throw new AppError(401, 'Account is missing or inactive', { code: 'INACTIVE_ACCOUNT' });
  }
  if (doc.workspaceId) {
    const workspace = await Workspace.findById(doc.workspaceId);
    if (!workspace || workspace.status !== 'Active') {
      throw new AppError(403, 'This workspace is suspended', { code: 'WORKSPACE_SUSPENDED' });
    }
  }

  const now = new Date();
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: doc._id, revokedAt: null },
    {
      $set: {
        revokedAt: now,
        rotationStartedAt: now,
        purgeAt: new Date(now.getTime() + RefreshToken.retentionMs),
      },
    },
    { new: true },
  );
  if (!claimed) {
    throw new AppError(409, 'A refresh is already in progress for this session', {
      code: 'REFRESH_IN_PROGRESS',
    });
  }

  const created = await RefreshToken.createSession({
    userId: doc.userId,
    workspaceId: doc.workspaceId || null,
    familyId: doc.familyId,
    userAgent,
    ipAddress: ip,
    refreshTtlMs: refreshTtlMs(),
  });
  await RefreshToken.updateOne(
    { _id: claimed._id },
    { $set: { rotatedTo: created.doc._id } },
  );

  const accessToken = signAccessToken(user);
  return {
    accessToken,
    token: accessToken,
    csrfToken: created.csrfPlain,
    refreshToken: created.refreshPlain,
  };
}

async function csrfBootstrap({ refreshCookie }) {
  const doc = await resolvePresentedToken(refreshCookie);
  const csrfPlain = newOpaqueToken();
  await RefreshToken.updateOne(
    { _id: doc._id, revokedAt: null },
    { $set: { csrfTokenHash: sha256Hex(csrfPlain) } },
  );
  return { csrfToken: csrfPlain };
}

async function logout({ refreshCookie, csrfCookie, csrfHeader }) {
  if (!refreshCookie) return;
  const doc = await RefreshToken.findOne({ tokenHash: sha256Hex(refreshCookie) });
  if (!doc) return;
  if (!doc.revokedAt) {
    verifyCsrf(doc, csrfCookie, csrfHeader);
  }
  await RefreshToken.revokeFamily(doc.familyId);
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
        throw new AppError(409, 'That email address is already in use', {
          code: 'EMAIL_ALREADY_REGISTERED',
        });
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
    throw new AppError(400, 'Current password is incorrect', {
      code: 'CURRENT_PASSWORD_INCORRECT',
    });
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

module.exports = {
  register,
  login,
  refresh,
  logout,
  csrfBootstrap,
  getCurrentUser,
  updateProfile,
  changePassword,
};
