const mongoose = require('mongoose')

const moderationHistorySchema = new mongoose.Schema({
  action: { type: String, enum: ['Flagged', 'Unflagged', 'Suspended', 'Reactivated', 'Deactivated'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, trim: true, maxlength: 1000, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /.+@.+\..+/,
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
    },
    failedLoginAttempts: { type: Number, default: 0, select: false, min: 0 },
    loginLockedUntil: { type: Date, default: null, select: false },
    firstName: {
      type: String,
      default: '',
      trim: true,
    },
    lastName: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    role: {
      type: String,
      enum: ['USER', 'ADMIN', 'SUPERADMIN'],
      default: 'USER',
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deactivated'],
      default: 'active',
    },
    moderationStatus: { type: String, enum: ['Clear', 'Flagged'], default: 'Clear', required: true },
    moderationReason: { type: String, trim: true, maxlength: 1000, default: '' },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    moderationHistory: { type: [moderationHistorySchema], default: [] },
    lastLogin: {
      type: Date,
      default: null,
    },
    notificationPreferences: {
      expiry: { type: Boolean, default: true },
      donation: { type: Boolean, default: true },
      request: { type: Boolean, default: true },
      reservation: { type: Boolean, default: true },
      handover: { type: Boolean, default: true },
      recall: { type: Boolean, default: true },
      organization: { type: Boolean, default: true },
      account: { type: Boolean, default: true },
    },
    notificationSyncAt: { type: Date, default: null, select: false },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  }
)

userSchema.index({ email: 1 }, { unique: true })

module.exports = mongoose.model('User', userSchema)
