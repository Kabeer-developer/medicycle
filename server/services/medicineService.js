const Medicine = require('../models/Medicine')
const ExpiryReminder = require('../models/ExpiryReminder')
const { expiryRanges, getExpiryInfo } = require('../utils/expiry')
const { evaluateSafety } = require('../utils/safety')
const recallRegistry = require('./recallRegistry')

const editableFields = [
  'name', 'genericName', 'strength', 'form', 'manufacturer', 'batchNumber',
  'quantity', 'expiryDate', 'packagingCondition', 'imageUrl',
  'availableForDonation', 'notes',
]

function medicineFields(data) {
  return Object.fromEntries(editableFields
    .filter((field) => Object.hasOwn(data, field))
    .map((field) => [field, data[field]]))
}

async function addMedicine(userId, medicineData) {
  const medicine = new Medicine({
    ...medicineFields(medicineData),
    userId,
  })

  if (medicine.quantity === 0) {
    const error = new Error('Quantity must be greater than zero when adding a medicine.')
    error.status = 400
    throw error
  }

  await medicine.save()
  return recallRegistry.attachRecallRegistry(medicine)
}

async function getMedicines(userId, filters = {}) {
  const query = { userId }

  if (filters.status) {
    const range = expiryRanges()[filters.status]
    if (!range) throw new Error('Invalid medicine status')
    query.expiryDate = range
  }

  if (filters.search) {
    query.$or = [
      { name: { $regex: filters.search, $options: 'i' } },
      { genericName: { $regex: filters.search, $options: 'i' } },
    ]
  }

  if (filters.sortBy === 'expiry' || filters.sortBy === 'expiry-desc') {
    const medicines = await Medicine.find(query).sort({
      expiryDate: filters.sortBy === 'expiry' ? 1 : -1,
      name: 1,
    })
    return recallRegistry.attachRecallRegistry(medicines)
  }

  const medicines = await Medicine.find(query).sort({ createdAt: -1 })
  return recallRegistry.attachRecallRegistry(medicines)
}

async function getMedicineById(medicineId, userId) {
  const medicine = await Medicine.findOne({ _id: medicineId, userId })
  if (!medicine) {
    const error = new Error('Medicine not found')
    error.status = 404
    throw error
  }
  return recallRegistry.attachRecallRegistry(medicine)
}

async function updateMedicine(medicineId, userId, updateData) {
  const medicine = await getMedicineById(medicineId, userId)

  Object.assign(medicine, medicineFields(updateData))
  await medicine.save()
  return recallRegistry.attachRecallRegistry(medicine)
}

async function deleteMedicine(medicineId, userId) {
  const medicine = await getMedicineById(medicineId, userId)
  const result = await Medicine.deleteOne({
    _id: medicine._id, userId,
    donationListings: { $not: { $elemMatch: { status: 'Active' } } },
    'donationListings.reservations': { $not: { $elemMatch: { status: 'Active' } } },
  })
  if (!result.deletedCount) {
    const error = new Error('Cancel the active donation listing or release reservations before deleting this medicine.')
    error.status = 409
    throw error
  }
  await ExpiryReminder.deleteMany({ medicineId: medicine._id, userId })
  return result
}

async function getMedicineStatistics(userId) {
  const medicines = await Medicine.find({ userId })
  const recalls = await recallRegistry.loadRecallRegistry()
  const now = new Date()
  const current = medicines.map((medicine) => ({
    medicine, status: getExpiryInfo(medicine, now).status,
  }))

  const stats = {
    total: medicines.length,
    available: current.filter((m) => m.status === 'Available').length,
    expiring: current.filter((m) => m.status === 'Expiring').length,
    expired: current.filter((m) => m.status === 'Expired').length,
    availableForDonation: current.filter(({ medicine }) =>
      evaluateSafety(medicine, { now, recalls }).eligible
    ).length,
  }

  return stats
}

async function getRecentActivities(userId, limit = 5) {
  return await Medicine.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('name quantity status expiryDate createdAt')
}

async function updateMedicineQuantity(medicineId, userId, quantity) {
  if (quantity < 0) {
    const error = new Error('Quantity cannot be negative')
    error.status = 400
    throw error
  }

  const medicine = await getMedicineById(medicineId, userId)
  medicine.quantity = quantity
  await medicine.save()
  return recallRegistry.attachRecallRegistry(medicine)
}

module.exports = {
  addMedicine,
  getMedicines,
  getMedicineById,
  updateMedicine,
  deleteMedicine,
  getMedicineStatistics,
  getRecentActivities,
  updateMedicineQuantity,
}
