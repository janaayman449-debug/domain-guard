const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { setSessionCookies, setCsrfCookie, clearSessionCookies } = require('../utils/cookies');
const authService = require('../services/auth.service');

function metaOf(req) {
  return { userAgent: req.get('user-agent'), ip: req.ip };
}

function publicAuthData(result) {
  const data = {
    accessToken: result.accessToken,
    token: result.token,
    csrfToken: result.csrfToken,
    user: result.user,
  };
  if (result.workspace !== undefined) data.workspace = result.workspace;
  return data;
}

exports.register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body, metaOf(req));
  setSessionCookies(res, { refreshPlain: result.refreshToken, csrfPlain: result.csrfToken });
  return success(res, publicAuthData(result), 201);
});

exports.login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, metaOf(req));
  setSessionCookies(res, { refreshPlain: result.refreshToken, csrfPlain: result.csrfToken });
  return success(res, publicAuthData(result));
});

exports.refresh = asyncHandler(async (req, res) => {
  const result = await authService.refresh({
    refreshCookie: req.cookies?.refreshToken,
    csrfCookie: req.cookies?.csrfToken,
    csrfHeader: req.get('x-csrf-token'),
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });
  setSessionCookies(res, { refreshPlain: result.refreshToken, csrfPlain: result.csrfToken });
  return success(res, { accessToken: result.accessToken, csrfToken: result.csrfToken });
});

exports.logout = asyncHandler(async (req, res) => {
  await authService.logout({
    refreshCookie: req.cookies?.refreshToken,
    csrfCookie: req.cookies?.csrfToken,
    csrfHeader: req.get('x-csrf-token'),
  });
  clearSessionCookies(res);
  return success(res, { message: 'Logged out' });
});

exports.csrfBootstrap = asyncHandler(async (req, res) => {
  const result = await authService.csrfBootstrap({
    refreshCookie: req.cookies?.refreshToken,
  });
  setCsrfCookie(res, result.csrfToken);
  return success(res, { csrfToken: result.csrfToken });
});

exports.me = asyncHandler(async (req, res) => {
  const result = await authService.getCurrentUser(req.user);
  return success(res, result);
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const result = await authService.updateProfile(req.user, req.body);
  return success(res, result);
});

exports.changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user, req.body.currentPassword, req.body.newPassword);
  return success(res, result);
});
