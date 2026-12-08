const mongoose = require('mongoose')

const loginSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  refreshTokenHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, required: true, default: Date.now },
  lastUsedAt: { type: Date, default: null },
}, { versionKey: false })

loginSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
loginSessionSchema.index({ userId: 1, revokedAt: 1 })

module.exports = mongoose.model('LoginSession', loginSessionSchema)
