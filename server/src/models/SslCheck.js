const mongoose = require('mongoose');
const { SSL_STATUSES, SSL_OUTCOMES } = require('../utils/constants');

const sslCheckSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    domainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Domain', required: true, index: true },
    checkedAt: { type: Date, default: Date.now, index: true },
    outcome: { type: String, enum: SSL_OUTCOMES, required: true, index: true },
    status: { type: String, enum: SSL_STATUSES, required: true, index: true },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    daysRemaining: { type: Number, default: null },
    issuer: { type: String, trim: true, maxlength: 300, default: '' },
    subject: { type: String, trim: true, maxlength: 300, default: '' },
    fingerprintSha256: { type: String, trim: true, maxlength: 200, default: '' },
    protocol: { type: String, trim: true, maxlength: 40, default: '' },
    cipher: { type: String, trim: true, maxlength: 120, default: '' },
    authorized: { type: Boolean, default: false },
    authorizationError: { type: String, trim: true, maxlength: 300, default: '' },
    errorCode: { type: String, trim: true, maxlength: 80, default: '' },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    durationMs: { type: Number, default: 0 },
    trigger: { type: String, enum: ['manual', 'bulk', 'scheduler'], default: 'manual' },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

sslCheckSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

sslCheckSchema.index({ workspaceId: 1, domainId: 1, checkedAt: -1 });
sslCheckSchema.index({ workspaceId: 1, status: 1, checkedAt: -1 });

module.exports = mongoose.model('SslCheck', sslCheckSchema);
