const mongoose = require('mongoose');
const { WORKSPACE_STATUSES } = require('../utils/constants');

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    ownerName: { type: String, trim: true, maxlength: 120, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    status: { type: String, enum: WORKSPACE_STATUSES, default: 'Active', index: true },
    plan: { type: String, trim: true, maxlength: 40, default: 'Starter' },
    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // Notification channel configuration. Delivery status is always recorded
    // honestly; a missing provider configuration never reports a fake success.
    whatsappNumber: { type: String, trim: true, maxlength: 32, default: '' },
    emailNotificationsEnabled: { type: Boolean, default: true },
    whatsappNotificationsEnabled: { type: Boolean, default: true },
  },
  { timestamps: true },
);

workspaceSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

workspaceSchema.index({ createdAt: -1 });
workspaceSchema.index({ name: 1 });

module.exports = mongoose.model('Workspace', workspaceSchema);
