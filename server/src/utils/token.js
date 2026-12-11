const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      workspaceId: user.workspaceId ? String(user.workspaceId) : null,
    },
    config.jwt.secret,
    {
      expiresIn: config.jwt.accessExpiresIn || config.jwt.expiresIn,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    },
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.secret, {
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
  });
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function newOpaqueToken() {
  return crypto.randomBytes(32).toString('base64url');
}

module.exports = { signAccessToken, verifyAccessToken, sha256Hex, newOpaqueToken };
