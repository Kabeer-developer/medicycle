const mongoose = require('mongoose')

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: {
    type: String,
    enum: ['expiry', 'donation', 'request', 'reservation', 'handover', 'recall', 'organization', 'account'],
    required: true,
  },
  type: { type: String, required: true, trim: true, maxlength: 80 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  targetPath: { type: String, required: true, trim: true, maxlength: 500 },
  dedupeKey: { type: String, required: true, maxlength: 250 },
  sourceType: { type: String, trim: true, maxlength: 80, default: '' },
  sourceId: { type: String, trim: true, maxlength: 100, default: '' },
  sourceParentId: { type: String, trim: true, maxlength: 100, default: '' },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true })

notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true })
notificationSchema.index({ userId: 1, createdAt: -1, _id: -1 })
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 })
notificationSchema.index({ userId: 1, category: 1, createdAt: -1 })

module.exports = mongoose.model('Notification', notificationSchema)
