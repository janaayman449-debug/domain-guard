const mongoose = require('mongoose');

const clientSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    company: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    notes: { type: String, trim: true, maxlength: 4000, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

clientSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

clientSchema.index({ workspaceId: 1, createdAt: -1 });
clientSchema.index({ workspaceId: 1, name: 1 });
clientSchema.index({ workspaceId: 1, company: 1 });

module.exports = mongoose.model('Client', clientSchema);
