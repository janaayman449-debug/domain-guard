const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const authService = require('../services/auth.service');

exports.register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body);
  return success(res, result, 201);
});

exports.login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  return success(res, result);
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
