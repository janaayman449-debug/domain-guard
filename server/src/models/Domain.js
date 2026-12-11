const mongoose = require('mongoose');
const {
  DOMAIN_STATUSES,
  MONITORING_STATUSES,
  RENEWAL_STATUSES,
  EXPIRY_CONFIDENCE,
  MONITORING_OUTCOMES,
  SSL_STATUSES,
} = require('../utils/constants');

const domainSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    name: { type: String, required: true, trim: true, lowercase: true, maxlength: 253 },
    registrar: { type: String, trim: true, maxlength: 200, default: '' },
    expirationDate: { type: Date, default: null },
    expirationSource: {
      type: String,
      enum: ['rdap', 'manual', 'renewal', 'unknown'],
      default: 'unknown',
    },
    expiryConfidence: { type: String, enum: EXPIRY_CONFIDENCE, default: 'unknown', index: true },
    expiryUpdatedAt: { type: Date, default: null },
    expiryUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    domainStatus: { type: String, enum: DOMAIN_STATUSES, default: 'Unknown', index: true },
    monitoringStatus: { type: String, enum: MONITORING_STATUSES, default: 'Pending', index: true },
    renewalStatus: { type: String, enum: RENEWAL_STATUSES, default: 'Upcoming', index: true },
    renewalNotes: { type: String, trim: true, maxlength: 4000, default: '' },
    lastCheckedAt: { type: Date, default: null },
    lastCheckStatus: { type: String, enum: [...MONITORING_OUTCOMES, null], default: null },
    lastCheckMessage: { type: String, trim: true, maxlength: 1000, default: '' },
    rdapStatuses: { type: [String], default: [] },

    // TLS certificate intelligence. These values come from a real TLS handshake.
    sslStatus: { type: String, enum: SSL_STATUSES, default: 'Unknown', index: true },
    sslExpirationDate: { type: Date, default: null, index: true },
    sslIssuer: { type: String, trim: true, maxlength: 300, default: '' },
    sslSubject: { type: String, trim: true, maxlength: 300, default: '' },
    sslProtocol: { type: String, trim: true, maxlength: 40, default: '' },
    sslFingerprintSha256: { type: String, trim: true, maxlength: 200, default: '' },
    lastSslCheckedAt: { type: Date, default: null },
    lastSslMessage: { type: String, trim: true, maxlength: 1000, default: '' },
    lastSslErrorCode: { type: String, trim: true, maxlength: 80, default: '' },
    // Internal incident marker used to deduplicate continuing unreachable TLS
    // alerts. It is not exposed by the public domain DTO.
    sslUnreachableSince: { type: Date, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

domainSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

domainSchema.index({ workspaceId: 1, name: 1 }, { unique: true });
domainSchema.index({ workspaceId: 1, domainStatus: 1, expirationDate: 1 });
domainSchema.index({ workspaceId: 1, renewalStatus: 1 });
domainSchema.index({ workspaceId: 1, clientId: 1 });
domainSchema.index({ workspaceId: 1, lastCheckedAt: 1 });
domainSchema.index({ workspaceId: 1, sslStatus: 1, sslExpirationDate: 1 });
domainSchema.index({ domainStatus: 1, expirationDate: 1 });

module.exports = mongoose.model('Domain', domainSchema);
