const mongoose = require('mongoose');
const { MONITORING_OUTCOMES, EXPIRY_CONFIDENCE } = require('../utils/constants');

const monitoringCheckSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    domainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Domain', required: true, index: true },
    checkedAt: { type: Date, default: Date.now, index: true },
    outcome: { type: String, enum: MONITORING_OUTCOMES, required: true },
    source: { type: String, enum: ['rdap'], default: 'rdap' },
    rdapUrl: { type: String, default: '' },
    httpStatus: { type: Number, default: null },
    registrar: { type: String, default: '' },
    expirationDate: { type: Date, default: null },
    confidence: { type: String, enum: EXPIRY_CONFIDENCE, default: 'unknown' },
    errorCode: { type: String, default: '' },
    message: { type: String, default: '' },
    durationMs: { type: Number, default: 0 },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    trigger: { type: String, enum: ['manual', 'scheduler', 'bulk'], default: 'manual' },
  },
  { timestamps: true },
);

monitoringCheckSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

monitoringCheckSchema.index({ workspaceId: 1, checkedAt: -1 });
monitoringCheckSchema.index({ domainId: 1, checkedAt: -1 });
monitoringCheckSchema.index({ workspaceId: 1, outcome: 1, checkedAt: -1 });

module.exports = mongoose.model('MonitoringCheck', monitoringCheckSchema);
