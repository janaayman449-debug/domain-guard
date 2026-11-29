const mongoose = require('mongoose');
const { NOTIFICATION_TYPES, EMAIL_STATUSES, WHATSAPP_STATUSES } = require('../utils/constants');

const notificationSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    domainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Domain', default: null, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    uniqueKey: { type: String, required: true, unique: true },
    readAt: { type: Date, default: null },
    emailStatus: { type: String, enum: EMAIL_STATUSES, default: 'pending' },
    emailSentAt: { type: Date, default: null },
    emailError: { type: String, default: '' },
    emailRecipients: { type: [String], default: [] },
    whatsappStatus: { type: String, enum: WHATSAPP_STATUSES, default: 'pending' },
    whatsappSentAt: { type: Date, default: null },
    whatsappError: { type: String, default: '' },
    whatsappRecipients: { type: [String], default: [] },
    whatsappMessageId: { type: String, default: '' },
  },
  { timestamps: true },
);

notificationSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

notificationSchema.index({ workspaceId: 1, createdAt: -1 });
notificationSchema.index({ workspaceId: 1, readAt: 1 });
notificationSchema.index({ domainId: 1, type: 1, createdAt: -1 });
notificationSchema.index({ workspaceId: 1, whatsappStatus: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
