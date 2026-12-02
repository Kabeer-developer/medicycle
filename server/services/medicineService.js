const Medicine = require('../models/Medicine')

const DAYS_UNTIL_EXPIRY = 30

async function addMedicine(userId, medicineData) {
  const expiryDate = new Date(medicineData.expiryDate)
  const today = new Date()
  const daysUntilExpiry = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24))

  let status = 'Available'
  if (daysUntilExpiry <= 0) {
    status = 'Expired'
  } else if (daysUntilExpiry <= DAYS_UNTIL_EXPIRY) {
    status = 'Expiring'
  }

  const medicine = new Medicine({
    userId,
    ...medicineData,
    status,
  })

  return await medicine.save()
}

async function getMedicines(userId, filters = {}) {
  const query = { userId }

  if (filters.status) {
    query.status = filters.status
  }

  if (filters.search) {
    query.$or = [
      { name: { $regex: filters.search, $options: 'i' } },
      { genericName: { $regex: filters.search, $options: 'i' } },
    ]
  }

  if (filters.sortBy === 'expiry') {
    return await Medicine.find(query).sort({ expiryDate: 1 })
  }

  return await Medicine.find(query).sort({ createdAt: -1 })
}

async function getMedicineById(medicineId, userId) {
  const medicine = await Medicine.findOne({ _id: medicineId, userId })
  if (!medicine) {
    throw new Error('Medicine not found')
  }
  return medicine
}

async function updateMedicine(medicineId, userId, updateData) {
  const medicine = await getMedicineById(medicineId, userId)

  if (updateData.expiryDate) {
    updateData.expiryDate = new Date(updateData.expiryDate)
    const today = new Date()
    const daysUntilExpiry = Math.ceil(
      (updateData.expiryDate - today) / (1000 * 60 * 60 * 24)
    )

    if (daysUntilExpiry <= 0) {
      updateData.status = 'Expired'
    } else if (daysUntilExpiry <= DAYS_UNTIL_EXPIRY) {
      updateData.status = 'Expiring'
    } else {
      updateData.status = 'Available'
    }
  }

  Object.assign(medicine, updateData)
  return await medicine.save()
}

async function deleteMedicine(medicineId, userId) {
  const medicine = await getMedicineById(medicineId, userId)
  return await Medicine.deleteOne({ _id: medicineId })
}

async function getMedicineStatistics(userId) {
  const medicines = await Medicine.find({ userId })

  const stats = {
    total: medicines.length,
    available: medicines.filter((m) => m.status === 'Available').length,
    expiring: medicines.filter((m) => m.status === 'Expiring').length,
    expired: medicines.filter((m) => m.status === 'Expired').length,
    availableForDonation: medicines.filter((m) => m.availableForDonation).length,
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
    throw new Error('Quantity cannot be negative')
  }

  const medicine = await getMedicineById(medicineId, userId)
  medicine.quantity = quantity
  return await medicine.save()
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
