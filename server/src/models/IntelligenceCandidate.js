const mongoose = require('mongoose');
const {
  INTELLIGENCE_REGISTRATION_STATUSES,
  INTELLIGENCE_RISK_LEVELS,
  INTELLIGENCE_TECHNIQUES,
  INTELLIGENCE_SIMILARITY_BANDS,
  SSL_STATUSES,
} = require('../utils/constants');

const rdapSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: INTELLIGENCE_REGISTRATION_STATUSES,
      default: 'Unknown',
    },
    errorCode: { type: String, trim: true, maxlength: 80, default: '' },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    checkedAt: { type: Date, default: null },
    httpStatus: { type: Number, default: null },
    rdapUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    rdapStatuses: { type: [String], default: [] },
  },
  { _id: false },
);

const tlsSchema = new mongoose.Schema(
  {
    status: { type: String, enum: SSL_STATUSES, default: 'Unknown' },
    expirationDate: { type: Date, default: null },
    daysRemaining: { type: Number, default: null },
    issuer: { type: String, trim: true, maxlength: 300, default: '' },
    checkedAt: { type: Date, default: null },
    errorCode: { type: String, trim: true, maxlength: 80, default: '' },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    authorized: { type: Boolean, default: false },
    validFrom: { type: Date, default: null },
  },
  { _id: false },
);

const riskSchema = new mongoose.Schema(
  {
    level: { type: String, enum: INTELLIGENCE_RISK_LEVELS, default: 'Unknown' },
    score: { type: Number, default: 0, min: 0, max: 100 },
    reasons: { type: [String], default: [] },
    evidence: { type: [String], default: [] },
    classification: { type: String, trim: true, maxlength: 60, default: 'Unknown' },
  },
  { _id: false },
);

const intelligenceCandidateSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    scanId: { type: mongoose.Schema.Types.ObjectId, ref: 'IntelligenceScan', required: true, index: true },
    domain: { type: String, required: true, trim: true, lowercase: true, maxlength: 253 },
    unicodeDomain: { type: String, trim: true, maxlength: 253, default: '' },
    similarityScore: { type: Number, required: true, min: 0, max: 100, default: 0 },
    similarityBand: { type: String, enum: INTELLIGENCE_SIMILARITY_BANDS, default: 'Low' },
    detectionReasons: { type: [String], default: [] },
    techniques: { type: [String], enum: INTELLIGENCE_TECHNIQUES, default: [] },
    registrationStatus: {
      type: String,
      enum: INTELLIGENCE_REGISTRATION_STATUSES,
      default: 'Unknown',
      index: true,
    },
    registrar: { type: String, trim: true, maxlength: 200, default: '' },
    creationDate: { type: Date, default: null },
    expirationDate: { type: Date, default: null },
    daysRemaining: { type: Number, default: null },
    rdap: { type: rdapSchema, default: () => ({}) },
    tls: { type: tlsSchema, default: () => ({}) },
    risk: { type: riskSchema, default: () => ({}) },
    lastCheckedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

intelligenceCandidateSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

intelligenceCandidateSchema.index({ scanId: 1, domain: 1 }, { unique: true });
intelligenceCandidateSchema.index({ workspaceId: 1, scanId: 1, similarityScore: -1 });
intelligenceCandidateSchema.index({ workspaceId: 1, scanId: 1, registrationStatus: 1 });
intelligenceCandidateSchema.index({ workspaceId: 1, scanId: 1, 'risk.level': 1 });

module.exports = mongoose.model('IntelligenceCandidate', intelligenceCandidateSchema);
