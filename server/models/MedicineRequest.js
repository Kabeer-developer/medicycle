const mongoose = require('mongoose')

const historySchema = new mongoose.Schema({
  action: { type: String, enum: ['Submitted', 'Approved', 'Rejected', 'Cancelled', 'Completed'], required: true },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, required: true },
}, { _id: false })

const notificationSchema = new mongoose.Schema({
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  event: { type: String, enum: ['Received', 'Approved', 'Rejected', 'Cancelled', 'HandoverCompleted'], required: true },
  message: { type: String, required: true, maxlength: 300 },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, required: true },
})

const medicineRequestSchema = new mongoose.Schema({
  listingId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  requesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  donorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  medicine: {
    name: { type: String, required: true },
    genericName: { type: String, default: '' },
    strength: { type: String, default: '' },
    form: { type: String, default: '' },
    expiryDate: { type: Date, required: true },
  },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  details: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed'], required: true, default: 'Pending' },
  activeKey: { type: String, select: false },
  history: { type: [historySchema], required: true },
  notifications: { type: [notificationSchema], default: [] },
}, { timestamps: true, optimisticConcurrency: true })

medicineRequestSchema.index({ activeKey: 1 }, { unique: true, sparse: true })
medicineRequestSchema.index({ donorId: 1, status: 1, updatedAt: -1 })
medicineRequestSchema.index({ requesterId: 1, status: 1, updatedAt: -1 })
medicineRequestSchema.index({ 'notifications.recipientId': 1, 'notifications.readAt': 1, 'notifications.createdAt': -1 })

module.exports = mongoose.model('MedicineRequest', medicineRequestSchema)
