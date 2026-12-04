const mongoose = require('mongoose')

const scannerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    cloudinaryPublicId: String,
    ocrText: String,
    extractionMethod: String,
    warnings: [String],
    extractedData: {
      name: String,
      genericName: String,
      strength: String,
      manufacturer: String,
      batchNumber: String,
      expiryDate: Date,
      form: String,
      confidence: {
        type: Number,
        min: 0,
        max: 1,
      },
    },
    correctedData: {
      name: String,
      genericName: String,
      strength: String,
      manufacturer: String,
      batchNumber: String,
      expiryDate: Date,
      form: String,
      quantity: Number,
      packagingCondition: String,
      notes: String,
    },
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'saved', 'discarded'],
      default: 'pending',
    },
  },
  { timestamps: true }
)

scannerSchema.index({ userId: 1, createdAt: -1 })

module.exports = mongoose.model('Scanner', scannerSchema)
