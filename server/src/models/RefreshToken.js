const mongoose = require('mongoose');
const { sha256Hex, newOpaqueToken } = require('../utils/token');

const EVIDENCE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    csrfTokenHash: { type: String, required: true },
    familyId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    purgeAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null, index: true },
    rotationStartedAt: { type: Date, default: null },
    rotatedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'RefreshToken', default: null },
    userAgent: { type: String, maxlength: 500 },
    ipAddress: { type: String, maxlength: 45 },
  },
  { timestamps: true },
);

refreshTokenSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 });
refreshTokenSchema.index({ familyId: 1, revokedAt: 1 });

refreshTokenSchema.statics.createSession = async function createSession({
  userId,
  workspaceId = null,
  familyId,
  userAgent,
  ipAddress,
  refreshTtlMs,
}) {
  const refreshPlain = newOpaqueToken();
  const csrfPlain = newOpaqueToken();
  const expiresAt = new Date(Date.now() + refreshTtlMs);
  const doc = await this.create({
    tokenHash: sha256Hex(refreshPlain),
    csrfTokenHash: sha256Hex(csrfPlain),
    familyId: familyId || require('node:crypto').randomBytes(16).toString('hex'),
    userId,
    workspaceId,
    expiresAt,
    purgeAt: new Date(expiresAt.getTime() + EVIDENCE_RETENTION_MS),
    userAgent: userAgent ? String(userAgent).slice(0, 500) : undefined,
    ipAddress: ipAddress || undefined,
  });
  return { doc, refreshPlain, csrfPlain };
};

refreshTokenSchema.statics.revokeFamily = async function revokeFamily(familyId) {
  const now = new Date();
  return this.updateMany(
    { familyId, revokedAt: null },
    {
      $set: {
        revokedAt: now,
        purgeAt: new Date(now.getTime() + EVIDENCE_RETENTION_MS),
      },
    },
  );
};

refreshTokenSchema.statics.retentionMs = EVIDENCE_RETENTION_MS;

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
