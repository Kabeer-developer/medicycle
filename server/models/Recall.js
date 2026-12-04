const mongoose = require('mongoose')

const recallFields = {
  reference: { type: String, required: true, maxlength: 200 },
  matchBy: { type: String, enum: ['Brand', 'Generic'], required: true },
  medicineName: { type: String, required: true, maxlength: 200 },
  manufacturer: { type: String, required: true, maxlength: 200 },
  strength: { type: String, maxlength: 200, default: '' },
  form: { type: String, enum: ['', 'Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other'], default: '' },
  allBatches: { type: Boolean, required: true },
  batchNumbers: { type: [String], default: [] },
  severity: { type: String, enum: ['Class I', 'Class II', 'Class III', 'Unclassified'], required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  sourceName: { type: String, required: true, maxlength: 200 },
  sourceUrl: { type: String, required: true, maxlength: 2000 },
  noticeDate: { type: Date, required: true },
  status: { type: String, enum: ['Active', 'Resolved'], required: true },
}
const revisionSchema = new mongoose.Schema({
  ...recallFields,
  version: { type: Number, required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  changedAt: { type: Date, required: true },
  changeReason: { type: String, required: true, maxlength: 2000 },
}, { _id: false })
const schema = new mongoose.Schema({
  ...recallFields,
  sourceKey: { type: String, required: true },
  referenceKey: { type: String, required: true },
  history: { type: [revisionSchema], required: true },
  notificationsPending: { type: Boolean, default: true },
}, { timestamps: true, optimisticConcurrency: true })
schema.index({ sourceKey: 1, referenceKey: 1 }, { unique: true })
schema.index({ status: 1, updatedAt: -1 })

module.exports = mongoose.model('Recall', schema)
