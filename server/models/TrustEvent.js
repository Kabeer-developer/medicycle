const mongoose = require('mongoose')

const trustEventSchema = new mongoose.Schema({
  eventType: {
    type: String,
    enum: [
      'ReportSubmitted', 'SuspiciousMassReporting', 'ReportVolumeSpike',
      'UserFlagged', 'UserUnflagged', 'AccountSuspended', 'AccountReactivated',
      'AccountDeactivated', 'ReportInvestigated', 'ReportResolved', 'ReportDismissed',
    ],
    required: true,
  },
  severity: { type: String, enum: ['Info', 'Warning', 'High'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  subjectUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reportId: { type: mongoose.Schema.Types.ObjectId, ref: 'AbuseReport', default: null },
  targetType: { type: String, enum: ['User', 'Listing', 'Review', null], default: null },
  targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
  summary: { type: String, required: true, maxlength: 300 },
  dedupeKey: { type: String, required: true, unique: true, maxlength: 240 },
  createdAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false })

trustEventSchema.index({ createdAt: -1 })
trustEventSchema.index({ severity:  1, createdAt: -1 })

module.exports = mongoose.model('TrustEvent', trustEventSchema)
