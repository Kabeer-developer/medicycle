const mongoose = require('mongoose')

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
  },
  { timestamps: true }
)

medicineSchema.index({ userId: 1, createdAt: -1 })
medicineSchema.index({ userId: 1, expiryDate: 1 })
medicineSchema.index({ userId: 1, status: 1 })

module.exports = mongoose.model('Medicine', medicineSchema)
