const mongoose = require('mongoose')

const historySchema = new mongoose.Schema({
  action: { type: String, enum: ['Submitted', 'Investigated', 'Resolved', 'Dismissed'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const reportSchema = new mongoose.Schema({
  reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  targetType: { type: String, enum: ['User', 'Listing', 'Review'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
  subjectUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  activeKey: { type: String, default: null, select: false },
  category: {
    type: String,
    enum: [
      'Harassment', 'Fraud', 'UnsafeListing', 'InaccurateProfile',
      'Privacy', 'InappropriateReview', 'Other',
    ],
    required: true,
  },
  description: { type: String, required: true, trim: true, minlength: 20, maxlength: 1000 },
  status: { type: String, enum: ['Open', 'InReview', 'Resolved', 'Dismissed'], default: 'Open', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  investigationNote: { type: String, trim: true, maxlength: 1000, default: '' },
  resolutionReason: { type: String, trim: true, maxlength: 1000, default: '' },
  history: { type: [historySchema], required: true },
}, { timestamps: true, optimisticConcurrency: true })

reportSchema.index({ activeKey: 1 }, { unique: true, partialFilterExpression: { activeKey: { $type: 'string' } } })
reportSchema.index({ status: 1, createdAt: -1 })
reportSchema.index({ subjectUserId: 1, createdAt: -1 })
reportSchema.index({ targetType: 1, targetId: 1, createdAt: -1 })

module.exports = mongoose.model('AbuseReport', reportSchema)
