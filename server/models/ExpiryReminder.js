const mongoose = require('mongoose')

const expiryReminderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  expiryDate: { type: Date, required: true },
  threshold: { type: Number, enum: [30, 15, 7, 0], required: true },
  readAt: { type: Date, default: null },
}, { timestamps: true })

expiryReminderSchema.index({ medicineId: 1, expiryDate: 1, threshold: 1 }, { unique: true })
expiryReminderSchema.index({ userId: 1, createdAt: -1 })

module.exports = mongoose.model('ExpiryReminder', expiryReminderSchema)
