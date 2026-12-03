const mongoose = require('mongoose');
const {
  INTELLIGENCE_SCAN_STATUSES,
  INTELLIGENCE_REGISTRATION_STATUSES,
  SSL_STATUSES,
} = require('../utils/constants');

const originalDomainSchema = new mongoose.Schema(
  {
    domain: { type: String, trim: true, lowercase: true, maxlength: 253, default: '' },
    registrationStatus: {
      type: String,
      enum: INTELLIGENCE_REGISTRATION_STATUSES,
      default: 'Unknown',
    },
    registrar: { type: String, trim: true, maxlength: 200, default: '' },
    creationDate: { type: Date, default: null },
    expirationDate: { type: Date, default: null },
    daysRemaining: { type: Number, default: null },
    rdapStatus: { type: String, trim: true, maxlength: 80, default: '' },
    rdapCheckedAt: { type: Date, default: null },
    rdapMessage: { type: String, trim: true, maxlength: 1000, default: '' },
    tlsStatus: { type: String, enum: SSL_STATUSES, default: 'Unknown' },
    tlsExpirationDate: { type: Date, default: null },
    tlsDaysRemaining: { type: Number, default: null },
    tlsIssuer: { type: String, trim: true, maxlength: 300, default: '' },
    tlsCheckedAt: { type: Date, default: null },
    tlsMessage: { type: String, trim: true, maxlength: 1000, default: '' },
    tlsErrorCode: { type: String, trim: true, maxlength: 80, default: '' },
  },
  { _id: false },
);

const progressSchema = new mongoose.Schema(
  {
    total: { type: Number, default: 0, min: 0 },
    completed: { type: Number, default: 0, min: 0 },
    rdapCompleted: { type: Number, default: 0, min: 0 },
    tlsCompleted: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const countsSchema = new mongoose.Schema(
  {
    candidates: { type: Number, default: 0, min: 0 },
    registered: { type: Number, default: 0, min: 0 },
    unregistered: { type: Number, default: 0, min: 0 },
    highRisk: { type: Number, default: 0, min: 0 },
    suspicious: { type: Number, default: 0, min: 0 },
    unknown: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const optionsSchema = new mongoose.Schema(
  {
    maxCandidates: { type: Number, default: 30, min: 1, max: 150 },
    includeTls: { type: Boolean, default: true },
  },
  { _id: false },
);

const intelligenceScanSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    domain: { type: String, required: true, trim: true, lowercase: true, maxlength: 253, index: true },
    status: {
      type: String,
      enum: INTELLIGENCE_SCAN_STATUSES,
      default: 'queued',
      index: true,
    },
    progress: { type: progressSchema, default: () => ({}) },
    counts: { type: countsSchema, default: () => ({}) },
    original: { type: originalDomainSchema, default: () => ({}) },
    options: { type: optionsSchema, default: () => ({}) },
    error: { type: String, trim: true, maxlength: 1000, default: '' },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastCheckedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

intelligenceScanSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

intelligenceScanSchema.index({ workspaceId: 1, createdAt: -1 });
intelligenceScanSchema.index({ workspaceId: 1, domain: 1, createdAt: -1 });
intelligenceScanSchema.index({ workspaceId: 1, status: 1, createdAt: -1 });
intelligenceScanSchema.index({ status: 1, createdAt: 1 });

module.exports = mongoose.model('IntelligenceScan', intelligenceScanSchema);
