const mongoose = require('mongoose')

const historySchema = new mongoose.Schema({
  action: { type: String, enum: ['Submitted', 'Published', 'Rejected', 'Hidden', 'Restored'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const reviewSchema = new mongoose.Schema({
  handoverId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reviewerRole: { type: String, enum: ['Donor', 'Recipient'], required: true },
  revieweeType: { type: String, enum: ['User', 'Organization'], required: true },
  revieweeId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: 'revieweeType' },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isSafeInteger },
  tags: {
    type: [String],
    enum: ['Communication', 'Punctuality', 'Respectful'],
    default: [],
    validate: (values) => values.length <= 3 && new Set(values).size === values.length,
  },
  comment: { type: String, trim: true, maxlength: 500, default: '' },
  status: { type: String, enum: ['Pending', 'Published', 'Rejected', 'Hidden'], default: 'Pending', required: true },
  moderationReason: { type: String, trim: true, maxlength: 1000, default: '' },
  moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  moderatedAt: { type: Date, default: null },
  history: { type: [historySchema], required: true },
}, { timestamps: true, optimisticConcurrency: true })

reviewSchema.index({ handoverId: 1, reviewerId: 1 }, { unique: true })
reviewSchema.index({ revieweeType: 1, revieweeId: 1, status: 1, createdAt: -1 })
reviewSchema.index({ status: 1, createdAt: 1 })

module.exports = mongoose.model('Review', reviewSchema)
