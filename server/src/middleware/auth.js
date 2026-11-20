const User = require('../models/User');
const Workspace = require('../models/Workspace');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/token');
const { ROLES } = require('../utils/constants');

const protect = asyncHandler(async (req, _res, next) => {
  const header = req.get('authorization') || '';
  if (!header.startsWith('Bearer ')) {
    throw new AppError(401, 'Authentication required', { code: 'NOT_AUTHENTICATED' });
  }

  let decoded;
  try {
    decoded = verifyAccessToken(header.slice(7).trim());
  } catch (_error) {
    throw new AppError(401, 'Invalid or expired access token', { code: 'INVALID_TOKEN' });
  }

  const user = await User.findById(decoded.sub);
  if (!user || user.status !== 'Active') {
    throw new AppError(401, 'Account is missing or inactive', { code: 'INACTIVE_ACCOUNT' });
  }

  if (user.role !== ROLES.SUPER_ADMIN) {
    if (!user.workspaceId) {
      throw new AppError(403, 'User is not assigned to a workspace', { code: 'NO_WORKSPACE' });
    }
    const workspace = await Workspace.findById(user.workspaceId);
    if (!workspace) {
      throw new AppError(403, 'Workspace no longer exists', { code: 'WORKSPACE_MISSING' });
    }
    if (workspace.status !== 'Active') {
      throw new AppError(403, 'Workspace is suspended', { code: 'WORKSPACE_SUSPENDED' });
    }
    req.workspace = workspace;
  }

  req.user = user;
  return next();
});

const authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError(403, 'You do not have permission to perform this action', { code: 'FORBIDDEN' }));
  }
  return next();
};

/**
 * Resolves and verifies the tenant for tenant-scoped endpoints.
 * Agency users are always locked to the workspace stored on their user record.
 * A super admin must explicitly provide X-Workspace-Id (or workspaceId query param).
 */
const resolveWorkspace = asyncHandler(async (req, _res, next) => {
  let workspaceId;

  if (req.user.role === ROLES.SUPER_ADMIN) {
    workspaceId = req.get('x-workspace-id') || req.query.workspaceId || req.body.workspaceId;
    if (!workspaceId) {
      throw new AppError(400, 'Super admins must provide X-Workspace-Id to access tenant data', {
        code: 'WORKSPACE_REQUIRED',
      });
    }
  } else {
    workspaceId = String(req.user.workspaceId);
  }

  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) {
    throw new AppError(404, 'Workspace not found', { code: 'WORKSPACE_NOT_FOUND' });
  }
  if (workspace.status !== 'Active' && req.user.role !== ROLES.SUPER_ADMIN) {
    throw new AppError(403, 'Workspace is suspended', { code: 'WORKSPACE_SUSPENDED' });
  }

  req.workspace = workspace;
  req.workspaceId = String(workspace._id);
  return next();
});

function assertSameWorkspace(document, req) {
  if (!document || String(document.workspaceId) !== String(req.workspaceId)) {
    throw new AppError(404, 'Resource not found', { code: 'NOT_FOUND' });
  }
}

module.exports = { protect, authorize, resolveWorkspace, assertSameWorkspace };
