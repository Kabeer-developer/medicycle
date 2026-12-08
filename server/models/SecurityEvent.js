const mongoose = require('mongoose')

const securityEventSchema = new mongoose.Schema({
  eventType: {
    type: String,
    enum: ['AccountLocked', 'RefreshTokenReplay', 'SessionRevoked', 'PasswordChanged'],
    required: true,
  },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  summary: { type: String, required: true, maxlength: 200 },
  createdAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false })

securityEventSchema.index({ createdAt: -1 })
securityEventSchema.index({ eventType: 1, createdAt: -1 })

module.exports = mongoose.model('SecurityEvent', securityEventSchema)
