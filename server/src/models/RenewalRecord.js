const mongoose = require('mongoose');
const { RENEWAL_STATUSES } = require('../utils/constants');

const renewalRecordSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    domainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Domain', required: true, index: true },
    fromStatus: { type: String, enum: [...RENEWAL_STATUSES, null], default: null },
    toStatus: { type: String, enum: RENEWAL_STATUSES, required: true },
    note: { type: String, trim: true, maxlength: 4000, default: '' },
    newExpirationDate: { type: Date, default: null },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, default: '' },
  },
  { timestamps: true },
);

renewalRecordSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

renewalRecordSchema.index({ workspaceId: 1, createdAt: -1 });
renewalRecordSchema.index({ domainId: 1, createdAt: -1 });

module.exports = mongoose.model('RenewalRecord', renewalRecordSchema);
