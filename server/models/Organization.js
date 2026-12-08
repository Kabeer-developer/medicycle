const mongoose = require('mongoose')

const addressSchema = new mongoose.Schema({
  street: { type: String, trim: true, maxlength: 200, default: '' },
  city: { type: String, trim: true, maxlength: 100, required: true },
  region: { type: String, trim: true, maxlength: 100, default: '' },
  postalCode: { type: String, trim: true, maxlength: 40, default: '' },
  country: { type: String, trim: true, maxlength: 100, required: true },
}, { _id: false })

const documentSchema = new mongoose.Schema({
  fileName: { type: String, required: true, trim: true, maxlength: 180 },
  contentType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  uploadedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: false })

const historySchema = new mongoose.Schema({
  action: {
    type: String,
    enum: [
      'Registered', 'ProfileUpdated', 'DocumentSubmitted', 'DocumentRemoved',
      'Verified', 'Rejected', 'Suspended', 'Reactivated',
    ],
    required: true,
  },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const organizationSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  type: { type: String, enum: ['NGO', 'Pharmacy', 'Charity', 'CommunityOrganization'], required: true },
  registrationNumber: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  contactEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  contactPhone: { type: String, trim: true, maxlength: 40, default: '' },
  address: { type: addressSchema, required: true },
  status: { type: String, enum: ['Active', 'Suspended'], default: 'Active', required: true },
  verificationStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending', required: true },
  rejectionReason: { type: String, trim: true, maxlength: 1000, default: '' },
  verifiedAt: { type: Date, default: null },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verificationDocuments: { type: [documentSchema], default: [] },
  inventoryMedicineIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' }],
  history: { type: [historySchema], required: true },
}, { timestamps: true, optimisticConcurrency: true })

organizationSchema.index({ status: 1, verificationStatus: 1, updatedAt: -1 })
organizationSchema.index({ registrationNumber: 1, 'address.country': 1 })

module.exports = mongoose.model('Organization', organizationSchema)
