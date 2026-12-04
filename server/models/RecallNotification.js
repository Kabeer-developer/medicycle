const mongoose = require('mongoose')

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  recallId: { type: mongoose.Schema.Types.ObjectId, ref: 'Recall', required: true },
  revision: { type: Number, required: true },
  medicineName: { type: String, required: true },
  batchNumber: { type: String, default: '' },
  match: { type: String, enum: ['Affected', 'Potential', 'Updated', 'Resolved'], required: true },
  severity: { type: String, required: true },
  reference: { type: String, required: true },
  readAt: { type: Date, default: null },
}, { timestamps: true })
schema.index({ userId: 1, medicineId: 1, recallId: 1, revision: 1 }, { unique: true })
schema.index({ userId: 1, createdAt: -1 })

module.exports = mongoose.model('RecallNotification', schema)
