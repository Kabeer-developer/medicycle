const mongoose = require('mongoose')
const { getExpiryInfo } = require('../utils/expiry')
const { evaluateSafety } = require('../utils/safety')
const { reservedQuantity } = require('../utils/reservations')

const safetyReviewSchema = new mongoose.Schema({
  recall: { type: String, enum: ['Unknown', 'Clear', 'Blocked'], required: true },
  restriction: { type: String, enum: ['Unknown', 'Clear', 'Blocked'], required: true },
  evidence: { type: String, required: true, trim: true, maxlength: 2000 },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reviewedAt: { type: Date, required: true },
  fingerprint: { type: String, required: true },
  policyVersion: { type: String, required: true },
}, { _id: false })

const reservationHistorySchema = new mongoose.Schema({
  action: { type: String, enum: ['Reserved', 'Cancelled', 'Expired', 'Invalidated', 'Completed'], required: true },
  status: { type: String, enum: ['Active', 'Cancelled', 'Expired', 'Invalidated', 'Completed'], required: true },
  actorType: { type: String, enum: ['Recipient', 'Donor', 'System'], required: true },
  createdAt: { type: Date, required: true },
}, { _id: false })

const handoverHistorySchema = new mongoose.Schema({
  action: { type: String, enum: ['Initiated', 'QrRefreshed', 'Scanned', 'DonorConfirmed', 'Completed', 'Expired', 'Invalidated'], required: true },
  status: { type: String, enum: ['Initiated', 'Scanned', 'DonorConfirmed', 'Completed', 'Expired', 'Invalidated'], required: true },
  actorType: { type: String, enum: ['Recipient', 'Donor', 'System'], required: true },
  createdAt: { type: Date, required: true },
}, { _id: false })

const handoverSchema = new mongoose.Schema({
  status: { type: String, enum: ['Initiated', 'Scanned', 'DonorConfirmed', 'Completed', 'Expired', 'Invalidated'], required: true },
  qrTokenHash: { type: String, default: null, select: false },
  qrExpiresAt: { type: Date, required: true },
  qrScannedAt: { type: Date, default: null },
  initiatedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  donorConfirmedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  safetyPolicyVersionAtCompletion: { type: String, default: null },
  history: { type: [handoverHistorySchema], required: true },
})

const donationListingSchema = new mongoose.Schema({
  quantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  status: { type: String, enum: ['Active', 'Cancelled', 'Completed'], default: 'Active' },
  unusedConfirmed: { type: Boolean, required: true, validate: (value) => value === true },
  cancelledAt: { type: Date, default: null },
  reservations: {
    type: [{
      requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicineRequest', required: true },
      requesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
      status: { type: String, enum: ['Active', 'Cancelled', 'Expired', 'Invalidated', 'Completed'], required: true, default: 'Active' },
      expiresAt: { type: Date, required: true },
      createdAt: { type: Date, required: true },
      endedAt: { type: Date, default: null },
      releaseReason: { type: String, enum: ['UserCancelled', 'Expired', 'SafetyChanged', 'TransferCompleted', null], default: null },
      history: { type: [reservationHistorySchema], required: true },
      handovers: { type: [handoverSchema], default: [] },
    }],
    default: [],
  },
}, { timestamps: true })

const medicineSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    genericName: {
      type: String,
      trim: true,
    },
    strength: String,
    form: {
      type: String,
      enum: ['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other'],
    },
    manufacturer: String,
    batchNumber: String,
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
    packagingCondition: {
      type: String,
      enum: ['Sealed', 'Open', 'Damaged'],
      default: 'Sealed',
    },
    imageUrl: String,
    status: {
      type: String,
      enum: ['Available', 'Expiring', 'Expired'],
      default: 'Available',
    },
    availableForDonation: {
      type: Boolean,
      default: true,
    },
    notes: String,
    safetyReview: { type: safetyReviewSchema, default: undefined },
    donationListings: { type: [donationListingSchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true }
)

medicineSchema.index({ userId: 1, createdAt: -1 })
medicineSchema.index({ userId: 1, expiryDate: 1 })
medicineSchema.index({ userId: 1, status: 1 })
medicineSchema.index({ 'donationListings._id': 1 })
medicineSchema.index({ 'donationListings.reservations._id': 1 })
medicineSchema.index({ 'donationListings.reservations.requestId': 1, 'donationListings.reservations.status': 1 })
medicineSchema.index({ 'donationListings.reservations.requesterId': 1, 'donationListings.reservations.status': 1 })

medicineSchema.pre('validate', function () {
  if (this.expiryDate && Number.isFinite(this.expiryDate.getTime())) {
    this.status = getExpiryInfo(this).status
  }
  const active = this.donationListings.filter((listing) => listing.status === 'Active')
  if (active.length > 1) this.invalidate('donationListings', 'Only one active listing is allowed per medicine.')
  if (active.some((listing) => listing.quantity > this.quantity)) {
    this.invalidate('quantity', 'Reduce or cancel the active donation listing before reducing inventory below its listed quantity.')
  }
  if (active.some((listing) => reservedQuantity(listing) > listing.quantity)) {
    this.invalidate('donationListings', 'Active reservations cannot exceed the listed quantity.')
  }
})

medicineSchema.set('toJSON', {
  transform(document, result) {
    const { safetyReview, ...publicResult } = result
    publicResult.donationListings = (publicResult.donationListings || []).map(({ reservations, ...listing }) => listing)
    return { ...publicResult, ...getExpiryInfo(document), safety: evaluateSafety(document, { recalls: document.$locals.recalls }) }
  },
})

module.exports = mongoose.model('Medicine', medicineSchema)
