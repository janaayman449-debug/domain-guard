const mongoose = require('mongoose');
const crypto = require('node:crypto');

const clientShareSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => crypto.randomBytes(32).toString('hex'),
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
    lastViewedAt: { type: Date, default: null },
    viewCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

clientShareSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

clientShareSchema.index({ workspaceId: 1, clientId: 1, createdAt: -1 });

clientShareSchema.methods.isActive = function isActive(now = new Date()) {
  return !this.revokedAt && this.expiresAt.getTime() > now.getTime();
};

module.exports = mongoose.model('ClientShare', clientShareSchema);
